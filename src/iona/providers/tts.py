import unicodedata
from functools import lru_cache
from pathlib import Path
from typing import Any

from iona.config import Settings, TtsSettings

LOCAL_TTS_STOP_FRAME_TIMEOUT_SECS = 30.0
MARKDOWN_MARKERS = frozenset("*#`")
KOKORO_LANGUAGES = {
    "a": "en-US",
    "b": "en-GB",
    "e": "es",
    "f": "fr",
    "h": "hi",
    "i": "it",
    "j": "ja",
    "p": "pt-BR",
    "z": "zh",
}


class MissingModelError(FileNotFoundError):
    pass


def is_spoken_character(char: str) -> bool:
    return char not in MARKDOWN_MARKERS and unicodedata.category(char) != "So"


def speakable_text(text: str) -> str:
    cleaned = "".join(char for char in text if is_spoken_character(char))
    if not any(char.isalnum() for char in cleaned):
        return ""
    return cleaned


async def speakable_text_transform(text: str, text_type: str) -> str:
    return speakable_text(text)


def local_tts_options() -> dict[str, Any]:
    return {
        "stop_frame_timeout_s": LOCAL_TTS_STOP_FRAME_TIMEOUT_SECS,
        "text_transforms": [("*", speakable_text_transform)],
    }


def piper_model_path(tts: TtsSettings) -> Path:
    return Path(tts.models_dir) / f"{tts.voice}.onnx"


@lru_cache(maxsize=4)
def load_piper_voice(model_path: str, use_cuda: bool) -> Any:
    from piper_tts import PiperVoice
    from piper_tts.download_voices import download_voice

    path = Path(model_path)
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        download_voice(path.stem, path.parent)
    return PiperVoice.load(path, use_cuda=use_cuda)


def piper_speaker_id(speaker: int | str | None, speaker_ids: dict[str, int]) -> int | None:
    if speaker is None or isinstance(speaker, int):
        return speaker
    if speaker.isdigit():
        return int(speaker)
    if speaker not in speaker_ids:
        available = ", ".join(sorted(speaker_ids)) or "none"
        raise ValueError(f"Unknown Piper speaker '{speaker}'. Available: {available}")
    return speaker_ids[speaker]


def piper_length_scale(speed: float, voice_length_scale: float) -> float | None:
    if speed == 1.0:
        return None
    return voice_length_scale / speed


@lru_cache(maxsize=4)
def shared_piper_class(base: type) -> type:
    class SharedPiperTTSService(base):
        def __init__(self, *, voice: Any, settings: Any, **kwargs: Any) -> None:
            super(base, self).__init__(
                push_start_frame=True, push_stop_frames=True, settings=settings, **kwargs
            )
            self._voice = voice

    return SharedPiperTTSService


def kokoro_language(voice: str) -> str:
    return KOKORO_LANGUAGES.get(voice[:1], "en-US")


def require_file(path: str) -> str:
    if not Path(path).is_file():
        raise MissingModelError(
            f"Kokoro model file '{path}' is missing. Download it with "
            "WITH_KOKORO=1 scripts/download_models.sh or set tts.kokoro_model and "
            "tts.kokoro_voices."
        )
    return path


@lru_cache(maxsize=2)
def load_kokoro(model_path: str, voices_path: str) -> Any:
    from kokoro_onnx import Kokoro

    return Kokoro(require_file(model_path), require_file(voices_path))


@lru_cache(maxsize=4)
def shared_kokoro_class(base: type) -> type:
    class SharedKokoroTTSService(base):
        def __init__(self, *, kokoro: Any, settings: Any, **kwargs: Any) -> None:
            super(base, self).__init__(
                push_start_frame=True, push_stop_frames=True, settings=settings, **kwargs
            )
            self._kokoro = kokoro
            if settings.voice not in kokoro.voices:
                raise ValueError(f"Kokoro voice '{settings.voice}' is not in the voices file")

    return SharedKokoroTTSService


def preload_tts(settings: Settings) -> None:
    from iona.voices import settings_per_voice

    for voice_settings in settings_per_voice(settings):
        preload_voice(voice_settings)


def preload_voice(settings: Settings) -> None:
    tts = settings.tts
    if tts.provider == "piper":
        load_piper_voice(str(piper_model_path(tts)), tts.use_cuda)
    if tts.provider == "kokoro":
        load_kokoro(tts.kokoro_model, tts.kokoro_voices)
