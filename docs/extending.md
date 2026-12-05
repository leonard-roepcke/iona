# Extending Iona

Iona has four extension points: providers (STT, LLM, TTS), tools, agent capabilities (tools that act on the session), and smart home providers. All examples follow the project [coding style](../CONTRIBUTING.md#coding-style).

## Adding a provider

Providers live in `iona.providers`. Each kind has a `ProviderRegistry`:

- `STT_REGISTRY`
- `LLM_REGISTRY`
- `TTS_REGISTRY`

A provider is a factory function `Callable[[Settings], Service]` registered under a name. The `register(name)` decorator returns the factory unchanged. `create_stt`, `create_llm` and `create_tts` pick the factory by `settings.<kind>.provider`; an unknown name raises `UnknownProviderError` listing the available names.

Import heavy service modules inside the factory, so importing `iona.providers` never loads a model or an optional SDK.

### Example: an LLM provider for Groq (OpenAI-compatible)

```python
from iona.config import Settings
from iona.prompts import build_system_prompt
from iona.providers import LLM_REGISTRY

GROQ_BASE_URL = "https://api.groq.com/openai/v1"


@LLM_REGISTRY.register("groq")
def create_groq_llm(settings: Settings):
    from pipecat.services.openai.llm import OpenAILLMService

    api_key = settings.openai_api_key.get_secret_value() if settings.openai_api_key else None
    return OpenAILLMService(
        api_key=api_key,
        base_url=settings.llm.base_url or GROQ_BASE_URL,
        settings=OpenAILLMService.Settings(
            model=settings.llm.model,
            system_instruction=build_system_prompt(settings),
        ),
    )
```

Select it:

```bash
IONA_LLM__PROVIDER=groq IONA_LLM__MODEL=llama-3.3-70b-versatile uv run iona
```

Put the factory in `src/iona/providers/__init__.py` next to the built-in ones (or in a module imported from there) so it is registered at startup. STT and TTS providers work the same way with `STT_REGISTRY` and `TTS_REGISTRY`; the factory must return a Pipecat STT or TTS service.

Add a test that checks the name is registered (`"groq" in LLM_REGISTRY`) without constructing the service.

## Adding a tool

A tool is a frozen dataclass `iona.tools.base.Tool`:

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | `str` | Function name the LLM calls |
| `description` | `str` | Tells the LLM when to use the tool |
| `properties` | `dict` | JSON schema properties of the arguments |
| `required` | `tuple[str, ...]` | Required argument names |
| `handler` | `Callable[[dict], Awaitable[Any]]` | Async function receiving the arguments dict |

The handler returns any JSON-serialisable value. It may raise: `execute_tool` turns exceptions into `{"error": "..."}` so the LLM can tell the user what went wrong.

### Example: a dice tool

```python
import random

from iona.tools.base import Tool


def make_dice_tool(rng: random.Random | None = None) -> Tool:
    generator = rng or random.Random()

    async def roll(arguments: dict) -> dict:
        sides = int(arguments.get("sides", 6))
        if sides < 2:
            return {"error": "A die needs at least 2 sides."}
        return {"sides": sides, "result": generator.randint(1, sides)}

    return Tool(
        name="roll_dice",
        description="Roll a die with the given number of sides.",
        properties={"sides": {"type": "integer", "description": "Number of sides, default 6"}},
        required=(),
        handler=roll,
    )
```

To wire it in:

1. Add the tool to the list built by `build_tools` in `src/iona/tools/__init__.py`.
2. Add its name to `tools.enabled` (default list in `config.py`, or your `config.toml`).

`build_tools` filters by `tools.enabled`; the pipeline converts the tools with `to_tools_schema` for the LLM context and registers handlers with `register_tools_inplace`.

Keep tool results short and factual. The LLM turns them into a spoken answer.

## Adding an agent capability

Some tools act on the session itself rather than returning data: speaking a fixed line, notifying the browser, muting, ending the call. Such a handler stays a pure async function, but returns a `ToolResult` from `iona.tools.base` that describes the effects. `make_pipecat_handler` carries them out:

| Field | Type | Meaning |
| --- | --- | --- |
| `value` | `Any` | Result stored in the LLM context as the tool result |
| `run_llm` | `bool \| None` | `False` stops the LLM from answering the result; `None` keeps Pipecat's default |
| `frames_before` | `tuple[Frame, ...]` | Frames pushed downstream from the LLM before the result is delivered |
| `frames_after` | `tuple[Frame, ...]` | Frames pushed downstream from the LLM after the result is delivered |

Frames are pushed downstream in order, so they queue behind what the LLM already produced. Useful frames: `TTSSpeakFrame` (say something), `RTVIServerMessageFrame` (custom message to the client), `EndWorkerFrame` (graceful end after everything queued has played), `InterruptionWorkerFrame` (stop the current speech).

Handlers that return a plain value keep working unchanged; `execute_tool` still turns exceptions into `{"error": ...}`.

### Example: the built-in `end_call`

`src/iona/tools/session.py`:

```python
def end_call_result(farewell: str) -> ToolResult:
    return ToolResult(
        value={"status": "ending call"},
        run_llm=False,
        frames_before=(TTSSpeakFrame(text=farewell),),
        frames_after=(
            RTVIServerMessageFrame(data=dict(CALL_ENDED_MESSAGE)),
            EndWorkerFrame(reason=END_CALL_REASON),
        ),
    )
```

The farewell is spoken, the result is stored without a new LLM turn, the client receives `{"type": "call-ended", "reason": "agent"}`, and the worker ends once the farewell has finished playing (see [architecture](architecture.md#ending-the-call-from-the-server)).

To add your own capability:

1. Write a `make_<name>_tool()` factory in `src/iona/tools/session.py` (or a new module) whose handler returns a `ToolResult`.
2. Add it to `build_tools` and its name to `tools.enabled`.
3. Tell the model when to use it in `DEFAULT_SYSTEM_PROMPT` (`src/iona/prompts.py`) and in the tool description.
4. Test the handler's `ToolResult` directly, and the effect at frame level with `run_test` as in `tests/test_pipeline.py::test_end_call_ends_pipeline_after_farewell_is_spoken`.

## Implementing a smart home provider

Smart home tools (`list_devices`, `set_device_power`) are backed by a `SmartHomeProvider` from `iona.tools.smart_home`:

```python
class SmartHomeProvider(ABC):
    async def list_devices(self) -> list[Device]: ...
    async def set_power(self, device_id: str, is_on: bool) -> Device: ...
```

`Device` is a frozen dataclass with `id`, `name`, `kind`, `room` and `is_on`. `set_power` must raise `DeviceNotFoundError` for unknown ids and return the updated device.

### Example: a Home Assistant provider

```python
import httpx

from iona.tools.smart_home import Device, DeviceNotFoundError, SmartHomeProvider

SUPPORTED_DOMAINS = ("light", "switch", "fan")


def to_device(state: dict) -> Device:
    entity_id = state["entity_id"]
    attributes = state.get("attributes", {})
    return Device(
        id=entity_id,
        name=attributes.get("friendly_name", entity_id),
        kind=entity_id.split(".")[0],
        room=attributes.get("area", "unknown"),
        is_on=state["state"] == "on",
    )


class HomeAssistantProvider(SmartHomeProvider):
    def __init__(self, base_url: str, token: str) -> None:
        self._base_url = base_url.rstrip("/")
        self._headers = {"Authorization": f"Bearer {token}"}

    async def list_devices(self) -> list[Device]:
        async with httpx.AsyncClient(headers=self._headers) as client:
            response = await client.get(f"{self._base_url}/api/states")
            response.raise_for_status()
        states = response.json()
        supported = [state for state in states if state["entity_id"].startswith(SUPPORTED_DOMAINS)]
        return [to_device(state) for state in supported]

    async def set_power(self, device_id: str, is_on: bool) -> Device:
        domain = device_id.split(".")[0]
        service = "turn_on" if is_on else "turn_off"
        async with httpx.AsyncClient(headers=self._headers) as client:
            response = await client.post(
                f"{self._base_url}/api/services/{domain}/{service}",
                json={"entity_id": device_id},
            )
            if response.status_code == 404:
                raise DeviceNotFoundError(device_id)
            response.raise_for_status()
            state_response = await client.get(f"{self._base_url}/api/states/{device_id}")
            state_response.raise_for_status()
        return to_device(state_response.json())
```

Register it in `SMART_HOME_PROVIDERS` (in `src/iona/tools/__init__.py`) under a name such as `"home_assistant"` and select it with `IONA_TOOLS__SMART_HOME_PROVIDER=home_assistant`. Read the URL and token from settings or environment variables; never hard-code tokens.

Test new providers against `make_smart_home_tools(provider)` the same way the tests use `FakeSmartHomeProvider`, with an injected fake HTTP transport instead of a real server.
