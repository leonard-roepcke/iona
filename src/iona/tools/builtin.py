from collections.abc import Callable
from datetime import datetime

from iona.tools.base import Tool

Clock = Callable[[], datetime]


def local_now() -> datetime:
    return datetime.now().astimezone()


def describe_time(moment: datetime) -> dict:
    return {
        "time": moment.strftime("%H:%M"),
        "date": f"{moment.strftime('%A')}, {moment.day} {moment.strftime('%B %Y')}",
        "timezone": moment.tzname() or "local",
    }


def make_time_tool(clock: Clock = local_now) -> Tool:
    async def get_time(arguments: dict) -> dict:
        return describe_time(clock())

    return Tool(
        name="get_time",
        description="Get the current local time, date and timezone.",
        properties={},
        required=(),
        handler=get_time,
    )
