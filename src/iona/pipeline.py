from collections.abc import Sequence
from typing import Any

from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker, ProcessorUnusablePolicy
from pipecat.processors.aggregators.llm_context import NOT_GIVEN, LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMAssistantAggregator,
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
)
from pipecat.turns.user_start import TranscriptionUserTurnStartStrategy, VADUserTurnStartStrategy
from pipecat.turns.user_turn_strategies import UserTurnStrategies

from iona.config import Settings
from iona.tools.base import Tool, to_tools_schema

IDLE_TIMEOUT_SECS = 600.0


def default_vad_analyzer() -> Any:
    from pipecat.audio.vad.silero import SileroVADAnalyzer

    return SileroVADAnalyzer()


def interruptible_turn_strategies() -> UserTurnStrategies:
    return UserTurnStrategies(
        start=[
            VADUserTurnStartStrategy(enable_interruptions=True),
            TranscriptionUserTurnStartStrategy(enable_interruptions=True),
        ]
    )


def build_user_params(vad_analyzer: Any) -> LLMUserAggregatorParams:
    return LLMUserAggregatorParams(
        vad_analyzer=vad_analyzer,
        user_turn_strategies=interruptible_turn_strategies(),
    )


def build_processors(
    *,
    transport_input: Any,
    transport_output: Any,
    stt: Any,
    llm: Any,
    tts: Any,
    context: LLMContext,
    vad_analyzer: Any = None,
) -> list:
    user_params = build_user_params(vad_analyzer or default_vad_analyzer())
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
        idle_timeout_secs=IDLE_TIMEOUT_SECS,
        processor_unusable_policy=ProcessorUnusablePolicy.END,
    )
