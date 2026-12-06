import asyncio
from types import SimpleNamespace

import pytest

from iona.config import load_settings
from iona.providers import MissingApiKeyError
from iona.providers.registry import UnknownProviderError
from iona.tools import FakeSmartHomeProvider, build_worker_tools
from iona.tools.base import Tool
from iona.worker import (
    WORKER_REGISTRY,
    AnthropicWorker,
    AnthropicWorkerConfig,
    WorkerError,
    anthropic_worker_config,
    create_worker,
)
from iona.worker.anthropic_worker import WEB_SEARCH_TOOL_TYPE
from iona.worker.delegation import run_task


def text_block(text):
    return SimpleNamespace(type="text", text=text)


def tool_use_block(block_id, name, arguments):
    return SimpleNamespace(type="tool_use", id=block_id, name=name, input=arguments)


def server_tool_block(block_id):
    return SimpleNamespace(type="server_tool_use", id=block_id, name="web_search", input={})


def api_response(stop_reason, *content):
    return SimpleNamespace(stop_reason=stop_reason, content=list(content))


class ScriptedMessages:
    def __init__(self, responses):
        self.responses = list(responses)
        self.requests = []

    async def create(self, **kwargs):
        self.requests.append(kwargs)
        reply = self.responses.pop(0)
        if isinstance(reply, BaseException):
            raise reply
        return reply


class HangingMessages:
    def __init__(self):
        self.release = asyncio.Event()

    async def create(self, **kwargs):
        await self.release.wait()
        return api_response("end_turn", text_block("too late"))


def scripted_client(*responses):
    return SimpleNamespace(messages=ScriptedMessages(responses))


def make_config(**overrides):
    values = {
        "model": "claude-sonnet-5-5",
        "max_tokens": 1000,
        "max_iterations": 5,
        "system_prompt": "You are a worker.",
        "web_search": True,
        "web_search_max_uses": 3,
    }
    return AnthropicWorkerConfig(**{**values, **overrides})


def make_worker(client, provider=None, **overrides):
    tools = build_worker_tools(load_settings(), smart_home=provider or FakeSmartHomeProvider())
    return AnthropicWorker(client, make_config(**overrides), tools)


def tool_results_of(request):
    return request["messages"][-1]["content"]


async def test_tool_use_then_final_text():
    provider = FakeSmartHomeProvider()
    client = scripted_client(
        api_response(
            "tool_use",
            text_block("Switching it on."),
            tool_use_block("toolu_1", "set_device_power", {"device_id": "desk_fan", "on": True}),
        ),
        api_response("end_turn", text_block("Desk fan is on.")),
    )
    result = await make_worker(client, provider).run("Turn on the desk fan.")
    assert result == "Desk fan is on."
    devices = {device.id: device for device in await provider.list_devices()}
    assert devices["desk_fan"].is_on is True
    first, second = client.messages.requests
    assert first["messages"] == [{"role": "user", "content": "Turn on the desk fan."}]
    assert second["messages"][1]["role"] == "assistant"
    [tool_result] = tool_results_of(second)
    assert tool_result["type"] == "tool_result"
    assert tool_result["tool_use_id"] == "toolu_1"
    assert tool_result["is_error"] is False
    assert "desk_fan" in tool_result["content"]


async def test_parallel_tool_calls_answered_in_one_message():
    client = scripted_client(
        api_response(
            "tool_use",
            tool_use_block("toolu_1", "get_time", {}),
            tool_use_block("toolu_2", "list_devices", {}),
        ),
        api_response("end_turn", text_block("Done.")),
    )
    await make_worker(client).run("What time is it and what is on?")
    results = tool_results_of(client.messages.requests[1])
    assert [result["tool_use_id"] for result in results] == ["toolu_1", "toolu_2"]


async def test_tool_errors_are_reported_to_the_model():
    client = scripted_client(
        api_response(
            "tool_use",
            tool_use_block("toolu_1", "set_device_power", {"device_id": "garage", "on": True}),
            tool_use_block("toolu_2", "open_garage", {}),
        ),
        api_response("end_turn", text_block("There is no garage device.")),
    )
    result = await make_worker(client).run("Open the garage.")
    assert result == "There is no garage device."
    results = tool_results_of(client.messages.requests[1])
    assert all(result["is_error"] for result in results)
    assert "Unknown tool: open_garage" in results[1]["content"]


async def test_pause_turn_resends_paused_content():
    paused = api_response("pause_turn", server_tool_block("srvtoolu_1"))
    client = scripted_client(paused, api_response("end_turn", text_block("It will rain.")))
    result = await make_worker(client).run("Weather tomorrow?")
    assert result == "It will rain."
    second = client.messages.requests[1]
    assert len(second["messages"]) == 2
    assert second["messages"][1] == {"role": "assistant", "content": paused.content}


async def test_request_carries_model_system_and_tools():
    client = scripted_client(api_response("end_turn", text_block("Hi.")))
    await make_worker(client).run("Hello")
    request = client.messages.requests[0]
    assert request["model"] == "claude-sonnet-5-5"
    assert request["max_tokens"] == 1000
    assert request["system"] == "You are a worker."
    names = [tool["name"] for tool in request["tools"]]
    assert names == ["get_time", "list_devices", "set_device_power", "web_search"]
    web_search = request["tools"][-1]
    assert web_search == {"type": WEB_SEARCH_TOOL_TYPE, "name": "web_search", "max_uses": 3}
    power = request["tools"][2]["input_schema"]
    assert power["type"] == "object"
    assert set(power["required"]) == {"device_id", "on"}


async def test_web_search_can_be_disabled():
    client = scripted_client(api_response("end_turn", text_block("Hi.")))
    await make_worker(client, web_search=False).run("Hello")
    names = [tool["name"] for tool in client.messages.requests[0]["tools"]]
    assert "web_search" not in names


async def test_no_tools_sends_no_tools_param():
    client = scripted_client(api_response("end_turn", text_block("Hi.")))
    worker = AnthropicWorker(client, make_config(web_search=False), [])
    await worker.run("Hello")
    assert "tools" not in client.messages.requests[0]


async def test_iteration_limit():
    looping = [
        api_response("tool_use", tool_use_block(f"toolu_{i}", "get_time", {})) for i in range(3)
    ]
    client = scripted_client(*looping)
    with pytest.raises(WorkerError, match="3 steps"):
        await make_worker(client, max_iterations=3).run("Loop forever")
    assert len(client.messages.requests) == 3


async def test_refusal_raises():
    client = scripted_client(api_response("refusal"))
    with pytest.raises(WorkerError, match="declined"):
        await make_worker(client).run("Something")


async def test_empty_answer_raises():
    client = scripted_client(api_response("max_tokens"))
    with pytest.raises(WorkerError, match="max_tokens"):
        await make_worker(client).run("Something")


async def test_api_error_propagates_and_becomes_failed_outcome():
    client = scripted_client(RuntimeError("overloaded"))
    with pytest.raises(RuntimeError, match="overloaded"):
        await make_worker(client).run("Something")
    outcome = await run_task(make_worker(scripted_client(RuntimeError("overloaded"))), 4, "x", 5)
    assert outcome.succeeded is False
    assert outcome.task_id == 4
    assert outcome.summary == "overloaded"


async def test_hanging_request_times_out():
    client = SimpleNamespace(messages=HangingMessages())
    outcome = await run_task(make_worker(client), 2, "Slow task", 0.05)
    assert outcome.succeeded is False
    assert "Timed out after 0.05 seconds" in outcome.summary


def test_registry_has_anthropic():
    assert "anthropic" in WORKER_REGISTRY


def test_create_worker_needs_api_key():
    with pytest.raises(MissingApiKeyError):
        create_worker(load_settings(), [])


def test_create_anthropic_worker():
    settings = load_settings(anthropic_api_key="test-key")
    worker = create_worker(settings, build_worker_tools(settings))
    assert isinstance(worker, AnthropicWorker)


def test_unknown_worker_provider():
    settings = load_settings(worker={"provider": "nope"})
    with pytest.raises(UnknownProviderError):
        create_worker(settings, [])


def test_custom_worker_provider_by_config(monkeypatch):
    class LocalWorker:
        def __init__(self, tools):
            self.tools = tools

        async def run(self, task):
            return task

    def create_local(settings):
        return LocalWorker

    monkeypatch.setitem(WORKER_REGISTRY._factories, "local", create_local)
    tool = Tool(name="noop", description="", properties={}, required=(), handler=None)
    worker = create_worker(load_settings(worker={"provider": "local"}), [tool])
    assert isinstance(worker, LocalWorker)
    assert worker.tools == [tool]


def test_anthropic_worker_config_from_settings():
    settings = load_settings(
        agent={"name": "Nova"},
        worker={"model": "claude-opus-5-5", "web_search": False, "web_search_max_uses": 2},
    )
    config = anthropic_worker_config(settings)
    assert config.model == "claude-opus-5-5"
    assert config.web_search is False
    assert config.web_search_max_uses == 2
    assert "Nova" in config.system_prompt
    assert "{name}" not in config.system_prompt


def test_anthropic_worker_config_prompt_override():
    settings = load_settings(worker={"system_prompt": "Be brief."})
    assert anthropic_worker_config(settings).system_prompt == "Be brief."
