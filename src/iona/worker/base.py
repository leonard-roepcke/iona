from collections.abc import Callable, Sequence
from typing import Protocol

from iona.tools.base import Tool


class WorkerAgent(Protocol):
    async def run(self, task: str) -> str: ...


WorkerBuilder = Callable[[Sequence[Tool]], WorkerAgent]


class WorkerError(RuntimeError):
    pass
