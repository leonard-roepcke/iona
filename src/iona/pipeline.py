from collections.abc import Sequence
from typing import Any

from pipecat.audio.turn.smart_turn.base_smart_turn import SmartTurnParams
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker, ProcessorUnusablePolicy
from pipecat.processors.aggregators.llm_context import NOT_GIVEN, LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMAssistantAggregator,
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
)
from pipecat.turns.user_start import TranscriptionUserTurnStartStrategy, VADUserTurnStartStrategy
from pipecat.turns.user_stop import (
    BaseUserTurnStopStrategy,
    SpeechTimeoutUserTurnStopStrategy,
    TurnAnalyzerUserTurnStopStrategy,
)
from pipecat.turns.user_turn_strategies import UserTurnStrategies

from iona.config import ListeningSettings, Settings
from iona.tools.base import Tool, to_tools_schema


def vad_params(listening: ListeningSettings) -> VADParams:
    return VADParams(
        confidence=listening.speech_confidence,
        start_secs=listening.speech_start_secs,
        stop_secs=listening.speech_stop_secs,
        min_volume=listening.min_volume,
    )


def create_vad_analyzer(listening: ListeningSettings) -> Any:
    from pipecat.audio.vad.silero import SileroVADAnalyzer

    return SileroVADAnalyzer(params=vad_params(listening))


def smart_turn_stop_strategy(listening: ListeningSettings) -> BaseUserTurnStopStrategy:
    from pipecat.audio.turn.smart_turn.local_smart_turn_v3 import LocalSmartTurnAnalyzerV3

    analyzer = LocalSmartTurnAnalyzerV3(params=SmartTurnParams(stop_secs=listening.max_pause_secs))
    return TurnAnalyzerUserTurnStopStrategy(turn_analyzer=analyzer)


def silence_after_speech_stop(listening: ListeningSettings) -> float:
    return max(0.0, listening.end_of_speech_secs - listening.speech_stop_secs)


def silence_stop_strategy(listening: ListeningSettings) -> BaseUserTurnStopStrategy:
    return SpeechTimeoutUserTurnStopStrategy(
        user_speech_timeout=silence_after_speech_stop(listening)
    )


def build_stop_strategy(listening: ListeningSettings) -> BaseUserTurnStopStrategy:
    if listening.turn_detection == "silence":
        return silence_stop_strategy(listening)
    return smart_turn_stop_strategy(listening)


def build_turn_strategies(listening: ListeningSettings) -> UserTurnStrategies:
    interruptions = listening.allow_interruptions
    return UserTurnStrategies(
        start=[
            VADUserTurnStartStrategy(enable_interruptions=interruptions),
            TranscriptionUserTurnStartStrategy(enable_interruptions=interruptions),
        ],
        stop=[build_stop_strategy(listening)],
    )


def build_user_params(vad_analyzer: Any, listening: ListeningSettings) -> LLMUserAggregatorParams:
    return LLMUserAggregatorParams(
        vad_analyzer=vad_analyzer,
        user_turn_strategies=build_turn_strategies(listening),
    )


def build_processors(
    *,
    transport_input: Any,
    transport_output: Any,
    stt: Any,
    llm: Any,
    tts: Any,
    context: LLMContext,
    listening: ListeningSettings | None = None,
    vad_analyzer: Any = None,
) -> list:
    listening = listening or ListeningSettings()
    user_params = build_user_params(vad_analyzer or create_vad_analyzer(listening), listening)
    user_aggregator, assistant_aggregator = LLMContextAggregatorPair(
        context, user_params=user_params
    )
    return [
        transport_input,
        stt,
        user_aggregator,
        llm,
        tts,
        transport_output,
        assistant_aggregator,
    ]


def find_assistant_aggregator(processors: Sequence[Any]) -> LLMAssistantAggregator:
    return next(
        processor for processor in processors if isinstance(processor, LLMAssistantAggregator)
    )


def tools_schema_or_not_given(tools: Sequence[Tool]) -> Any:
    return to_tools_schema(tools) if tools else NOT_GIVEN


def build_context(settings: Settings, tools: Sequence[Tool]) -> LLMContext:
    return LLMContext(messages=[], tools=tools_schema_or_not_given(tools))


def set_context_tools_inplace(context: LLMContext, tools: Sequence[Tool]) -> None:
    context.set_tools(tools_schema_or_not_given(tools))


def build_worker(pipeline: Pipeline, settings: Settings) -> PipelineWorker:
    return PipelineWorker(
        pipeline,
        params=PipelineParams(enable_metrics=True, enable_usage_metrics=True),
        idle_timeout_secs=settings.listening.idle_timeout_secs or None,
        processor_unusable_policy=ProcessorUnusablePolicy.END,
    )
