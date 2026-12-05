from pipecat.frames.frames import TTSSpeakFrame
from pipecat.processors.aggregators.llm_context import LLMContext

from iona.bot import register_event_handlers_inplace
from iona.config import load_settings
from iona.prompts import build_greeting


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
