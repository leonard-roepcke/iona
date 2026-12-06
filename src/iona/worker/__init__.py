from collections.abc import Sequence

from iona.config import Settings
from iona.prompts import build_worker_prompt
from iona.providers import MissingApiKeyError, secret_value
from iona.providers.registry import ProviderRegistry
from iona.tools.base import Tool
from iona.worker.anthropic_worker import AnthropicWorker, AnthropicWorkerConfig
from iona.worker.base import WorkerAgent, WorkerBuilder, WorkerError
from iona.worker.delegation import (
    DELEGATE_TOOL_NAME,
    DelegatorClosedError,
    ResultSink,
    TaskDelegator,
    TaskOutcome,
    make_aggregator_sink,
    make_delegate_tool,
    outcome_frame,
    outcome_text,
)

WORKER_REGISTRY: ProviderRegistry[WorkerBuilder] = ProviderRegistry("worker")


def anthropic_worker_config(settings: Settings) -> AnthropicWorkerConfig:
    worker = settings.worker
    return AnthropicWorkerConfig(
        model=worker.model,
        max_tokens=worker.max_tokens,
        max_iterations=worker.max_iterations,
        system_prompt=build_worker_prompt(settings),
        web_search=worker.web_search,
        web_search_max_uses=worker.web_search_max_uses,
    )


def create_anthropic_client(api_key: str) -> object:
    from anthropic import AsyncAnthropic

    return AsyncAnthropic(api_key=api_key)


@WORKER_REGISTRY.register("anthropic")
def create_anthropic_worker_builder(settings: Settings) -> WorkerBuilder:
    api_key = secret_value(settings.anthropic_api_key)
    if api_key is None:
        raise MissingApiKeyError(
            "The anthropic worker provider needs ANTHROPIC_API_KEY. Set it, or disable the "
            "worker with IONA_WORKER__ENABLED=false."
        )
    client = create_anthropic_client(api_key)
    config = anthropic_worker_config(settings)

    def build(tools: Sequence[Tool]) -> WorkerAgent:
        return AnthropicWorker(client, config, tools)

    return build


def create_worker(settings: Settings, tools: Sequence[Tool]) -> WorkerAgent:
    return WORKER_REGISTRY.create(settings.worker.provider, settings)(tools)


__all__ = [
    "DELEGATE_TOOL_NAME",
    "WORKER_REGISTRY",
    "AnthropicWorker",
    "AnthropicWorkerConfig",
    "DelegatorClosedError",
    "ResultSink",
    "TaskDelegator",
    "TaskOutcome",
    "WorkerAgent",
    "WorkerBuilder",
    "WorkerError",
    "anthropic_worker_config",
    "create_worker",
    "make_aggregator_sink",
    "make_delegate_tool",
    "outcome_frame",
    "outcome_text",
]
