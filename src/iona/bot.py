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
from iona.pipeline import build_context, build_processors, build_worker
from iona.prompts import build_greeting
from iona.providers import create_llm, create_stt, create_tts
from iona.tools import build_tools, register_tools_inplace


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


async def run_bot(connection: SmallWebRTCConnection, settings: Settings) -> None:
    logger.info(f"Starting call with voice {settings.tts.voice} (speaker {settings.tts.speaker})")
    transport = create_transport(connection)
    llm = create_llm(settings)
    tools = build_tools(settings)
    register_tools_inplace(llm, tools)
    context = build_context(settings, tools)
    processors = build_processors(
        transport_input=transport.input(),
        transport_output=transport.output(),
        stt=create_stt(settings),
        llm=llm,
        tts=create_tts(settings),
        context=context,
        listening=settings.listening,
    )
    worker = build_worker(Pipeline(processors), settings)
    runner = WorkerRunner(handle_sigint=False)
    register_event_handlers_inplace(transport, worker, runner, context, settings)
    await runner.add_workers(worker)
    await runner.run()
