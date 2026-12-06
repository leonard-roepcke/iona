import tomllib
from pathlib import Path

import pytest
from pydantic import SecretStr, ValidationError

from iona.config import Settings, load_settings

REPO_CONFIG = Path(__file__).resolve().parents[1] / "config.toml"

TOML_CONTENT = """
[server]
port = 9000

[llm]
provider = "openai"
model = "gpt-test"
temperature = 0.2

[agent]
name = "Nova"
"""


def write_toml(directory, filename="config.toml"):
    path = directory / filename
    path.write_text(TOML_CONTENT)
    return path


def test_defaults():
    settings = load_settings()
    assert isinstance(settings, Settings)
    assert settings.server.host == "127.0.0.1"
    assert settings.server.port == 7860
    assert "https://leonard-roepcke.github.io" in settings.server.cors_origins
    assert "http://localhost:7860" in settings.server.cors_origins
    assert settings.server.web_dir == "web/dist"
    assert settings.stt.provider == "whisper"
    assert settings.stt.model == "base.en"
    assert settings.llm.provider == "anthropic"
    assert settings.llm.model == "claude-haiku-5-5"
    assert settings.llm.base_url is None
    assert settings.llm.max_tokens == 300
    assert settings.tts.provider == "piper"
    assert settings.tts.voice == "en_GB-southern_english_female-low"
    assert settings.tts.speaker is None
    assert settings.tts.speed == 1.0
    assert settings.tts.use_cuda is False
    assert settings.agent.name == "Iona"
    assert settings.agent.system_prompt is None
    assert settings.agent.greet_on_connect is True
    assert settings.agent.user_name == "Leonard"
    assert settings.agent.greeting == "{name} is online."
    assert settings.agent.farewell == "Goodbye, {user}."
    assert settings.agent.extra_instructions is None
    assert settings.listening.turn_detection == "smart"
    assert settings.listening.end_of_speech_secs == 0.8
    assert settings.listening.max_pause_secs == 3.0
    assert settings.listening.allow_interruptions is True
    assert settings.listening.idle_timeout_secs == 600.0
    assert settings.listening.speech_confidence == 0.7
    assert settings.listening.speech_start_secs == 0.2
    assert settings.listening.speech_stop_secs == 0.2
    assert settings.listening.min_volume == 0.6
    assert settings.tools.enabled == ["get_time", "end_call"]
    assert settings.worker.tools == ["get_time", "list_devices", "set_device_power"]
    assert settings.worker.enabled is True
    assert settings.worker.announce_results is False
    assert settings.worker.model == "claude-sonnet-5-5"
    assert settings.tools.smart_home_provider == "fake"
    assert settings.anthropic_api_key is None
    assert settings.openai_api_key is None


def test_toml_via_explicit_path(isolated_env):
    path = write_toml(isolated_env, filename="custom.toml")
    settings = load_settings(path)
    assert settings.server.port == 9000
    assert settings.llm.provider == "openai"
    assert settings.llm.model == "gpt-test"
    assert settings.llm.temperature == 0.2
    assert settings.agent.name == "Nova"
    assert settings.server.host == "127.0.0.1"


def test_toml_via_string_path(isolated_env):
    path = write_toml(isolated_env, filename="custom.toml")
    assert load_settings(str(path)).server.port == 9000


def test_toml_via_env_variable(isolated_env, monkeypatch):
    path = write_toml(isolated_env, filename="elsewhere.toml")
    monkeypatch.setenv("IONA_CONFIG", str(path))
    assert load_settings().agent.name == "Nova"


def test_toml_in_cwd_is_picked_up(isolated_env):
    write_toml(isolated_env)
    assert load_settings().server.port == 9000


def test_missing_toml_file_is_fine(isolated_env):
    settings = load_settings(isolated_env / "does-not-exist.toml")
    assert settings.server.port == 7860


def test_env_override_with_nested_delimiter(monkeypatch):
    monkeypatch.setenv("IONA_LLM__PROVIDER", "ollama")
    monkeypatch.setenv("IONA_SERVER__PORT", "8123")
    settings = load_settings()
    assert settings.llm.provider == "ollama"
    assert settings.server.port == 8123


def test_env_takes_precedence_over_toml(isolated_env, monkeypatch):
    path = write_toml(isolated_env)
    monkeypatch.setenv("IONA_SERVER__PORT", "9100")
    settings = load_settings(path)
    assert settings.server.port == 9100
    assert settings.llm.provider == "openai"


def test_overrides_take_precedence(isolated_env):
    path = write_toml(isolated_env)
    settings = load_settings(path, agent={"name": "Override"})
    assert settings.agent.name == "Override"


def test_anthropic_key_is_secret(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-very-secret")
    settings = load_settings()
    assert isinstance(settings.anthropic_api_key, SecretStr)
    assert settings.anthropic_api_key.get_secret_value() == "sk-ant-very-secret"
    assert "sk-ant-very-secret" not in repr(settings)
    assert "sk-ant-very-secret" not in str(settings)


def test_prefixed_key_alias(monkeypatch):
    monkeypatch.setenv("IONA_OPENAI_API_KEY", "sk-openai-secret")
    settings = load_settings()
    assert settings.openai_api_key.get_secret_value() == "sk-openai-secret"


def test_repo_config_toml_matches_defaults():
    assert REPO_CONFIG.exists()
    assert load_settings(REPO_CONFIG).model_dump() == Settings().model_dump()


def test_repo_config_toml_sets_every_option():
    parsed = tomllib.loads(REPO_CONFIG.read_text())
    optional_unset = {
        ("agent", "extra_instructions"),
        ("agent", "system_prompt"),
        ("llm", "base_url"),
        ("llm", "temperature"),
        ("tts", "speaker"),
        ("worker", "system_prompt"),
    }
    for section, model in Settings.model_fields.items():
        if model.annotation is None or not hasattr(model.annotation, "model_fields"):
            continue
        for key in model.annotation.model_fields:
            if (section, key) not in optional_unset:
                assert key in parsed[section], f"{section}.{key}"


def test_listening_env_override(monkeypatch):
    monkeypatch.setenv("IONA_LISTENING__TURN_DETECTION", "silence")
    monkeypatch.setenv("IONA_LISTENING__END_OF_SPEECH_SECS", "0.5")
    settings = load_settings()
    assert settings.listening.turn_detection == "silence"
    assert settings.listening.end_of_speech_secs == 0.5


def test_invalid_turn_detection_is_rejected():
    with pytest.raises(ValidationError):
        load_settings(listening={"turn_detection": "telepathy"})


def test_dotenv_file_is_read(isolated_env):
    (isolated_env / ".env").write_text("ANTHROPIC_API_KEY=from-dotenv\nIONA_AGENT__NAME=Dot\n")
    settings = load_settings()
    assert settings.anthropic_api_key.get_secret_value() == "from-dotenv"
    assert settings.agent.name == "Dot"
