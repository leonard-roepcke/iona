from abc import ABC, abstractmethod
from collections.abc import Sequence
from dataclasses import asdict, dataclass, replace

from iona.tools.base import Tool


@dataclass(frozen=True)
class Device:
    id: str
    name: str
    kind: str
    room: str
    is_on: bool


class DeviceNotFoundError(KeyError):
    def __str__(self) -> str:
        return str(self.args[0]) if self.args else "Device not found"


DEFAULT_DEVICES = (
    Device(
        id="living_room_lamp",
        name="Living room lamp",
        kind="light",
        room="living room",
        is_on=False,
    ),
    Device(id="kitchen_light", name="Kitchen light", kind="light", room="kitchen", is_on=False),
    Device(id="desk_fan", name="Desk fan", kind="fan", room="office", is_on=False),
)


class SmartHomeProvider(ABC):
    @abstractmethod
    async def list_devices(self) -> list[Device]: ...

    @abstractmethod
    async def set_power(self, device_id: str, is_on: bool) -> Device: ...


class FakeSmartHomeProvider(SmartHomeProvider):
    def __init__(self, devices: Sequence[Device] | None = None) -> None:
        initial = DEFAULT_DEVICES if devices is None else devices
        self._devices = {device.id: device for device in initial}

    async def list_devices(self) -> list[Device]:
        return list(self._devices.values())

    async def set_power(self, device_id: str, is_on: bool) -> Device:
        device = self._devices.get(device_id)
        if device is None:
            known = ", ".join(self._devices) or "none"
            raise DeviceNotFoundError(f"Unknown device: {device_id}. Known devices: {known}")
        updated = replace(device, is_on=is_on)
        self._devices[device_id] = updated
        return updated


def make_smart_home_tools(provider: SmartHomeProvider) -> list[Tool]:
    async def list_devices(arguments: dict) -> dict:
        devices = await provider.list_devices()
        return {"devices": [asdict(device) for device in devices]}

    async def set_device_power(arguments: dict) -> dict:
        device = await provider.set_power(str(arguments["device_id"]), bool(arguments["on"]))
        return {"device": asdict(device)}

    return [
        Tool(
            name="list_devices",
            description="List the smart home devices with their id, room and on/off state.",
            properties={},
            required=(),
            handler=list_devices,
        ),
        Tool(
            name="set_device_power",
            description="Turn a smart home device on or off.",
            properties={
                "device_id": {
                    "type": "string",
                    "description": "The device id, as returned by list_devices.",
                },
                "on": {"type": "boolean", "description": "True to turn on, false to turn off."},
            },
            required=("device_id", "on"),
            handler=set_device_power,
        ),
    ]
