import iona.providers.whisper as whisper_module
from iona.config import load_settings


class FakeModel:
    pass


class FakeBase:
    def __init__(self, model):
        self._settings = type("Settings", (), {"model": model})()
        self._device = "cpu"
        self._compute_type = "int8"
        self._load()


def fake_loader(calls):
    def load(name, device, compute_type):
        calls.append((name, device, compute_type))
        return FakeModel()

    return load


def test_sessions_share_one_loaded_model(monkeypatch):
    calls = []
    cached = whisper_module.lru_cache(maxsize=4)(fake_loader(calls))
    monkeypatch.setattr(whisper_module, "load_whisper_model", cached)
    service_class = whisper_module.shared_whisper_class(FakeBase)
    first = service_class("base.en")
    second = service_class("base.en")
    assert first._model is second._model
    assert calls == [("base.en", "cpu", "int8")]


def test_preload_loads_configured_model(monkeypatch):
    calls = []
    monkeypatch.setattr(whisper_module, "load_whisper_model", fake_loader(calls))
    whisper_module.preload_whisper(load_settings(stt={"model": "tiny.en", "device": "cpu"}))
    assert calls == [("tiny.en", "cpu", "int8")]


def test_preload_skips_other_providers(monkeypatch):
    calls = []
    monkeypatch.setattr(whisper_module, "load_whisper_model", fake_loader(calls))
    whisper_module.preload_whisper(load_settings(stt={"provider": "other"}))
    assert calls == []
