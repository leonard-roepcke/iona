from pipecat.frames.frames import EndWorkerFrame, TTSSpeakFrame
from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame

from iona.config import AgentSettings
from iona.prompts import build_farewell
from iona.tools.base import Tool, ToolResult

END_CALL_REASON = "agent"
CALL_ENDED_MESSAGE = {"type": "call-ended", "reason": END_CALL_REASON}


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


def end_call_description(user_name: str) -> str:
    return (
        "End the voice call. Use only when the conversation is clearly over, for example "
        f"when {user_name} says goodbye or needs nothing else. The farewell is spoken "
        "aloud, then the call disconnects after it has finished playing."
    )


def make_end_call_tool(agent: AgentSettings | None = None) -> Tool:
    agent = agent or AgentSettings()
    default_farewell = build_farewell(agent)

    async def end_call(arguments: dict) -> ToolResult:
        farewell = str(arguments.get("farewell") or "").strip()
        return end_call_result(farewell or default_farewell)

    return Tool(
        name="end_call",
        description=end_call_description(agent.user_name),
        properties={
            "farewell": {
                "type": "string",
                "description": f"A very short spoken goodbye, for example '{default_farewell}'",
            }
        },
        required=("farewell",),
        handler=end_call,
    )
