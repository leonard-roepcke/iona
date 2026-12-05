from iona.config import load_settings
from iona.voices import (
    requested_voice_id,
    settings_per_voice,
    voice_options,
    voices_payload,
    with_voice,
)


def test_default_presets_include_vctk_p250():
    payload = voices_payload(load_settings())
    assert payload["default"] == "southern"
    assert [voice["id"] for voice in payload["voices"]] == ["southern", "vctk-p250"]


def test_with_voice_applies_preset():
    settings = with_voice(load_settings(), "vctk-p250")
    assert settings.tts.voice == "en_GB-vctk-medium"
    assert settings.tts.speaker == "p250"
    assert settings.tts.provider == "piper"


def test_unknown_or_missing_voice_keeps_settings():
    settings = load_settings()
    assert with_voice(settings, "nope") is settings
    assert with_voice(settings, None) is settings


def test_configured_voice_outside_presets_is_offered_as_default():
    settings = load_settings(tts={"voice": "en_US-ryan-high"})
    options = voice_options(settings.tts)
    assert options[0].id == "default"
    assert options[0].voice == "en_US-ryan-high"
    assert voices_payload(settings)["default"] == "default"


def test_custom_presets_from_config():
    presets = [{"id": "alan", "label": "Alan", "voice": "en_GB-alan-medium"}]
    settings = load_settings(tts={"voice": "en_GB-alan-medium", "presets": presets})
    assert voices_payload(settings) == {
        "default": "alan",
        "voices": [{"id": "alan", "label": "Alan"}],
    }


def test_requested_voice_id_reads_only_strings():
    assert requested_voice_id({"voice": "southern"}) == "southern"
    assert requested_voice_id({"voice": 3}) is None
    assert requested_voice_id(None) is None
    assert requested_voice_id("southern") is None


def test_settings_per_voice_covers_all_options():
    voices = [settings.tts.voice for settings in settings_per_voice(load_settings())]
    assert voices == ["en_GB-southern_english_female-low", "en_GB-vctk-medium"]
