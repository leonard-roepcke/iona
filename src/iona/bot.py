from typing import Any

from loguru import logger
from pipecat.frames.frames import TTSSpeakFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.transports.base_transport import TransportParams
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
from pipecat.workers.runner import WorkerRunner

from iona.config import Settings
from iona.pipeline import (
    build_context,
    build_processors,
    build_worker,
    find_assistant_aggregator,
    set_context_tools_inplace,
)
from iona.prompts import build_greeting
from iona.providers import MissingApiKeyError, create_llm, create_stt, create_tts
from iona.tools import (
    SmartHomeProvider,
    Tool,
    build_tools,
    build_worker_tools,
    register_tools_inplace,
    resolve_smart_home,
)
from iona.worker import (
    TaskDelegator,
    WorkerAgent,
    create_worker,
    make_aggregator_sink,
    make_delegate_tool,
)


def create_transport(connection: SmallWebRTCConnection) -> SmallWebRTCTransport:
    return SmallWebRTCTransport(
        webrtc_connection=connection,
        params=TransportParams(audio_in_enabled=True, audio_out_enabled=True),
    )


def register_event_handlers_inplace(
    transport: SmallWebRTCTransport,
    worker: PipelineWorker,
    runner: WorkerRunner,
    context: LLMContext,
    settings: Settings,
) -> None:
    @transport.event_handler("on_client_connected")
    async def on_client_connected(transport: Any, client: Any) -> None:
        logger.info("Client connected")
        if not settings.agent.greet_on_connect:
            return
        await worker.queue_frames([TTSSpeakFrame(build_greeting(settings))])

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(transport: Any, client: Any) -> None:
        logger.info("Client disconnected")
        await runner.cancel()


def without_worker(settings: Settings) -> Settings:
    worker = settings.worker.model_copy(update={"enabled": False})
    return settings.model_copy(update={"worker": worker})


def prepare_worker(
    settings: Settings, smart_home: SmartHomeProvider | None
) -> tuple[Settings, WorkerAgent | None]:
    if not settings.worker.enabled:
        return settings, None
    try:
        tools = build_worker_tools(settings, smart_home=smart_home)
        return settings, create_worker(settings, tools)
    except MissingApiKeyError as error:
        logger.warning(f"Background worker disabled: {error}")
        return without_worker(settings), None


def build_delegator(
    settings: Settings, worker_agent: WorkerAgent | None, processors: list
) -> TaskDelegator | None:
    if worker_agent is None:
        return None
    return TaskDelegator(
        worker_agent,
        make_aggregator_sink(find_assistant_aggregator(processors)),
        timeout_secs=settings.worker.timeout_secs,
        announce_results=settings.worker.announce_results,
    )


def build_agent_tools(
    settings: Settings, smart_home: SmartHomeProvider | None, delegator: TaskDelegator | None
) -> list[Tool]:
    tools = build_tools(settings, smart_home=smart_home)
    if delegator is None:
        return tools
    return [*tools, make_delegate_tool(delegator)]


async def cancel_background_tasks(delegator: TaskDelegator | None) -> None:
    if delegator is not None:
        await delegator.cancel_all()


async def run_bot(connection: SmallWebRTCConnection, settings: Settings) -> None:
    logger.info(f"Starting call with voice {settings.tts.voice} (speaker {settings.tts.speaker})")
    smart_home = resolve_smart_home(settings, None)
    settings, worker_agent = prepare_worker(settings, smart_home)
    transport = create_transport(connection)
    llm = create_llm(settings)
    context = build_context(settings, [])
    processors = build_processors(
        transport_input=transport.input(),
        transport_output=transport.output(),
        stt=create_stt(settings),
        llm=llm,
        tts=create_tts(settings),
        context=context,
        listening=settings.listening,
    )
    delegator = build_delegator(settings, worker_agent, processors)
    tools = build_agent_tools(settings, smart_home, delegator)
    set_context_tools_inplace(context, tools)
    register_tools_inplace(llm, tools)
    worker = build_worker(Pipeline(processors), settings)
    runner = WorkerRunner(handle_sigint=False)
    register_event_handlers_inplace(transport, worker, runner, context, settings)
    try:
        await runner.add_workers(worker)
        await runner.run()
    finally:
        await cancel_background_tasks(delegator)
