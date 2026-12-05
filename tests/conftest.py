import os

import pytest

SECRET_ENV_NAMES = ("ANTHROPIC_API_KEY", "OPENAI_API_KEY")


@pytest.fixture(autouse=True)
def isolated_env(monkeypatch, tmp_path):
    for name in SECRET_ENV_NAMES:
        monkeypatch.delenv(name, raising=False)
    for name in list(os.environ):
        if name.startswith("IONA_"):
            monkeypatch.delenv(name, raising=False)
    monkeypatch.chdir(tmp_path)
    return tmp_path


@pytest.fixture
def settings():
    from iona.config import load_settings

    return load_settings()
