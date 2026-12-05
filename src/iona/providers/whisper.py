from functools import lru_cache
from typing import Any

from iona.config import Settings


@lru_cache(maxsize=4)
def load_whisper_model(name: str, device: str, compute_type: str) -> Any:
    from faster_whisper import WhisperModel

    return WhisperModel(name, device=device, compute_type=compute_type)


@lru_cache(maxsize=4)
def shared_whisper_class(base: type) -> type:
    class SharedWhisperSTTService(base):
        def _load(self) -> None:
            self._model = load_whisper_model(
                str(self._settings.model), self._device, self._compute_type
            )

    return SharedWhisperSTTService


def preload_whisper(settings: Settings) -> None:
    if settings.stt.provider != "whisper":
        return
    load_whisper_model(settings.stt.model, settings.stt.device, settings.stt.compute_type)
