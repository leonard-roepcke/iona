from collections.abc import Sequence

from iona.config import Settings
from iona.providers.registry import ProviderRegistry
from iona.tools.base import (
    Tool,
    ToolResult,
    execute_tool,
    make_pipecat_handler,
    register_tools_inplace,
    to_function_schema,
    to_tools_schema,
)
from iona.tools.builtin import Clock, local_now, make_time_tool
from iona.tools.session import make_end_call_tool
from iona.tools.smart_home import (
    Device,
    DeviceNotFoundError,
    FakeSmartHomeProvider,
    SmartHomeProvider,
    make_smart_home_tools,
)

SMART_HOME_PROVIDERS: ProviderRegistry[SmartHomeProvider | None] = ProviderRegistry("smart_home")


@SMART_HOME_PROVIDERS.register("fake")
def create_fake_smart_home(settings: Settings) -> SmartHomeProvider | None:
    return FakeSmartHomeProvider()


@SMART_HOME_PROVIDERS.register("none")
def create_no_smart_home(settings: Settings) -> SmartHomeProvider | None:
    return None


def resolve_smart_home(
    settings: Settings, smart_home: SmartHomeProvider | None
) -> SmartHomeProvider | None:
    if smart_home is not None:
        return smart_home
    return SMART_HOME_PROVIDERS.create(settings.tools.smart_home_provider, settings)


def select_tools(available: Sequence[Tool], names: Sequence[str]) -> list[Tool]:
    wanted = set(names)
    return [tool for tool in available if tool.name in wanted]


def build_worker_toolbox(
    settings: Settings,
    clock: Clock | None = None,
    smart_home: SmartHomeProvider | None = None,
) -> list[Tool]:
    provider = resolve_smart_home(settings, smart_home)
    smart_home_tools = make_smart_home_tools(provider) if provider is not None else []
    return [make_time_tool(clock or local_now), *smart_home_tools]


def build_tools(
    settings: Settings,
    clock: Clock | None = None,
    smart_home: SmartHomeProvider | None = None,
) -> list[Tool]:
    available = [
        *build_worker_toolbox(settings, clock, smart_home),
        make_end_call_tool(settings.agent),
    ]
    return select_tools(available, settings.tools.enabled)


def build_worker_tools(
    settings: Settings,
    clock: Clock | None = None,
    smart_home: SmartHomeProvider | None = None,
) -> list[Tool]:
    return select_tools(build_worker_toolbox(settings, clock, smart_home), settings.worker.tools)


__all__ = [
    "SMART_HOME_PROVIDERS",
    "Device",
    "DeviceNotFoundError",
    "FakeSmartHomeProvider",
    "SmartHomeProvider",
    "Tool",
    "ToolResult",
    "build_tools",
    "build_worker_tools",
    "resolve_smart_home",
    "select_tools",
    "execute_tool",
    "make_end_call_tool",
    "make_pipecat_handler",
    "make_smart_home_tools",
    "make_time_tool",
    "register_tools_inplace",
    "to_function_schema",
    "to_tools_schema",
]
