import os
from pathlib import Path
from typing import Any, Literal

from pydantic import AliasChoices, BaseModel, Field, SecretStr
from pydantic_settings import (
    BaseSettings,
    PydanticBaseSettingsSource,
    SettingsConfigDict,
    TomlConfigSettingsSource,
)

CONFIG_ENV_VAR = "IONA_CONFIG"
DEFAULT_CONFIG_FILE = "config.toml"

DEFAULT_CORS_ORIGINS = [
    "https://leonard-roepcke.github.io",
    "http://localhost:7860",
    "http://127.0.0.1:7860",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


class ServerSettings(BaseModel):
    host: str = "127.0.0.1"
    port: int = 7860
    cors_origins: list[str] = Field(default_factory=lambda: list(DEFAULT_CORS_ORIGINS))
    web_dir: str = "web/dist"


class SttSettings(BaseModel):
    provider: str = "whisper"
    model: str = "base.en"
    device: str = "auto"
    compute_type: str = "int8"
    language: str = "en"


class LlmSettings(BaseModel):
    provider: str = "anthropic"
    model: str = "claude-haiku-5-5"
    base_url: str | None = None
    temperature: float | None = None
    max_tokens: int = 300


class VoicePreset(BaseModel):
    id: str
    label: str
    voice: str
    speaker: int | str | None = None
    provider: str | None = None


def default_voice_presets() -> list[VoicePreset]:
    return [
        VoicePreset(
            id="southern",
            label="Southern English (female)",
            voice="en_GB-southern_english_female-low",
            provider="piper",
        ),
        VoicePreset(
            id="vctk-p250",
            label="VCTK p250",
            voice="en_GB-vctk-medium",
            speaker="p250",
            provider="piper",
        ),
    ]


class TtsSettings(BaseModel):
    provider: str = "piper"
    voice: str = "en_GB-southern_english_female-low"
    speaker: int | str | None = None
    speed: float = Field(default=1.0, gt=0)
    models_dir: str = "models/piper"
    kokoro_model: str = "models/kokoro/kokoro-v1.0.onnx"
    kokoro_voices: str = "models/kokoro/voices-v1.0.bin"
    use_cuda: bool = False
    presets: list[VoicePreset] = Field(default_factory=default_voice_presets)


class AgentSettings(BaseModel):
    name: str = "Iona"
    user_name: str = "Leonard"
    greet_on_connect: bool = True
    greeting: str = "{name} is online."
    farewell: str = "Goodbye, {user}."
    extra_instructions: str | None = None
    system_prompt: str | None = None


class ListeningSettings(BaseModel):
    turn_detection: Literal["smart", "silence"] = "smart"
    end_of_speech_secs: float = Field(default=0.8, ge=0)
    max_pause_secs: float = Field(default=3.0, gt=0)
    allow_interruptions: bool = True
    idle_timeout_secs: float = Field(default=600.0, ge=0)
    speech_confidence: float = Field(default=0.7, ge=0, le=1)
    speech_start_secs: float = Field(default=0.2, ge=0)
    speech_stop_secs: float = Field(default=0.2, ge=0)
    min_volume: float = Field(default=0.6, ge=0, le=1)


class ToolSettings(BaseModel):
    enabled: list[str] = Field(default_factory=lambda: ["get_time", "end_call"])
    smart_home_provider: str = "fake"


class WorkerSettings(BaseModel):
    enabled: bool = True
    provider: str = "anthropic"
    model: str = "claude-sonnet-5-5"
    max_tokens: int = Field(default=8000, gt=0)
    max_iterations: int = Field(default=8, gt=0)
    timeout_secs: float = Field(default=120.0, gt=0)
    web_search: bool = True
    web_search_max_uses: int = Field(default=5, gt=0)
    tools: list[str] = Field(
        default_factory=lambda: ["get_time", "list_devices", "set_device_power"]
    )
    announce_results: bool = False
    system_prompt: str | None = None


def default_config_path() -> Path:
    return Path(os.environ.get(CONFIG_ENV_VAR) or DEFAULT_CONFIG_FILE)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="IONA_",
        env_nested_delimiter="__",
        env_file=".env",
        extra="ignore",
        populate_by_name=True,
    )

    server: ServerSettings = Field(default_factory=ServerSettings)
    stt: SttSettings = Field(default_factory=SttSettings)
    llm: LlmSettings = Field(default_factory=LlmSettings)
    tts: TtsSettings = Field(default_factory=TtsSettings)
    agent: AgentSettings = Field(default_factory=AgentSettings)
    listening: ListeningSettings = Field(default_factory=ListeningSettings)
    tools: ToolSettings = Field(default_factory=ToolSettings)
    worker: WorkerSettings = Field(default_factory=WorkerSettings)
    anthropic_api_key: SecretStr | None = Field(
        default=None,
        validation_alias=AliasChoices(
            "anthropic_api_key", "ANTHROPIC_API_KEY", "IONA_ANTHROPIC_API_KEY"
        ),
    )
    openai_api_key: SecretStr | None = Field(
        default=None,
        validation_alias=AliasChoices("openai_api_key", "OPENAI_API_KEY", "IONA_OPENAI_API_KEY"),
    )

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        toml_path = settings_cls.model_config.get("toml_file") or default_config_path()
        toml_settings = TomlConfigSettingsSource(settings_cls, toml_file=toml_path)
        return init_settings, env_settings, dotenv_settings, toml_settings


def settings_class_for(config_path: Path | str | None) -> type[Settings]:
    if config_path is None:
        return Settings
    config = SettingsConfigDict(**{**Settings.model_config, "toml_file": Path(config_path)})
    return type("Settings", (Settings,), {"model_config": config})


def load_settings(config_path: Path | str | None = None, **overrides: Any) -> Settings:
    return settings_class_for(config_path)(**overrides)
