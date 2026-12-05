import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from iona import __version__
from iona.config import load_settings
from iona.server import create_app

GITHUB_PAGES_ORIGIN = "https://leonard-roepcke.github.io"
LOCAL_ORIGIN = "http://localhost:7860"
EVIL_ORIGIN = "https://evil.example"


class RecordingBotRunner:
    def __init__(self):
        self.calls = []
        self.called = asyncio.Event()

    async def __call__(self, connection, settings):
        self.calls.append((connection, settings))
        self.called.set()


@pytest.fixture
def web_settings(isolated_env):
    return load_settings(server={"web_dir": str(isolated_env / "missing-dist")})


@pytest.fixture
def client(web_settings):
    app = create_app(web_settings, bot_runner=RecordingBotRunner())
    with TestClient(app) as test_client:
        yield test_client


def preflight(client, origin, private_network=False):
    headers = {
        "Origin": origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    }
    if private_network:
        headers["Access-Control-Request-Private-Network"] = "true"
    return client.options("/api/offer", headers=headers)


def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "name": "Iona",
        "version": __version__,
        "providers": {"stt": "whisper", "llm": "anthropic", "tts": "piper"},
    }


@pytest.mark.parametrize("origin", [GITHUB_PAGES_ORIGIN, LOCAL_ORIGIN])
def test_cors_preflight_allowed(client, origin):
    response = preflight(client, origin)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


def test_cors_preflight_rejected(client):
    response = preflight(client, EVIL_ORIGIN)
    assert response.headers.get("access-control-allow-origin") != EVIL_ORIGIN
    assert response.status_code >= 400


def test_cors_simple_request_header(client):
    response = client.get("/api/health", headers={"Origin": GITHUB_PAGES_ORIGIN})
    assert response.headers["access-control-allow-origin"] == GITHUB_PAGES_ORIGIN
    evil = client.get("/api/health", headers={"Origin": EVIL_ORIGIN})
    assert "access-control-allow-origin" not in evil.headers


def test_private_network_preflight(client):
    response = preflight(client, GITHUB_PAGES_ORIGIN, private_network=True)
    assert response.status_code == 200
    assert response.headers["access-control-allow-private-network"] == "true"


def test_private_network_not_granted_to_evil_origin(client):
    response = preflight(client, EVIL_ORIGIN, private_network=True)
    assert response.status_code >= 400
    assert "access-control-allow-origin" not in response.headers


def test_root_fallback_without_build(client):
    response = client.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "npm run build" in response.text


def test_root_serves_built_index(isolated_env):
    web_dir = isolated_env / "dist"
    web_dir.mkdir()
    (web_dir / "index.html").write_text("<html><body>iona-built-ui</body></html>")
    (web_dir / "app.js").write_text("console.log('iona');")
    settings = load_settings(server={"web_dir": str(web_dir)})
    with TestClient(create_app(settings, bot_runner=RecordingBotRunner())) as test_client:
        assert "iona-built-ui" in test_client.get("/").text
        assert test_client.get("/app.js").status_code == 200
        assert test_client.get("/api/health").json()["status"] == "ok"


def test_offer_with_invalid_body(client):
    assert client.post("/api/offer", json={"nothing": "here"}).status_code == 422


def test_patch_unknown_pc_id(client):
    body = {
        "pc_id": "does-not-exist",
        "candidates": [{"candidate": "", "sdp_mid": "0", "sdp_mline_index": 0}],
    }
    assert client.patch("/api/offer", json=body).status_code == 404


def test_handler_stored_on_app_state(web_settings):
    from pipecat.transports.smallwebrtc.request_handler import SmallWebRTCRequestHandler

    app = create_app(web_settings, bot_runner=RecordingBotRunner())
    assert isinstance(app.state.webrtc_handler, SmallWebRTCRequestHandler)


async def post_offer(app, offer, extra=None):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
        body = {"sdp": offer.sdp, "type": offer.type, **(extra or {})}
        return await http.post("/api/offer", json=body)


async def test_real_offer_gets_answer_and_starts_bot(web_settings):
    from aiortc import RTCConfiguration, RTCPeerConnection, RTCSessionDescription
    from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection

    bot_runner = RecordingBotRunner()
    app = create_app(web_settings, bot_runner=bot_runner)
    peer = RTCPeerConnection(configuration=RTCConfiguration(iceServers=[]))
    try:
        peer.addTransceiver("audio", direction="sendrecv")
        await peer.setLocalDescription(await peer.createOffer())
        response = await post_offer(app, peer.localDescription)
        assert response.status_code == 200
        answer = response.json()
        assert answer["type"] == "answer"
        assert answer["sdp"].startswith("v=0")
        assert answer["pc_id"]
        await asyncio.wait_for(bot_runner.called.wait(), timeout=5)
        connection, received_settings = bot_runner.calls[0]
        assert isinstance(connection, SmallWebRTCConnection)
        assert received_settings is web_settings
        await peer.setRemoteDescription(
            RTCSessionDescription(sdp=answer["sdp"], type=answer["type"])
        )
    finally:
        await peer.close()
        await app.state.webrtc_handler.close()


def test_voices_endpoint(client):
    response = client.get("/api/voices")
    assert response.status_code == 200
    payload = response.json()
    assert payload["default"] == "southern"
    assert {"id": "vctk-p250", "label": "VCTK p250"} in payload["voices"]


async def test_offer_with_voice_selects_preset(web_settings):
    from aiortc import RTCConfiguration, RTCPeerConnection

    bot_runner = RecordingBotRunner()
    app = create_app(web_settings, bot_runner=bot_runner)
    peer = RTCPeerConnection(configuration=RTCConfiguration(iceServers=[]))
    try:
        peer.addTransceiver("audio", direction="sendrecv")
        await peer.setLocalDescription(await peer.createOffer())
        extra = {"requestData": {"voice": "vctk-p250"}}
        response = await post_offer(app, peer.localDescription, extra)
        assert response.status_code == 200
        await asyncio.wait_for(bot_runner.called.wait(), timeout=5)
        _, received_settings = bot_runner.calls[0]
        assert received_settings.tts.voice == "en_GB-vctk-medium"
        assert received_settings.tts.speaker == "p250"
    finally:
        await peer.close()
        await app.state.webrtc_handler.close()
