from pipecat.frames.frames import TTSSpeakFrame
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMAssistantAggregator

from iona.bot import (
    build_agent_tools,
    build_delegator,
    cancel_background_tasks,
    prepare_worker,
    register_event_handlers_inplace,
)
from iona.config import load_settings
from iona.prompts import build_greeting, build_system_prompt
from iona.tools import FakeSmartHomeProvider
from iona.worker import AnthropicWorker


class FakeTransport:
    def __init__(self):
        self.handlers = {}

    def event_handler(self, name):
        def decorate(handler):
            self.handlers[name] = handler
            return handler

        return decorate


class FakeWorker:
    def __init__(self):
        self.queued = []

    async def queue_frames(self, frames):
        self.queued.extend(frames)


class FakeRunner:
    def __init__(self):
        self.cancelled = False

    async def cancel(self):
        self.cancelled = True


def wire(settings):
    transport = FakeTransport()
    worker = FakeWorker()
    runner = FakeRunner()
    context = LLMContext(messages=[])
    register_event_handlers_inplace(transport, worker, runner, context, settings)
    return transport, worker, runner, context


async def test_greets_on_connect():
    transport, worker, _, context = wire(load_settings())
    await transport.handlers["on_client_connected"](transport, object())
    spoken = [frame.text for frame in worker.queued if isinstance(frame, TTSSpeakFrame)]
    assert spoken == [build_greeting(load_settings())]
    assert context.get_messages() == []


async def test_no_greeting_when_disabled():
    settings = load_settings(agent={"greet_on_connect": False})
    transport, worker, _, context = wire(settings)
    await transport.handlers["on_client_connected"](transport, object())
    assert context.get_messages() == []
    assert worker.queued == []


async def test_cancels_on_disconnect():
    transport, _, runner, _ = wire(load_settings())
    await transport.handlers["on_client_disconnected"](transport, object())
    assert runner.cancelled is True


async def test_prepare_worker_without_api_key_disables_worker():
    settings, worker_agent = prepare_worker(load_settings(), FakeSmartHomeProvider())
    assert worker_agent is None
    assert settings.worker.enabled is False
    assert "delegate_task" not in build_system_prompt(settings)


def test_prepare_worker_with_api_key():
    settings, worker_agent = prepare_worker(
        load_settings(anthropic_api_key="test-key"), FakeSmartHomeProvider()
    )
    assert isinstance(worker_agent, AnthropicWorker)
    assert settings.worker.enabled is True
    assert "delegate_task" in build_system_prompt(settings)


def test_prepare_worker_disabled_by_config():
    settings = load_settings(anthropic_api_key="test-key", worker={"enabled": False})
    assert prepare_worker(settings, None) == (settings, None)


class EchoWorker:
    async def run(self, task):
        return task


def make_aggregators():
    return [LLMAssistantAggregator(LLMContext(messages=[]))]


def test_agent_tools_with_and_without_delegator():
    settings = load_settings()
    delegator = build_delegator(settings, EchoWorker(), make_aggregators())
    with_worker = [tool.name for tool in build_agent_tools(settings, None, delegator)]
    without_worker = [tool.name for tool in build_agent_tools(settings, None, None)]
    assert with_worker == ["get_time", "end_call", "delegate_task"]
    assert without_worker == ["get_time", "end_call"]
    assert build_delegator(settings, None, make_aggregators()) is None


async def test_cancel_background_tasks():
    await cancel_background_tasks(None)
    delegator = build_delegator(load_settings(), EchoWorker(), make_aggregators())
    await cancel_background_tasks(delegator)
    assert delegator.running_task_ids == []
