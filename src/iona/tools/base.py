from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from typing import Any

from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema

ToolHandler = Callable[[dict], Awaitable[Any]]


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    properties: dict
    required: tuple[str, ...]
    handler: ToolHandler


def to_function_schema(tool: Tool) -> FunctionSchema:
    return FunctionSchema(
        name=tool.name,
        description=tool.description,
        properties=dict(tool.properties),
        required=list(tool.required),
    )


def to_tools_schema(tools: Sequence[Tool]) -> ToolsSchema:
    return ToolsSchema(standard_tools=[to_function_schema(tool) for tool in tools])


def find_tool(tools: Sequence[Tool], name: str) -> Tool | None:
    return next((tool for tool in tools if tool.name == name), None)


async def execute_tool(tools: Sequence[Tool], name: str, arguments: dict) -> Any:
    tool = find_tool(tools, name)
    if tool is None:
        return {"error": f"Unknown tool: {name}"}
    try:
        return await tool.handler(dict(arguments or {}))
    except Exception as exc:
        return {"error": str(exc)}


def make_pipecat_handler(tools: Sequence[Tool], name: str) -> Callable[[Any], Awaitable[None]]:
    async def handle(params: Any) -> None:
        result = await execute_tool(tools, name, params.arguments)
        await params.result_callback(result)

    return handle


def register_tools_inplace(llm: Any, tools: Sequence[Tool]) -> None:
    for tool in tools:
        llm.register_function(tool.name, make_pipecat_handler(tools, tool.name))
