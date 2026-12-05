import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.request_handler import (
    SmallWebRTCPatchRequest,
    SmallWebRTCRequest,
    SmallWebRTCRequestHandler,
)

from iona import __version__
from iona.config import Settings
from iona.providers.tts import preload_tts
from iona.providers.whisper import preload_whisper
from iona.voices import requested_voice_id, voices_payload, with_voice

BotRunner = Callable[[SmallWebRTCConnection, Settings], Awaitable[None]]

MISSING_WEB_UI_PAGE = """<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Iona</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 40rem; margin: 3rem auto;">
<h1>Iona server is running</h1>
<p>The web UI has not been built yet. Build it with
<code>cd web &amp;&amp; npm ci &amp;&amp; npm run build</code> and restart the server,
or open the hosted UI at
<a href="https://leonard-roepcke.github.io/iona/">leonard-roepcke.github.io/iona</a>
and connect it to this server.</p>
</body>
</html>
"""


async def default_bot_runner(connection: SmallWebRTCConnection, settings: Settings) -> None:
    from iona.bot import run_bot

    await run_bot(connection, settings)


def health_payload(settings: Settings) -> dict:
    return {
        "status": "ok",
        "name": settings.agent.name,
        "version": __version__,
        "providers": {
            "stt": settings.stt.provider,
            "llm": settings.llm.provider,
            "tts": settings.tts.provider,
        },
    }


def add_middlewares_inplace(app: FastAPI, settings: Settings) -> None:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.server.cors_origins),
        allow_methods=["*"],
        allow_headers=["*"],
        allow_private_network=True,
    )


def parse_offer(body: dict[str, Any]) -> SmallWebRTCRequest:
    try:
        return SmallWebRTCRequest.from_dict(body)
    except TypeError as error:
        raise HTTPException(status_code=422, detail="Invalid WebRTC offer") from error


def add_api_routes_inplace(app: FastAPI, settings: Settings, bot_runner: BotRunner) -> None:
    @app.get("/api/health")
    async def health() -> dict:
        return health_payload(settings)

    @app.get("/api/voices")
    async def voices() -> dict:
        return voices_payload(settings)

    @app.post("/api/offer")
    async def offer(body: dict[str, Any], background_tasks: BackgroundTasks) -> dict:
        request = parse_offer(body)
        session_settings = with_voice(settings, requested_voice_id(request.request_data))

        async def on_connection(connection: SmallWebRTCConnection) -> None:
            background_tasks.add_task(bot_runner, connection, session_settings)

        handler: SmallWebRTCRequestHandler = app.state.webrtc_handler
        answer = await handler.handle_web_request(
            request=request, webrtc_connection_callback=on_connection
        )
        return answer or {}

    @app.patch("/api/offer")
    async def ice_candidate(request: SmallWebRTCPatchRequest) -> dict:
        await app.state.webrtc_handler.handle_patch_request(request)
        return {"status": "success"}


def add_web_ui_inplace(app: FastAPI, settings: Settings) -> None:
    web_dir = Path(settings.server.web_dir)
    if (web_dir / "index.html").is_file():
        app.mount("/", StaticFiles(directory=web_dir, html=True), name="web")
        return

    @app.get("/", response_class=HTMLResponse)
    async def index() -> str:
        return MISSING_WEB_UI_PAGE


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if app.state.preload_models:
        await asyncio.to_thread(preload_whisper, app.state.settings)
        await asyncio.to_thread(preload_tts, app.state.settings)
    yield
    await app.state.webrtc_handler.close()


def create_app(
    settings: Settings, bot_runner: BotRunner | None = None, preload_models: bool = False
) -> FastAPI:
    app = FastAPI(title="Iona", version=__version__, lifespan=lifespan)
    app.state.settings = settings
    app.state.preload_models = preload_models
    app.state.webrtc_handler = SmallWebRTCRequestHandler()
    add_middlewares_inplace(app, settings)
    add_api_routes_inplace(app, settings, bot_runner or default_bot_runner)
    add_web_ui_inplace(app, settings)
    return app
