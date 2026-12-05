import socket
from pathlib import Path

import pytest

from iona.config import load_settings
from iona.prompts import build_system_prompt
from iona.providers import (
    LLM_REGISTRY,
    STT_REGISTRY,
    TTS_REGISTRY,
    MissingApiKeyError,
    create_llm,
    create_stt,
    create_tts,
)
from iona.providers.registry import ProviderRegistry, UnknownProviderError


class RecordingService:
    def __init__(self, **kwargs):
        self.kwargs = kwargs


class FakeSettings:
    pass


@pytest.fixture
def no_network(monkeypatch):
    def refuse(*args, **kwargs):
        raise AssertionError("network access attempted")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    monkeypatch.setattr(socket, "create_connection", refuse)
    monkeypatch.setattr(socket, "getaddrinfo", refuse)


def test_register_and_create():
    registry = ProviderRegistry("thing")

    @registry.register("alpha")
    def make_alpha(settings):
        return ("alpha", settings)

    fake = FakeSettings()
    assert registry.create("alpha", fake) == ("alpha", fake)
    assert make_alpha(fake) == ("alpha", fake)


def test_names_are_sorted_and_contains():
    registry = ProviderRegistry("thing")
    registry.register("zulu")(lambda settings: "zulu")
    registry.register("alpha")(lambda settings: "alpha")
    assert registry.names() == ["alpha", "zulu"]
    assert "alpha" in registry
    assert "missing" not in registry


def test_unknown_provider_lists_available_names():
    registry = ProviderRegistry("thing")
    registry.register("alpha")(lambda settings: "alpha")
    registry.register("beta")(lambda settings: "beta")
    with pytest.raises(UnknownProviderError) as excinfo:
        registry.create("gamma", FakeSettings())
    message = str(excinfo.value)
    assert "gamma" in message
    assert "alpha" in message
    assert "beta" in message
    assert isinstance(excinfo.value, ValueError)


def test_real_registries_contain_providers():
    assert "whisper" in STT_REGISTRY
    assert {"anthropic", "ollama", "openai"} <= set(LLM_REGISTRY.names())
    assert "piper" in TTS_REGISTRY


def test_unknown_llm_provider_raises():
    settings = load_settings(llm={"provider": "nope"})
    with pytest.raises(UnknownProviderError):
        create_llm(settings)


def test_anthropic_without_key_raises():
    settings = load_settings()
    with pytest.raises(MissingApiKeyError) as excinfo:
        create_llm(settings)
    assert "ANTHROPIC_API_KEY" in str(excinfo.value)
    assert isinstance(excinfo.value, RuntimeError)


def test_anthropic_with_fake_key_builds_service(monkeypatch, no_network):
    from pipecat.services.anthropic.llm import AnthropicLLMService

    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-fake")
    settings = load_settings(llm={"model": "claude-test-model"})
    llm = create_llm(settings)
    assert isinstance(llm, AnthropicLLMService)
    assert llm._settings.model == "claude-test-model"
    assert llm._settings.system_instruction == build_system_prompt(settings)


def test_ollama_builds_service_with_default_model(no_network):
    from pipecat.services.ollama.llm import OLLamaLLMService

    settings = load_settings(llm={"provider": "ollama"})
    llm = create_llm(settings)
    assert isinstance(llm, OLLamaLLMService)
    assert llm._settings.model == "llama3.2"
    assert "localhost:11434" in str(llm._client.base_url)


def test_ollama_respects_explicit_model_and_base_url(no_network):
    settings = load_settings(
        llm={"provider": "ollama", "model": "qwen3", "base_url": "http://gpu-box:11434/v1"}
    )
    llm = create_llm(settings)
    assert llm._settings.model == "qwen3"
    assert "gpu-box" in str(llm._client.base_url)


def test_openai_compatible_builds_service(no_network):
    from pipecat.services.openai.llm import OpenAILLMService

    settings = load_settings(
        llm={"provider": "openai", "model": "local-model", "base_url": "http://127.0.0.1:8080/v1"}
    )
    llm = create_llm(settings)
    assert isinstance(llm, OpenAILLMService)
    assert llm._settings.model == "local-model"
    assert "127.0.0.1:8080" in str(llm._client.base_url)
    assert llm._settings.system_instruction == build_system_prompt(settings)


def test_whisper_factory_arguments(monkeypatch):
    import pipecat.services.whisper.stt as whisper_module

    class FakeWhisper(RecordingService):
        Settings = whisper_module.WhisperSTTService.Settings

    monkeypatch.setattr(whisper_module, "WhisperSTTService", FakeWhisper)
    settings = load_settings(stt={"model": "tiny.en", "device": "cpu", "compute_type": "int8"})
    stt = create_stt(settings)
    assert isinstance(stt, FakeWhisper)
    assert stt.kwargs["device"] == "cpu"
    assert stt.kwargs["compute_type"] == "int8"
    service_settings = stt.kwargs["settings"]
    assert service_settings.model == "tiny.en"
    assert "en" in str(service_settings.language).lower()


def test_piper_factory_arguments(monkeypatch):
    import pipecat.services.piper.tts as piper_module

    class FakePiper(RecordingService):
        Settings = piper_module.PiperTTSService.Settings

    monkeypatch.setattr(piper_module, "PiperTTSService", FakePiper)
    settings = load_settings(
        tts={"voice": "en_GB-alan-low", "models_dir": "voices", "use_cuda": True}
    )
    tts = create_tts(settings)
    assert isinstance(tts, FakePiper)
    assert Path(tts.kwargs["download_dir"]) == Path("voices")
    assert tts.kwargs["use_cuda"] is True
    assert tts.kwargs["settings"].voice == "en_GB-alan-low"
