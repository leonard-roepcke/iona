import asyncio

import pytest
from pipecat.frames.frames import (
    ErrorFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMTextFrame,
    TTSAudioRawFrame,
    TTSStoppedFrame,
    TTSTextFrame,
)
from pipecat.services.kokoro.tts import KokoroTTSService
from pipecat.services.piper.tts import PiperTTSService
from pipecat.services.settings import TTSSettings
from pipecat.services.tts_service import TTSService
from pipecat.tests.utils import SleepFrame, run_test

import iona.providers.tts as tts_module
from iona.config import load_settings
from iona.providers.tts import (
    kokoro_language,
    local_tts_options,
    piper_length_scale,
    piper_speaker_id,
    shared_kokoro_class,
    shared_piper_class,
    speakable_text,
)

SAMPLE_RATE = 16000
PIPECAT_DEFAULT_STOP_FRAME_TIMEOUT_SECS = 3.0
SLOW_FIRST_AUDIO_SECS = PIPECAT_DEFAULT_STOP_FRAME_TIMEOUT_SECS + 0.3


class FakeVoiceTTS(TTSService):
    def __init__(self, first_audio_delay=0.0, **kwargs):
        super().__init__(
            push_start_frame=True,
            push_stop_frames=True,
            sample_rate=SAMPLE_RATE,
            settings=TTSSettings(model=None, voice=None, language=None),
            **kwargs,
        )
        self.first_audio_delay = first_audio_delay
        self.requests = []

    async def run_tts(self, text, context_id):
        self.requests.append(text)
        await asyncio.sleep(self.first_audio_delay)
        if any(char.isalnum() for char in text):
            yield TTSAudioRawFrame(b"\x00\x00" * 1600, SAMPLE_RATE, 1, context_id=context_id)


def reply_frames(*texts):
    return [
        LLMFullResponseStartFrame(),
        *[LLMTextFrame(text) for text in texts],
        LLMFullResponseEndFrame(),
        SleepFrame(sleep=0.5),
    ]


def errors(upstream):
    return [frame.error for frame in upstream if isinstance(frame, ErrorFrame)]


def count(frames, frame_type):
    return sum(isinstance(frame, frame_type) for frame in frames)


async def test_slow_first_audio_without_iona_options_reports_no_audio():
    tts = FakeVoiceTTS(SLOW_FIRST_AUDIO_SECS)
    _, upstream = await run_test(tts, frames_to_send=reply_frames("Good evening."))
    assert any("completed with no audio" in error for error in errors(upstream))


async def test_slow_first_audio_with_iona_options_keeps_one_context():
    tts = FakeVoiceTTS(SLOW_FIRST_AUDIO_SECS, **local_tts_options())
    downstream, upstream = await run_test(tts, frames_to_send=reply_frames("Good evening."))
    assert errors(upstream) == []
    assert count(downstream, TTSAudioRawFrame) == 1
    assert count(downstream, TTSStoppedFrame) == 1


async def test_unspeakable_reply_is_not_sent_to_tts():
    tts = FakeVoiceTTS(**local_tts_options())
    downstream, upstream = await run_test(tts, frames_to_send=reply_frames("... ", "😊"))
    assert errors(upstream) == []
    assert tts.requests == []
    assert count(downstream, TTSAudioRawFrame) == 0


async def test_conversation_continues_after_unspeakable_reply():
    tts = FakeVoiceTTS(**local_tts_options())
    frames = [*reply_frames(" - "), *reply_frames("Certainly. ", "**Done**.")]
    downstream, upstream = await run_test(tts, frames_to_send=frames)
    assert errors(upstream) == []
    assert tts.requests == ["Certainly.", "Done."]
    assert "Certainly." in "".join(
        frame.text for frame in downstream if isinstance(frame, TTSTextFrame)
    )


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Good evening.", "Good evening."),
        ("...", ""),
        (" - ", ""),
        ("😊", ""),
        ("**Done**.", "Done."),
        ("All set 👍", "All set "),
        ("Room 4.", "Room 4."),
    ],
)
def test_speakable_text(text, expected):
    assert speakable_text(text) == expected


def test_piper_speaker_id_resolution():
    speakers = {"prudence": 0, "obadiah": 2}
    assert piper_speaker_id(None, speakers) is None
    assert piper_speaker_id("obadiah", speakers) == 2
    assert piper_speaker_id("7", speakers) == 7
    assert piper_speaker_id(3, speakers) == 3
    with pytest.raises(ValueError, match="prudence"):
        piper_speaker_id("nobody", speakers)


def test_piper_length_scale_follows_speed():
    assert piper_length_scale(1.0, 1.1) is None
    assert piper_length_scale(2.0, 1.0) == 0.5


def test_kokoro_language_from_voice_prefix():
    assert kokoro_language("bm_george") == "en-GB"
    assert kokoro_language("af_heart") == "en-US"


class FakeKokoro:
    voices = {"bm_george": object()}


def piper_settings():
    return PiperTTSService.Settings(
        model=None,
        voice="en_GB-alan-medium",
        language=None,
        speaker_id=None,
        length_scale=None,
        noise_scale=None,
        noise_w_scale=None,
    )


def kokoro_settings(voice):
    return KokoroTTSService.Settings(model=None, voice=voice, language="en-GB", speed=1.0)


def test_piper_sessions_share_one_voice():
    voice = object()
    service_class = shared_piper_class(PiperTTSService)
    first = service_class(voice=voice, settings=piper_settings())
    second = service_class(voice=voice, settings=piper_settings())
    assert first._voice is voice
    assert second._voice is voice


def test_kokoro_sessions_share_one_model():
    kokoro = FakeKokoro()
    service_class = shared_kokoro_class(KokoroTTSService)
    first = service_class(kokoro=kokoro, settings=kokoro_settings("bm_george"))
    assert first._kokoro is kokoro
    with pytest.raises(ValueError, match="bm_lewis"):
        service_class(kokoro=kokoro, settings=kokoro_settings("bm_lewis"))


def test_missing_kokoro_files_have_a_clear_error():
    tts_module.load_kokoro.cache_clear()
    with pytest.raises(tts_module.MissingModelError, match="download_models.sh"):
        tts_module.load_kokoro("missing.onnx", "missing.bin")


def recording_loader(calls):
    def load(*args):
        calls.append(args)

    return load


@pytest.mark.parametrize(
    ("tts", "piper_calls", "kokoro_calls"),
    [
        ({"voice": "en_GB-alan-medium", "models_dir": "voices", "presets": []}, 1, 0),
        ({"provider": "kokoro", "voice": "bm_george", "presets": []}, 0, 1),
        ({"provider": "other", "presets": []}, 0, 0),
        ({}, 2, 0),
        ({"provider": "kokoro", "voice": "bm_george"}, 2, 1),
    ],
)
def test_preload_loads_configured_tts(monkeypatch, tts, piper_calls, kokoro_calls):
    piper, kokoro = [], []
    monkeypatch.setattr(tts_module, "load_piper_voice", recording_loader(piper))
    monkeypatch.setattr(tts_module, "load_kokoro", recording_loader(kokoro))
    tts_module.preload_tts(load_settings(tts=tts))
    assert len(piper) == piper_calls
    assert len(kokoro) == kokoro_calls
