import asyncio
import json
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from iona.tools.base import Tool, as_tool_result, execute_tool
from iona.worker.base import WorkerError

WEB_SEARCH_TOOL_TYPE = "web_search_20260318"
STOP_TOOL_USE = "tool_use"
STOP_PAUSE_TURN = "pause_turn"
STOP_REFUSAL = "refusal"
CONTINUE_REASONS = frozenset({STOP_TOOL_USE, STOP_PAUSE_TURN})


@dataclass(frozen=True)
class AnthropicWorkerConfig:
    model: str
    max_tokens: int
    max_iterations: int
    system_prompt: str
    web_search: bool
    web_search_max_uses: int


def to_anthropic_tool(tool: Tool) -> dict:
    return {
        "name": tool.name,
        "description": tool.description,
        "input_schema": {
            "type": "object",
            "properties": dict(tool.properties),
            "required": list(tool.required),
        },
    }


def web_search_tool(max_uses: int) -> dict:
    return {"type": WEB_SEARCH_TOOL_TYPE, "name": "web_search", "max_uses": max_uses}


def build_tool_params(tools: Sequence[Tool], config: AnthropicWorkerConfig) -> list[dict]:
    client_tools = [to_anthropic_tool(tool) for tool in tools]
    if not config.web_search:
        return client_tools
    return [*client_tools, web_search_tool(config.web_search_max_uses)]


def is_error_value(value: Any) -> bool:
    return isinstance(value, dict) and "error" in value


def serialize_value(value: Any) -> str:
    if isinstance(value, str):
        return value
    return json.dumps(value, ensure_ascii=False, default=str)


async def run_tool_call(tools: Sequence[Tool], block: Any) -> dict:
    outcome = await execute_tool(tools, block.name, dict(block.input or {}))
    value = as_tool_result(outcome).value
    return {
        "type": "tool_result",
        "tool_use_id": block.id,
        "content": serialize_value(value),
        "is_error": is_error_value(value),
    }


def tool_use_blocks(content: Sequence[Any]) -> list[Any]:
    return [block for block in content if block.type == "tool_use"]


async def run_tool_calls(tools: Sequence[Tool], content: Sequence[Any]) -> list[dict]:
    calls = tool_use_blocks(content)
    return list(await asyncio.gather(*(run_tool_call(tools, call) for call in calls)))


def final_text(content: Sequence[Any]) -> str:
    texts = [block.text.strip() for block in content if block.type == "text"]
    return " ".join(text for text in texts if text)


def extend_messages(
    messages: Sequence[dict], content: Sequence[Any], tool_results: Sequence[dict]
) -> list[dict]:
    extended = [*messages, {"role": "assistant", "content": list(content)}]
    if not tool_results:
        return extended
    return [*extended, {"role": "user", "content": list(tool_results)}]


def finish(response: Any) -> str:
    if response.stop_reason == STOP_REFUSAL:
        raise WorkerError("The worker declined the task.")
    text = final_text(response.content)
    if not text:
        raise WorkerError(f"The worker stopped ({response.stop_reason}) without an answer.")
    return text


class AnthropicWorker:
    def __init__(self, client: Any, config: AnthropicWorkerConfig, tools: Sequence[Tool]) -> None:
        self._client = client
        self._config = config
        self._tools = tuple(tools)
        self._tool_params = build_tool_params(self._tools, config)

    async def _request(self, messages: Sequence[dict]) -> Any:
        options: dict[str, Any] = {}
        if self._tool_params:
            options["tools"] = self._tool_params
        return await self._client.messages.create(
            model=self._config.model,
            max_tokens=self._config.max_tokens,
            system=self._config.system_prompt,
            messages=list(messages),
            **options,
        )

    async def _next_tool_results(self, response: Any) -> list[dict]:
        if response.stop_reason != STOP_TOOL_USE:
            return []
        return await run_tool_calls(self._tools, response.content)

    async def run(self, task: str) -> str:
        messages: list[dict] = [{"role": "user", "content": task}]
        for _ in range(self._config.max_iterations):
            response = await self._request(messages)
            if response.stop_reason not in CONTINUE_REASONS:
                return finish(response)
            tool_results = await self._next_tool_results(response)
            messages = extend_messages(messages, response.content, tool_results)
        raise WorkerError(
            f"The worker gave up after {self._config.max_iterations} steps without an answer."
        )
