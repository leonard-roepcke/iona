from typing import Any

from iona.config import LlmSettings, Settings
from iona.prompts import build_system_prompt
from iona.providers.registry import ProviderRegistry, UnknownProviderError

DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434/v1"
DEFAULT_OLLAMA_MODEL = "llama3.2"

STT_REGISTRY: ProviderRegistry[Any] = ProviderRegistry("stt")
LLM_REGISTRY: ProviderRegistry[Any] = ProviderRegistry("llm")
TTS_REGISTRY: ProviderRegistry[Any] = ProviderRegistry("tts")


class MissingApiKeyError(RuntimeError):
    pass


def secret_value(secret: Any) -> str | None:
    if secret is None:
        return None
    return secret.get_secret_value() or None


def ollama_model(llm: LlmSettings) -> str:
    if llm.model == LlmSettings.model_fields["model"].default:
        return DEFAULT_OLLAMA_MODEL
    return llm.model


@STT_REGISTRY.register("whisper")
def create_whisper_stt(settings: Settings) -> Any:
    from pipecat.services.whisper.stt import WhisperSTTService
    from pipecat.transcriptions.language import Language

    from iona.providers.whisper import shared_whisper_class

    service_class = shared_whisper_class(WhisperSTTService)
    return service_class(
        device=settings.stt.device,
        compute_type=settings.stt.compute_type,
        settings=WhisperSTTService.Settings(
            model=settings.stt.model, language=Language(settings.stt.language)
        ),
    )


def sampling_options(llm: LlmSettings) -> dict[str, Any]:
    options: dict[str, Any] = {"max_tokens": llm.max_tokens}
    if llm.temperature is not None:
        options["temperature"] = llm.temperature
    return options


@LLM_REGISTRY.register("anthropic")
def create_anthropic_llm(settings: Settings) -> Any:
    api_key = secret_value(settings.anthropic_api_key)
    if api_key is None:
        raise MissingApiKeyError(
            "The anthropic LLM provider needs an API key. Set ANTHROPIC_API_KEY in your "
            "environment or .env file, or choose another provider with IONA_LLM__PROVIDER "
            "(for example 'ollama')."
        )
    from pipecat.services.anthropic.llm import AnthropicLLMService

    return AnthropicLLMService(
        api_key=api_key,
        settings=AnthropicLLMService.Settings(
            model=settings.llm.model,
            system_instruction=build_system_prompt(settings),
            **sampling_options(settings.llm),
        ),
    )


@LLM_REGISTRY.register("ollama")
def create_ollama_llm(settings: Settings) -> Any:
    from pipecat.services.ollama.llm import OLLamaLLMService

    return OLLamaLLMService(
        base_url=settings.llm.base_url or DEFAULT_OLLAMA_BASE_URL,
        settings=OLLamaLLMService.Settings(
            model=ollama_model(settings.llm),
            system_instruction=build_system_prompt(settings),
            **sampling_options(settings.llm),
        ),
    )


@LLM_REGISTRY.register("openai")
def create_openai_llm(settings: Settings) -> Any:
    from pipecat.services.openai.llm import OpenAILLMService

    return OpenAILLMService(
        api_key=secret_value(settings.openai_api_key) or "not-needed",
        base_url=settings.llm.base_url,
        settings=OpenAILLMService.Settings(
            model=settings.llm.model,
            system_instruction=build_system_prompt(settings),
            **sampling_options(settings.llm),
        ),
    )


@TTS_REGISTRY.register("piper")
def create_piper_tts(settings: Settings) -> Any:
    from pipecat.services.piper.tts import PiperTTSService

    from iona.providers.tts import (
        load_piper_voice,
        local_tts_options,
        piper_length_scale,
        piper_model_path,
        piper_speaker_id,
        shared_piper_class,
    )

    tts = settings.tts
    voice = load_piper_voice(str(piper_model_path(tts)), tts.use_cuda)
    service_class = shared_piper_class(PiperTTSService)
    return service_class(
        voice=voice,
        settings=PiperTTSService.Settings(
            model=None,
            voice=tts.voice,
            language=None,
            speaker_id=piper_speaker_id(tts.speaker, dict(voice.config.speaker_id_map)),
            length_scale=piper_length_scale(tts.speed, voice.config.length_scale),
            noise_scale=None,
            noise_w_scale=None,
        ),
        **local_tts_options(),
    )


@TTS_REGISTRY.register("kokoro")
def create_kokoro_tts(settings: Settings) -> Any:
    from pipecat.services.kokoro.tts import KokoroTTSService
    from pipecat.transcriptions.language import Language

    from iona.providers.tts import (
        kokoro_language,
        load_kokoro,
        local_tts_options,
        shared_kokoro_class,
    )

    tts = settings.tts
    service_class = shared_kokoro_class(KokoroTTSService)
    return service_class(
        kokoro=load_kokoro(tts.kokoro_model, tts.kokoro_voices),
        settings=KokoroTTSService.Settings(
            model=None,
            voice=tts.voice,
            language=Language(kokoro_language(tts.voice)),
            speed=tts.speed,
        ),
        **local_tts_options(),
    )


def create_stt(settings: Settings) -> Any:
    return STT_REGISTRY.create(settings.stt.provider, settings)


def create_llm(settings: Settings) -> Any:
    return LLM_REGISTRY.create(settings.llm.provider, settings)


def create_tts(settings: Settings) -> Any:
    return TTS_REGISTRY.create(settings.tts.provider, settings)


__all__ = [
    "LLM_REGISTRY",
    "STT_REGISTRY",
    "TTS_REGISTRY",
    "MissingApiKeyError",
    "ProviderRegistry",
    "UnknownProviderError",
    "create_llm",
    "create_stt",
    "create_tts",
]
