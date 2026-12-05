from datetime import datetime, timedelta, timezone

from pipecat.frames.frames import (
    FunctionCallFromLLM,
    LLMContextFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMTextFrame,
    TextFrame,
    TranscriptionFrame,
    TTSAudioRawFrame,
    TTSTextFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.frame_processor import FrameProcessor
from pipecat.services.llm_service import LLMService
from pipecat.tests.utils import SleepFrame, run_test
from pipecat.utils.time import time_now_iso8601

from iona.config import load_settings
from iona.pipeline import build_context, build_processors, build_worker
from iona.tools import build_tools, register_tools_inplace

USER_TEXT = "What time is it?"
REPLY_TEXT = "It is five past two."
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
    def __init__(self, call_tool=None, **kwargs):
        super().__init__(**kwargs)
        self.call_tool = call_tool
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
            arguments={},
            context=context,
        )
        await self.push_frame(LLMFullResponseStartFrame())
        await self.run_function_calls([call])
        await self.push_frame(LLMFullResponseEndFrame())


class FakeTTS(FrameProcessor):
    async def process_frame(self, frame, direction):
        await super().process_frame(frame, direction)
        if not isinstance(frame, LLMTextFrame):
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
    assert tool_names == ["get_time", "list_devices", "set_device_power"]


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
