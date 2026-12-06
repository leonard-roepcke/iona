from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema
from pipecat.frames.frames import EndWorkerFrame, TTSSpeakFrame
from pipecat.processors.frame_processor import FrameDirection
from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame

from iona.config import load_settings
from iona.tools import SMART_HOME_PROVIDERS, build_tools, build_worker_tools, select_tools
from iona.tools.base import (
    Tool,
    ToolResult,
    execute_tool,
    make_pipecat_handler,
    register_tools_inplace,
    to_function_schema,
    to_tools_schema,
)
from iona.tools.builtin import make_time_tool
from iona.tools.session import make_end_call_tool
from iona.tools.smart_home import (
    DeviceNotFoundError,
    FakeSmartHomeProvider,
    SmartHomeProvider,
    make_smart_home_tools,
)

FIXED_MOMENT = datetime(2026, 12, 5, 14, 5, tzinfo=timezone(timedelta(hours=1), "CET"))


def fixed_clock():
    return FIXED_MOMENT


async def echo_handler(arguments):
    return {"echo": arguments}


async def failing_handler(arguments):
    raise ValueError("boom")


def make_echo_tool(name="echo", handler=echo_handler):
    return Tool(
        name=name,
        description="Echo the arguments back.",
        properties={"text": {"type": "string", "description": "Text to echo."}},
        required=("text",),
        handler=handler,
    )


class RecordingLLM:
    def __init__(self):
        self.registered = {}

    def register_function(self, name, handler, *args, **kwargs):
        self.registered[name] = handler


def make_params(arguments):
    results = []

    async def result_callback(result, *args, **kwargs):
        results.append(result)

    params = SimpleNamespace(
        function_name="echo",
        tool_call_id="call-1",
        arguments=arguments,
        llm=None,
        context=None,
        result_callback=result_callback,
    )
    return params, results


async def test_get_time_uses_injected_clock():
    tool = make_time_tool(fixed_clock)
    assert tool.name == "get_time"
    result = await tool.handler({})
    assert result["time"] == "14:05"
    assert "Saturday" in result["date"]
    assert "December" in result["date"]
    assert "2026" in result["date"]
    assert result["timezone"] == "CET"


async def test_get_time_default_clock_works():
    result = await make_time_tool().handler({})
    assert set(result) >= {"time", "date", "timezone"}


async def test_execute_unknown_tool():
    result = await execute_tool([make_echo_tool()], "missing", {})
    assert result == {"error": "Unknown tool: missing"}


async def test_execute_handler_error_is_reported():
    tools = [make_echo_tool(handler=failing_handler)]
    assert await execute_tool(tools, "echo", {"text": "hi"}) == {"error": "boom"}


async def test_execute_success():
    result = await execute_tool([make_echo_tool()], "echo", {"text": "hi"})
    assert result == {"echo": {"text": "hi"}}


def test_to_function_schema():
    schema = to_function_schema(make_echo_tool())
    assert isinstance(schema, FunctionSchema)
    assert schema.name == "echo"
    assert schema.description == "Echo the arguments back."
    assert schema.properties == {"text": {"type": "string", "description": "Text to echo."}}
    assert list(schema.required) == ["text"]


def test_to_tools_schema():
    schema = to_tools_schema([make_echo_tool("first"), make_echo_tool("second")])
    assert isinstance(schema, ToolsSchema)
    assert [tool.name for tool in schema.standard_tools] == ["first", "second"]


async def test_fake_smart_home_lists_defaults():
    provider = FakeSmartHomeProvider()
    assert isinstance(provider, SmartHomeProvider)
    devices = await provider.list_devices()
    identifiers = {device.id for device in devices}
    assert {"living_room_lamp", "kitchen_light", "desk_fan"} <= identifiers


async def test_fake_smart_home_set_power():
    provider = FakeSmartHomeProvider()
    updated = await provider.set_power("kitchen_light", True)
    assert updated.id == "kitchen_light"
    assert updated.is_on is True
    devices = {device.id: device for device in await provider.list_devices()}
    assert devices["kitchen_light"].is_on is True
    switched_off = await provider.set_power("kitchen_light", False)
    assert switched_off.is_on is False


async def test_fake_smart_home_does_not_mutate_caller_devices():
    provider = FakeSmartHomeProvider()
    original = await provider.list_devices()
    custom = FakeSmartHomeProvider(devices=original)
    target = original[0]
    await custom.set_power(target.id, not target.is_on)
    assert original[0].is_on == target.is_on
    assert [device.id for device in await custom.list_devices()] == [
        device.id for device in original
    ]


async def test_fake_smart_home_unknown_device():
    provider = FakeSmartHomeProvider()
    with pytest.raises(DeviceNotFoundError):
        await provider.set_power("garage_door", True)
    assert issubclass(DeviceNotFoundError, KeyError)


async def test_smart_home_tools_via_execute_tool():
    tools = make_smart_home_tools(FakeSmartHomeProvider())
    assert {tool.name for tool in tools} == {"list_devices", "set_device_power"}
    listed = await execute_tool(tools, "list_devices", {})
    assert "desk_fan" in str(listed)
    switched = await execute_tool(tools, "set_device_power", {"device_id": "desk_fan", "on": True})
    assert "error" not in str(switched).lower()
    assert "desk_fan" in str(switched)
    after = await execute_tool(tools, "list_devices", {})
    assert after != listed


async def test_smart_home_tool_unknown_device_returns_error():
    tools = make_smart_home_tools(FakeSmartHomeProvider())
    result = await execute_tool(tools, "set_device_power", {"device_id": "nope", "on": True})
    assert "error" in result


def test_set_device_power_schema():
    tools = {tool.name: tool for tool in make_smart_home_tools(FakeSmartHomeProvider())}
    power_tool = tools["set_device_power"]
    assert set(power_tool.properties) == {"device_id", "on"}
    assert set(power_tool.required) == {"device_id", "on"}


def test_smart_home_providers_registry():
    assert "fake" in SMART_HOME_PROVIDERS
    assert "none" in SMART_HOME_PROVIDERS


def test_build_tools_default():
    tools = build_tools(load_settings(), clock=fixed_clock)
    names = [tool.name for tool in tools]
    assert names == ["get_time", "end_call"]


def test_build_tools_filtered():
    settings = load_settings(tools={"enabled": ["get_time"]})
    assert [tool.name for tool in build_tools(settings)] == ["get_time"]


def test_build_tools_empty():
    settings = load_settings(tools={"enabled": []})
    assert build_tools(settings) == []


async def test_build_tools_uses_given_smart_home_and_clock():
    provider = FakeSmartHomeProvider()
    settings = load_settings(tools={"enabled": ["get_time", "set_device_power"]})
    tools = build_tools(settings, clock=fixed_clock, smart_home=provider)
    await execute_tool(tools, "set_device_power", {"device_id": "desk_fan", "on": True})
    devices = {device.id: device for device in await provider.list_devices()}
    assert devices["desk_fan"].is_on is True
    time_result = await execute_tool(tools, "get_time", {})
    assert time_result["time"] == "14:05"


def test_build_tools_without_smart_home():
    settings = load_settings(
        tools={"smart_home_provider": "none", "enabled": ["get_time", "set_device_power"]}
    )
    names = [tool.name for tool in build_tools(settings)]
    assert "get_time" in names
    assert "set_device_power" not in names


async def test_make_pipecat_handler_calls_result_callback():
    handler = make_pipecat_handler([make_echo_tool()], "echo")
    params, results = make_params({"text": "hello"})
    await handler(params)
    assert results == [{"echo": {"text": "hello"}}]


async def test_make_pipecat_handler_reports_errors():
    handler = make_pipecat_handler([make_echo_tool(handler=failing_handler)], "echo")
    params, results = make_params({"text": "hello"})
    await handler(params)
    assert results == [{"error": "boom"}]


async def test_register_tools_inplace():
    llm = RecordingLLM()
    tools = [make_echo_tool("first"), make_echo_tool("second")]
    assert register_tools_inplace(llm, tools) is None
    assert set(llm.registered) == {"first", "second"}
    params, results = make_params({"text": "via registry"})
    await llm.registered["second"](params)
    assert results == [{"echo": {"text": "via registry"}}]


class RecordingProcessor:
    def __init__(self):
        self.pushed = []

    async def push_frame(self, frame, direction):
        self.pushed.append((frame, direction))


async def effect_handler(arguments):
    return ToolResult(
        value={"ok": True},
        run_llm=False,
        frames_before=(TTSSpeakFrame(text="before"),),
        frames_after=(EndWorkerFrame(),),
    )


def make_recording_params(arguments, llm):
    results = []

    async def result_callback(result, *, properties=None):
        results.append((result, properties))

    params = SimpleNamespace(arguments=arguments, llm=llm, result_callback=result_callback)
    return params, results


async def test_tool_result_effects_are_pushed_around_the_result():
    handler = make_pipecat_handler([make_echo_tool(handler=effect_handler)], "echo")
    llm = RecordingProcessor()
    pushed_when_result_arrived = []
    params, results = make_recording_params({}, llm)
    original_callback = params.result_callback

    async def result_callback(result, *, properties=None):
        pushed_when_result_arrived.extend(llm.pushed)
        await original_callback(result, properties=properties)

    params.result_callback = result_callback
    await handler(params)
    assert [type(frame) for frame, _ in pushed_when_result_arrived] == [TTSSpeakFrame]
    assert [type(frame) for frame, _ in llm.pushed] == [TTSSpeakFrame, EndWorkerFrame]
    assert all(direction == FrameDirection.DOWNSTREAM for _, direction in llm.pushed)
    value, properties = results[0]
    assert value == {"ok": True}
    assert properties.run_llm is False


async def test_plain_result_keeps_default_properties():
    handler = make_pipecat_handler([make_echo_tool()], "echo")
    params, results = make_recording_params({"text": "hi"}, None)
    await handler(params)
    assert results == [({"echo": {"text": "hi"}}, None)]


def test_end_call_schema():
    tool = make_end_call_tool()
    assert tool.name == "end_call"
    assert tool.required == ("farewell",)
    assert "farewell" in tool.properties


async def test_end_call_speaks_farewell_then_ends():
    result = await make_end_call_tool().handler({"farewell": "Goodbye, Leonard."})
    assert isinstance(result, ToolResult)
    assert result.run_llm is False
    assert [frame.text for frame in result.frames_before] == ["Goodbye, Leonard."]
    message, end = result.frames_after
    assert isinstance(message, RTVIServerMessageFrame)
    assert message.data == {"type": "call-ended", "reason": "agent"}
    assert isinstance(end, EndWorkerFrame)


async def test_end_call_without_farewell_uses_default():
    result = await make_end_call_tool().handler({"farewell": "  "})
    assert result.frames_before[0].text == "Goodbye, Leonard."


async def test_end_call_uses_configured_user_and_farewell():
    settings = load_settings(agent={"user_name": "Sam", "farewell": "Bye, {user}."})
    tool = next(tool for tool in build_tools(settings) if tool.name == "end_call")
    assert "when Sam says goodbye" in tool.description
    assert "Leonard" not in tool.description
    assert "Bye, Sam." in tool.properties["farewell"]["description"]
    result = await tool.handler({})
    assert result.frames_before[0].text == "Bye, Sam."


def test_end_call_can_be_disabled():
    settings = load_settings(tools={"enabled": ["get_time"]})
    assert "end_call" not in [tool.name for tool in build_tools(settings)]


def test_end_call_registered_on_llm():
    llm = RecordingLLM()
    register_tools_inplace(llm, build_tools(load_settings()))
    assert "end_call" in llm.registered


def test_build_worker_tools_default():
    tools = build_worker_tools(load_settings(), clock=fixed_clock)
    assert [tool.name for tool in tools] == ["get_time", "list_devices", "set_device_power"]


def test_build_worker_tools_never_include_end_call():
    settings = load_settings(worker={"tools": ["get_time", "end_call"]})
    assert [tool.name for tool in build_worker_tools(settings)] == ["get_time"]


async def test_agent_and_worker_tools_share_a_smart_home():
    provider = FakeSmartHomeProvider()
    settings = load_settings(tools={"enabled": ["list_devices"]})
    worker_tools = build_worker_tools(settings, smart_home=provider)
    agent_tools = build_tools(settings, smart_home=provider)
    await execute_tool(worker_tools, "set_device_power", {"device_id": "desk_fan", "on": True})
    listed = await execute_tool(agent_tools, "list_devices", {})
    fan = next(device for device in listed["devices"] if device["id"] == "desk_fan")
    assert fan["is_on"] is True


def test_select_tools_keeps_available_order():
    tools = [make_echo_tool("first"), make_echo_tool("second"), make_echo_tool("third")]
    selected = select_tools(tools, ["third", "first", "missing"])
    assert [tool.name for tool in selected] == ["first", "third"]
