import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from pipecat.frames.frames import (
    EndFrame,
    FunctionCallFromLLM,
    LLMContextFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMTextFrame,
    TextFrame,
    TranscriptionFrame,
    TTSAudioRawFrame,
    TTSSpeakFrame,
    TTSTextFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.frame_processor import FrameProcessor
from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame
from pipecat.services.llm_service import LLMService
from pipecat.tests.utils import SleepFrame, run_test
from pipecat.turns.user_stop import (
    SpeechTimeoutUserTurnStopStrategy,
    TurnAnalyzerUserTurnStopStrategy,
)
from pipecat.utils.time import time_now_iso8601

from iona.config import ListeningSettings, load_settings
from iona.pipeline import (
    build_context,
    build_processors,
    build_turn_strategies,
    build_worker,
    create_vad_analyzer,
    silence_after_speech_stop,
)
from iona.tools import build_tools, register_tools_inplace

USER_TEXT = "What time is it?"
REPLY_TEXT = "It is five past two."
FAREWELL = "Goodbye, Leonard."
FIXED_MOMENT = datetime(2026, 12, 5, 14, 5, tzinfo=timezone(timedelta(hours=1), "CET"))


def fixed_clock():
    return FIXED_MOMENT


class PassThrough(FrameProcessor):
    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        await self.push_frame(frame, direction)


class FakeSTT(FrameProcessor):
    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        if type(frame) is not TextFrame:
            await self.push_frame(frame, direction)
            return
        await self.push_frame(
            TranscriptionFrame(
                text=frame.text,
                user_id="leonard",
                timestamp=time_now_iso8601(),
                finalized=True,
            )
        )


class FakeLLM(LLMService):
    def __init__(self, call_tool=None, tool_arguments=None, **kwargs):
        super().__init__(**kwargs)
        self.call_tool = call_tool
        self.tool_arguments = tool_arguments or {}
        self.seen_messages = []

    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        if not isinstance(frame, LLMContextFrame):
            await self.push_frame(frame, direction)
            return
        messages = [dict(message) for message in frame.context.get_messages()]
        self.seen_messages.append(messages)
        if self.call_tool and not has_tool_result(messages):
            await self.request_tool_call(frame.context)
            return
        await self.push_frame(LLMFullResponseStartFrame())
        await self.push_frame(LLMTextFrame(REPLY_TEXT))
        await self.push_frame(LLMFullResponseEndFrame())

    async def request_tool_call(self, context):
        call = FunctionCallFromLLM(
            function_name=self.call_tool,
            tool_call_id="call-1",
            arguments=dict(self.tool_arguments),
            context=context,
        )
        await self.push_frame(LLMFullResponseStartFrame())
        await self.run_function_calls([call])
        await self.push_frame(LLMFullResponseEndFrame())


class FakeTTS(FrameProcessor):
    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        if not isinstance(frame, (LLMTextFrame, TTSSpeakFrame)):
            await self.push_frame(frame, direction)
            return
        audio = TTSAudioRawFrame(audio=b"\x00" * 640, sample_rate=16000, num_channels=1)
        await self.push_frame(audio)
        await self.push_frame(TTSTextFrame(text=frame.text, text_type="sentence"))


def has_tool_result(messages):
    return any(message.get("role") == "tool" for message in messages)


def user_contents(messages):
    return [str(message.get("content")) for message in messages if message.get("role") == "user"]


def assistant_contents(context):
    return [
        str(message.get("content"))
        for message in context.get_messages()
        if message.get("role") == "assistant"
    ]


def make_pipeline(llm, context):
    processors = build_processors(
        transport_input=PassThrough(),
        transport_output=PassThrough(),
        stt=FakeSTT(),
        llm=llm,
        tts=FakeTTS(),
        context=context,
    )
    return Pipeline(processors)


def user_says(text):
    return TextFrame(text=text)


def test_build_context_carries_tools():
    settings = load_settings()
    context = build_context(settings, build_tools(settings))
    assert isinstance(context, LLMContext)
    tool_names = [tool.name for tool in context.tools.standard_tools]
    assert tool_names == ["get_time", "list_devices", "set_device_power", "end_call"]


def test_build_processors_order():
    settings = load_settings()
    stages = {
        name: PassThrough() for name in ("transport_input", "transport_output", "stt", "llm", "tts")
    }
    processors = build_processors(**stages, context=build_context(settings, []))
    assert len(processors) == 7
    assert processors[0] is stages["transport_input"]
    assert processors[1] is stages["stt"]
    assert processors[3] is stages["llm"]
    assert processors[4] is stages["tts"]
    assert processors[5] is stages["transport_output"]


def test_build_worker():
    settings = load_settings()
    worker = build_worker(Pipeline([PassThrough()]), settings)
    assert isinstance(worker, PipelineWorker)


async def test_user_transcription_reaches_llm_and_audio_comes_out():
    settings = load_settings()
    context = build_context(settings, build_tools(settings, clock=fixed_clock))
    llm = FakeLLM()
    down, _ = await run_test(
        make_pipeline(llm, context),
        frames_to_send=[user_says(USER_TEXT), SleepFrame(sleep=1.5)],
    )
    assert llm.seen_messages
    assert USER_TEXT in user_contents(llm.seen_messages[0])
    assert any(isinstance(frame, TTSAudioRawFrame) for frame in down)
    assert any(REPLY_TEXT in text for text in assistant_contents(context))


async def test_function_call_runs_registered_tool():
    settings = load_settings()
    context = build_context(settings, build_tools(settings, clock=fixed_clock))
    llm = FakeLLM(call_tool="get_time")
    register_tools_inplace(llm, build_tools(settings, clock=fixed_clock))
    down, _ = await run_test(
        make_pipeline(llm, context),
        frames_to_send=[user_says(USER_TEXT), SleepFrame(sleep=2.0)],
    )
    tool_messages = [message for message in context.get_messages() if message.get("role") == "tool"]
    assert tool_messages
    assert "14:05" in str(tool_messages[0].get("content"))
    assert len(llm.seen_messages) >= 2
    assert any(isinstance(frame, TTSAudioRawFrame) for frame in down)
    assert any(REPLY_TEXT in text for text in assistant_contents(context))


def first_index(frames, predicate):
    return next(i for i, frame in enumerate(frames) if predicate(frame))


async def test_end_call_ends_pipeline_after_farewell_is_spoken():
    settings = load_settings()
    tools = build_tools(settings, clock=fixed_clock)
    context = build_context(settings, tools)
    llm = FakeLLM(call_tool="end_call", tool_arguments={"farewell": FAREWELL})
    register_tools_inplace(llm, tools)
    down, _ = await asyncio.wait_for(
        run_test(
            make_pipeline(llm, context),
            frames_to_send=[user_says("Thanks, that's all.")],
            send_end_frame=False,
        ),
        timeout=10,
    )
    audio_at = first_index(down, lambda frame: isinstance(frame, TTSAudioRawFrame))
    message_at = first_index(down, lambda frame: isinstance(frame, RTVIServerMessageFrame))
    end_at = first_index(down, lambda frame: isinstance(frame, EndFrame))
    assert audio_at < end_at
    assert not any(isinstance(frame, TTSAudioRawFrame) for frame in down[end_at:])
    assert message_at < end_at
    assert down[message_at].data == {"type": "call-ended", "reason": "agent"}
    assert down[end_at].reason == "agent"
    assert len(llm.seen_messages) == 1


def test_vad_params_follow_listening_settings():
    listening = ListeningSettings(
        speech_confidence=0.5, speech_start_secs=0.1, speech_stop_secs=0.3, min_volume=0.4
    )
    params = create_vad_analyzer(listening).params
    assert params.confidence == 0.5
    assert params.start_secs == 0.1
    assert params.stop_secs == 0.3
    assert params.min_volume == 0.4


def test_smart_turn_detection_uses_max_pause():
    strategies = build_turn_strategies(ListeningSettings(max_pause_secs=1.5))
    (stop,) = strategies.stop
    assert isinstance(stop, TurnAnalyzerUserTurnStopStrategy)
    assert stop._turn_analyzer.params.stop_secs == 1.5


def test_silence_turn_detection_waits_end_of_speech_in_total():
    listening = ListeningSettings(
        turn_detection="silence", end_of_speech_secs=0.5, speech_stop_secs=0.2
    )
    (stop,) = build_turn_strategies(listening).stop
    assert isinstance(stop, SpeechTimeoutUserTurnStopStrategy)
    assert stop._user_speech_timeout == pytest.approx(0.3)


def test_silence_wait_never_negative():
    listening = ListeningSettings(end_of_speech_secs=0.1, speech_stop_secs=0.2)
    assert silence_after_speech_stop(listening) == 0.0


def test_interruptions_can_be_disabled():
    for allowed in (True, False):
        strategies = build_turn_strategies(ListeningSettings(allow_interruptions=allowed))
        assert [start._enable_interruptions for start in strategies.start] == [allowed, allowed]


def test_build_processors_uses_listening_settings():
    stages = {
        name: PassThrough() for name in ("transport_input", "transport_output", "stt", "llm", "tts")
    }
    processors = build_processors(
        **stages,
        context=build_context(load_settings(), []),
        listening=ListeningSettings(speech_stop_secs=0.4),
    )
    user_aggregator = processors[2]
    assert user_aggregator._params.vad_analyzer.params.stop_secs == 0.4


def test_worker_idle_timeout_from_settings():
    pipeline = Pipeline([PassThrough()])
    worker = build_worker(pipeline, load_settings(listening={"idle_timeout_secs": 42}))
    assert worker._idle_timeout_secs == 42
    disabled = build_worker(pipeline, load_settings(listening={"idle_timeout_secs": 0}))
    assert disabled._idle_timeout_secs is None
