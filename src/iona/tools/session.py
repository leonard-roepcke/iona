from pipecat.frames.frames import EndWorkerFrame, TTSSpeakFrame
from pipecat.processors.frameworks.rtvi.frames import RTVIServerMessageFrame

from iona.tools.base import Tool, ToolResult

END_CALL_REASON = "agent"
CALL_ENDED_MESSAGE = {"type": "call-ended", "reason": END_CALL_REASON}
DEFAULT_FAREWELL = "Goodbye, Leonard."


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


def make_end_call_tool() -> Tool:
    async def end_call(arguments: dict) -> ToolResult:
        farewell = str(arguments.get("farewell") or "").strip()
        return end_call_result(farewell or DEFAULT_FAREWELL)

    return Tool(
        name="end_call",
        description=(
            "End the voice call. Use only when the conversation is clearly over, for example "
            "when Leonard says goodbye or that he needs nothing else. The farewell is spoken "
            "aloud, then the call disconnects after it has finished playing."
        ),
        properties={
            "farewell": {
                "type": "string",
                "description": "A very short spoken goodbye, for example 'Goodbye, Leonard.'",
            }
        },
        required=("farewell",),
        handler=end_call,
    )
