import asyncio

from pipecat.frames.frames import LLMMessagesAppendFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.tests.utils import SleepFrame, run_test

from iona.config import load_settings
from iona.pipeline import build_context, build_processors, find_assistant_aggregator
from iona.tools.base import execute_tool
from iona.worker import (
    DELEGATE_TOOL_NAME,
    TaskDelegator,
    TaskOutcome,
    make_aggregator_sink,
    make_delegate_tool,
    outcome_frame,
    outcome_text,
)
from test_pipeline import FakeLLM, FakeSTT, FakeTTS, PassThrough


class HeldWorker:
    def __init__(self, answer="Living room lamp is on.", error=None):
        self.answer = answer
        self.error = error
        self.release = asyncio.Event()
        self.started = asyncio.Event()
        self.tasks = []
        self.cancelled = False

    async def run(self, task):
        self.tasks.append(task)
        self.started.set()
        try:
            await self.release.wait()
        except asyncio.CancelledError:
            self.cancelled = True
            raise
        if self.error is not None:
            raise self.error
        return self.answer


class RecordingSink:
    def __init__(self):
        self.frames = []
        self.delivered = asyncio.Event()

    async def __call__(self, frame):
        self.frames.append(frame)
        self.delivered.set()


def make_delegator(worker, announce=False, timeout_secs=5.0):
    sink = RecordingSink()
    delegator = TaskDelegator(worker, sink, timeout_secs=timeout_secs, announce_results=announce)
    return delegator, sink


async def delegate(delegator, task):
    tool = make_delegate_tool(delegator)
    return await execute_tool([tool], DELEGATE_TOOL_NAME, {"task": task})


def only_message(frame):
    [message] = frame.messages
    return message


async def test_delegate_returns_while_worker_still_runs():
    worker = HeldWorker()
    delegator, sink = make_delegator(worker)
    result = await asyncio.wait_for(delegate(delegator, "Turn on the lamp."), timeout=1)
    assert result == {"status": "started", "task_id": 1}
    await asyncio.wait_for(worker.started.wait(), timeout=1)
    assert worker.tasks == ["Turn on the lamp."]
    assert delegator.running_task_ids == [1]
    assert sink.frames == []
    worker.release.set()
    await asyncio.wait_for(sink.delivered.wait(), timeout=1)
    await asyncio.sleep(0)
    assert delegator.running_task_ids == []


async def test_result_is_injected_without_running_llm():
    worker = HeldWorker()
    delegator, sink = make_delegator(worker)
    await delegate(delegator, "Turn on the lamp.")
    worker.release.set()
    await asyncio.wait_for(sink.delivered.wait(), timeout=1)
    [frame] = sink.frames
    assert isinstance(frame, LLMMessagesAppendFrame)
    assert frame.run_llm is False
    assert frame.interruptible is False
    assert only_message(frame) == {
        "role": "user",
        "content": "[Background task 1 finished] Living room lamp is on.",
    }


async def test_announce_results_runs_llm():
    worker = HeldWorker()
    delegator, sink = make_delegator(worker, announce=True)
    await delegate(delegator, "Turn on the lamp.")
    worker.release.set()
    await asyncio.wait_for(sink.delivered.wait(), timeout=1)
    assert sink.frames[0].run_llm is True


async def test_failed_worker_is_reported():
    worker = HeldWorker(error=RuntimeError("Smart home is offline."))
    delegator, sink = make_delegator(worker)
    await delegate(delegator, "Turn on the lamp.")
    worker.release.set()
    await asyncio.wait_for(sink.delivered.wait(), timeout=1)
    content = only_message(sink.frames[0])["content"]
    assert content == "[Background task 1 failed] Smart home is offline."


async def test_timeout_is_reported():
    delegator, sink = make_delegator(HeldWorker(), timeout_secs=0.05)
    await delegate(delegator, "Something slow.")
    await asyncio.wait_for(sink.delivered.wait(), timeout=1)
    content = only_message(sink.frames[0])["content"]
    assert content.startswith("[Background task 1 failed] Timed out")


async def test_task_ids_increase():
    worker = HeldWorker()
    delegator, _ = make_delegator(worker)
    first = await delegate(delegator, "One")
    second = await delegate(delegator, "Two")
    assert (first["task_id"], second["task_id"]) == (1, 2)
    assert delegator.running_task_ids == [1, 2]
    await delegator.cancel_all()


async def test_empty_task_is_rejected():
    delegator, _ = make_delegator(HeldWorker())
    assert await delegate(delegator, "  ") == {"error": "The task description is empty."}
    assert delegator.running_task_ids == []


async def test_cancel_all_stops_running_tasks():
    worker = HeldWorker()
    delegator, sink = make_delegator(worker)
    await delegate(delegator, "Turn on the lamp.")
    await asyncio.wait_for(worker.started.wait(), timeout=1)
    await delegator.cancel_all()
    assert worker.cancelled is True
    assert delegator.running_task_ids == []
    assert sink.frames == []
    leaked = [task for task in asyncio.all_tasks() if task.get_name().startswith("iona-")]
    assert leaked == []


async def test_no_new_tasks_after_cancel_all():
    delegator, _ = make_delegator(HeldWorker())
    await delegator.cancel_all()
    result = await delegate(delegator, "Too late.")
    assert "error" in result
    assert delegator.running_task_ids == []


def test_outcome_text_and_frame():
    outcome = TaskOutcome(task_id=3, succeeded=True, summary="Done.")
    assert outcome_text(outcome) == "[Background task 3 finished] Done."
    assert outcome_frame(outcome, announce=True).run_llm is True


def build_test_processors(llm, context):
    return build_processors(
        transport_input=PassThrough(),
        transport_output=PassThrough(),
        stt=FakeSTT(),
        llm=llm,
        tts=FakeTTS(),
        context=context,
    )


async def run_pipeline_with_result(announce):
    context = build_context(load_settings(), [])
    llm = FakeLLM()
    processors = build_test_processors(llm, context)
    sink = make_aggregator_sink(find_assistant_aggregator(processors))
    outcome = TaskOutcome(task_id=1, succeeded=True, summary="Living room lamp is on.")

    async def inject_later():
        await asyncio.sleep(0.3)
        await sink(outcome_frame(outcome, announce))

    injector = asyncio.create_task(inject_later())
    await run_test(Pipeline(processors), frames_to_send=[SleepFrame(sleep=1.0)])
    await injector
    return context, llm


def background_messages(messages):
    return [
        message
        for message in messages
        if "[Background task 1 finished]" in str(message.get("content"))
    ]


async def test_pipeline_adds_result_to_context_silently():
    context, llm = await run_pipeline_with_result(announce=False)
    assert background_messages(context.get_messages()) == [
        {"role": "user", "content": "[Background task 1 finished] Living room lamp is on."}
    ]
    assert llm.seen_messages == []


async def test_pipeline_announces_result_when_enabled():
    context, llm = await run_pipeline_with_result(announce=True)
    assert background_messages(context.get_messages())
    assert llm.seen_messages
    assert background_messages(llm.seen_messages[0])
