import asyncio
import itertools
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from loguru import logger
from pipecat.frames.frames import Frame, LLMMessagesAppendFrame

from iona.tools.base import Tool
from iona.worker.base import WorkerAgent

ResultSink = Callable[[Frame], Awaitable[None]]

DELEGATE_TOOL_NAME = "delegate_task"


class DelegatorClosedError(RuntimeError):
    pass


@dataclass(frozen=True)
class TaskOutcome:
    task_id: int
    succeeded: bool
    summary: str


def outcome_text(outcome: TaskOutcome) -> str:
    state = "finished" if outcome.succeeded else "failed"
    return f"[Background task {outcome.task_id} {state}] {outcome.summary}"


def outcome_message(outcome: TaskOutcome) -> dict:
    return {"role": "user", "content": outcome_text(outcome)}


def outcome_frame(outcome: TaskOutcome, announce: bool) -> LLMMessagesAppendFrame:
    frame = LLMMessagesAppendFrame(messages=[outcome_message(outcome)], run_llm=announce)
    frame.interruptible = False
    return frame


def describe_error(error: BaseException) -> str:
    return str(error).strip() or type(error).__name__


async def run_task(
    worker: WorkerAgent, task_id: int, task: str, timeout_secs: float
) -> TaskOutcome:
    try:
        async with asyncio.timeout(timeout_secs):
            summary = await worker.run(task)
    except TimeoutError:
        return TaskOutcome(task_id, False, f"Timed out after {timeout_secs:g} seconds.")
    except Exception as error:
        logger.exception(f"Background task {task_id} failed")
        return TaskOutcome(task_id, False, describe_error(error))
    return TaskOutcome(task_id, True, summary.strip() or "Done.")


def make_aggregator_sink(aggregator: Any) -> ResultSink:
    async def deliver(frame: Frame) -> None:
        await aggregator.queue_frame(frame)

    return deliver


class TaskDelegator:
    def __init__(
        self,
        worker: WorkerAgent,
        sink: ResultSink,
        *,
        timeout_secs: float,
        announce_results: bool = False,
    ) -> None:
        self._worker = worker
        self._sink = sink
        self._timeout_secs = timeout_secs
        self._announce_results = announce_results
        self._jobs: dict[int, asyncio.Task] = {}
        self._task_ids = itertools.count(1)
        self._closed = False

    @property
    def running_task_ids(self) -> list[int]:
        return sorted(self._jobs)

    def start(self, task: str) -> int:
        if self._closed:
            raise DelegatorClosedError("The call is ending; no new background tasks.")
        task_id = next(self._task_ids)
        job = asyncio.create_task(
            self._run_and_deliver(task_id, task), name=f"iona-background-task-{task_id}"
        )
        self._jobs[task_id] = job
        job.add_done_callback(lambda _: self._jobs.pop(task_id, None))
        logger.info(f"Background task {task_id} started: {task}")
        return task_id

    async def _run_and_deliver(self, task_id: int, task: str) -> None:
        outcome = await run_task(self._worker, task_id, task, self._timeout_secs)
        logger.info(outcome_text(outcome))
        try:
            await self._sink(outcome_frame(outcome, self._announce_results))
        except Exception:
            logger.exception(f"Could not deliver the result of background task {task_id}")

    async def cancel_all(self) -> None:
        self._closed = True
        jobs = list(self._jobs.values())
        for job in jobs:
            job.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)


def make_delegate_tool(delegator: TaskDelegator) -> Tool:
    async def delegate_task(arguments: dict) -> dict:
        task = str(arguments.get("task") or "").strip()
        if not task:
            return {"error": "The task description is empty."}
        return {"status": "started", "task_id": delegator.start(task)}

    return Tool(
        name=DELEGATE_TOOL_NAME,
        description=(
            "Hand a task to a background worker and return at once, without waiting for it. "
            "Use it for smart home actions, web searches and anything slow. The result "
            "arrives later as a message starting with '[Background task N finished]' or "
            "'[Background task N failed]'."
        ),
        properties={
            "task": {
                "type": "string",
                "description": (
                    "A complete, self-contained description of what to do, "
                    "for example 'Turn on the living room lamp.'"
                ),
            }
        },
        required=("task",),
        handler=delegate_task,
    )
