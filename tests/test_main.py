import pytest
import uvicorn
from fastapi import FastAPI

from iona.__main__ import main


class RecordingRun:
    def __init__(self):
        self.calls = []

    def __call__(self, app, *args, **kwargs):
        self.calls.append((app, args, kwargs))


@pytest.fixture
def recorded_run(monkeypatch):
    recorder = RecordingRun()
    monkeypatch.setattr(uvicorn, "run", recorder)
    return recorder


def test_help_exits_cleanly(capsys):
    with pytest.raises(SystemExit) as excinfo:
        main(["--help"])
    assert excinfo.value.code == 0
    output = capsys.readouterr().out
    assert "--host" in output
    assert "--port" in output
    assert "--config" in output


def test_main_passes_overrides_to_uvicorn(recorded_run):
    main(["--host", "0.0.0.0", "--port", "9999"])
    assert len(recorded_run.calls) == 1
    app, _, kwargs = recorded_run.calls[0]
    assert isinstance(app, FastAPI)
    assert kwargs["host"] == "0.0.0.0"
    assert kwargs["port"] == 9999


def test_main_uses_config_defaults(recorded_run):
    main([])
    _, _, kwargs = recorded_run.calls[0]
    assert kwargs["host"] == "127.0.0.1"
    assert kwargs["port"] == 7860


def test_main_reads_config_file(recorded_run, isolated_env):
    config_path = isolated_env / "custom.toml"
    config_path.write_text("[server]\nport = 8111\n")
    main(["--config", str(config_path)])
    _, _, kwargs = recorded_run.calls[0]
    assert kwargs["port"] == 8111
