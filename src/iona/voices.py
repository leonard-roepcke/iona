from typing import Any

from iona.config import Settings, TtsSettings, VoicePreset


def matches_preset(tts: TtsSettings, preset: VoicePreset) -> bool:
    same_provider = preset.provider in (None, tts.provider)
    return same_provider and preset.voice == tts.voice and preset.speaker == tts.speaker


def configured_voice(tts: TtsSettings) -> VoicePreset:
    return VoicePreset(id="default", label=tts.voice, voice=tts.voice, speaker=tts.speaker)


def voice_options(tts: TtsSettings) -> list[VoicePreset]:
    if any(matches_preset(tts, preset) for preset in tts.presets):
        return list(tts.presets)
    return [configured_voice(tts), *tts.presets]


def default_voice_id(tts: TtsSettings) -> str:
    match = next((preset for preset in tts.presets if matches_preset(tts, preset)), None)
    return match.id if match else "default"


def voices_payload(settings: Settings) -> dict:
    options = voice_options(settings.tts)
    return {
        "default": default_voice_id(settings.tts),
        "voices": [{"id": option.id, "label": option.label} for option in options],
    }


def requested_voice_id(request_data: Any) -> str | None:
    if not isinstance(request_data, dict):
        return None
    voice = request_data.get("voice")
    return voice if isinstance(voice, str) else None


def with_voice(settings: Settings, voice_id: str | None) -> Settings:
    options = voice_options(settings.tts)
    preset = next((option for option in options if option.id == voice_id), None)
    if preset is None:
        return settings
    tts = settings.tts.model_copy(
        update={
            "voice": preset.voice,
            "speaker": preset.speaker,
            "provider": preset.provider or settings.tts.provider,
        }
    )
    return settings.model_copy(update={"tts": tts})


def settings_per_voice(settings: Settings) -> list[Settings]:
    return [with_voice(settings, option.id) for option in voice_options(settings.tts)]
