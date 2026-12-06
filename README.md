# Iona

A personal, privacy-friendly English voice agent built on [Pipecat](https://github.com/pipecat-ai/pipecat).

> [!WARNING]
> **AI disclaimer:** This project was largely designed and written by AI (Claude Code by Anthropic) under the direction of its owner, Leonard Roepcke. It may contain errors, security issues or inaccurate documentation. Review the code before relying on it and use it at your own risk.

[![CI](https://github.com/leonard-roepcke/iona/actions/workflows/ci.yml/badge.svg)](https://github.com/leonard-roepcke/iona/actions/workflows/ci.yml)
[![Pages](https://github.com/leonard-roepcke/iona/actions/workflows/pages.yml/badge.svg)](https://github.com/leonard-roepcke/iona/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## What is Iona?

Iona is a voice assistant you run on your own laptop. A small local server hosts a Pipecat pipeline (speech-to-text, language model, text-to-speech), and a browser UI talks to it over WebRTC. You can use the hosted UI on [GitHub Pages](https://leonard-roepcke.github.io/iona/) or the same UI served by the local server. Audio never leaves your machine except for the LLM call, and even that can be made local with Ollama.

The long-term goal is a home assistant that can control smart home devices through tools.

## Features

- Real-time voice conversation with interruption support (barge-in)
- Voice activity detection with Silero VAD
- Local speech-to-text with Whisper (faster-whisper)
- Pluggable LLMs: Claude (Anthropic, default), Ollama, or any OpenAI-compatible API
- Local text-to-speech with Piper (British male voice by default), optionally Kokoro
- Direct, efficient assistant personality: answers first, acts without needless questions, confirms in a few words
- Tool calling: current time, a smart home tool set backed by a fake in-memory provider (ready for real integrations), and `end_call`, which lets Iona say goodbye and hang up when the conversation is over
- Browser UI with live transcripts, usable from GitHub Pages or `http://localhost:7860`
- Configuration via `config.toml`, `.env` and `IONA_` environment variables
- Provider registry that makes adding new STT, LLM and TTS backends a few lines of code

## Screenshots

The web UI is a calm voice console: a WebGL orb that reacts to your microphone and to Iona's voice, one call button, a collapsible transcript and a settings sheet. It works in dark and light themes and can be installed to a phone's home screen.

<p>
  <img src="docs/screenshots/desktop-dark-speaking.webp" alt="Desktop, dark theme: Iona speaking, with the live transcript beside the orb" width="720" />
</p>
<p>
  <img src="docs/screenshots/phone-light-listening.webp" alt="Phone, light theme: the user is speaking" width="240" />
  <img src="docs/screenshots/phone-dark-ended.webp" alt="Phone, dark theme: Iona ended the call, with a Call again button" width="240" />
</p>

Add `?demo=bot-speaking` (or `idle`, `connecting`, `listening`, `user-speaking`, `thinking`, `ended`, `error`) to the UI's URL to preview a state without a server.

## Architecture

```mermaid
flowchart LR
    UI["Browser UI<br/>(GitHub Pages or localhost)"] <-->|"SmallWebRTC<br/>audio + RTVI events"| Server["Local FastAPI server<br/>127.0.0.1:7860"]
    Server --> Pipeline
    subgraph Pipeline["Pipecat pipeline"]
        direction LR
        VAD["Silero VAD"] --> STT["STT: Whisper"]
        STT --> LLM["LLM: Claude / Ollama /<br/>OpenAI-compatible"]
        LLM --> TTS["TTS: Piper"]
        LLM <--> Tools["Tools: get_time, end_call,<br/>smart home (stub)"]
    end
    TTS -->|audio| UI
```

See [docs/architecture.md](docs/architecture.md) for details.

## Quickstart

Prerequisites:

- Python 3.11+
- [uv](https://docs.astral.sh/uv/)
- A microphone
- An Anthropic API key (or [Ollama](#fully-local-mode-with-ollama) for a fully local setup)
- Node.js 22+ only if you want the server to host the web UI itself

```bash
git clone https://github.com/leonard-roepcke/iona.git
cd iona
uv sync
./scripts/download_models.sh
cp .env.example .env
```

Edit `.env` and set `ANTHROPIC_API_KEY`, then start the server:

```bash
uv run iona
```

Open the UI:

- **Hosted:** <https://leonard-roepcke.github.io/iona/> (connects to `http://localhost:7860` by default; the server URL is editable in the UI)
- **Local:** <http://localhost:7860>. The local server only serves the UI after you build it once:

  ```bash
  cd web && npm ci && npm run build
  ```

Click connect, allow microphone access, and start talking.

Command line options: `uv run iona --host 127.0.0.1 --port 7860 --config path/to/config.toml`.

## Android app

A small native Android app (in [`android/`](android/)) wraps the web UI so you can talk to Iona from your phone. Share the server inside your tailnet with `tailscale serve --bg 7860`, install the APK from the [releases](https://github.com/leonard-roepcke/iona/releases) or the [Android workflow](https://github.com/leonard-roepcke/iona/actions/workflows/android.yml) artifacts, and enter the `https://<laptop>.<tailnet>.ts.net` URL on first start. Like the rest of the project, the app was built by AI. See [docs/android.md](docs/android.md) for setup and troubleshooting.

## Configuration

Settings are read in this order (highest priority first):

1. Command line flags
2. Environment variables prefixed with `IONA_` (nested keys separated by `__`)
3. `.env` file
4. `config.toml` in the current directory (or the path in `IONA_CONFIG` / `--config`)
5. Built-in defaults

| Section | Default provider | Key settings |
| --- | --- | --- |
| `[stt]` | `whisper` | `model = "base.en"`, `device = "auto"`, `language = "en"` |
| `[llm]` | `anthropic` | `model = "claude-haiku-5-5"`, `base_url`, `temperature` (unset), `max_tokens = 300` |
| `[tts]` | `piper` (or `kokoro`) | `voice = "en_GB-southern_english_female-low"`, `speaker`, `speed = 1.0`, `models_dir = "models/piper"`, `kokoro_model`, `kokoro_voices`, `presets` (voices selectable in the app) |
| `[agent]` | | `name = "Iona"`, `user_name = "Leonard"`, `greet_on_connect = true`, `greeting = "{name} is online."`, `farewell = "Goodbye, {user}."`, `extra_instructions`, `system_prompt` |
| `[listening]` | | `turn_detection = "smart"`, `end_of_speech_secs = 0.8`, `max_pause_secs = 3.0`, `allow_interruptions = true`, `idle_timeout_secs = 600`, voice detection tuning |
| `[tools]` | | `enabled = ["get_time", "list_devices", "set_device_power", "end_call"]`, `smart_home_provider = "fake"` |
| `[server]` | | `host = "127.0.0.1"`, `port = 7860`, `cors_origins`, `web_dir = "web/dist"` |

Examples using environment variables:

```bash
IONA_LLM__PROVIDER=ollama IONA_LLM__MODEL=llama3.2 uv run iona
IONA_STT__MODEL=base.en IONA_TTS__VOICE=en_GB-semaine-medium IONA_TTS__SPEAKER=obadiah uv run iona
IONA_TTS__PROVIDER=kokoro IONA_TTS__VOICE=bm_george uv run iona
```

LLM providers:

- `anthropic` (default): needs `ANTHROPIC_API_KEY`.
- `ollama`: talks to `http://localhost:11434/v1` unless `llm.base_url` is set. If `llm.model` is still the Claude default, `llama3.2` is used.
- `openai`: any OpenAI-compatible API. Set `llm.base_url` for non-OpenAI endpoints; uses `OPENAI_API_KEY` if set.

All settings, their defaults and env var names are listed in [docs/configuration.md](docs/configuration.md).

## Fully local mode with Ollama

Run everything on your machine, no API key needed:

```bash
ollama pull llama3.2
IONA_LLM__PROVIDER=ollama IONA_LLM__MODEL=llama3.2 uv run iona
```

Or persist it in `config.toml`:

```toml
[llm]
provider = "ollama"
model = "llama3.2"
```

Pick a model that supports tool calling if you want the tools to work.

## Extending Iona

- **New STT/LLM/TTS provider:** write a factory `Callable[[Settings], Service]` and register it with `@LLM_REGISTRY.register("name")` (or `STT_REGISTRY` / `TTS_REGISTRY`), then select it with `IONA_LLM__PROVIDER=name`.
- **New tool:** create a `Tool` (name, description, JSON-schema properties, required args, async handler) and add it to `build_tools`.
- **New agent capability:** let the handler return a `ToolResult` with frames to push into the pipeline (speech, RTVI messages, ending the session), like `end_call`.
- **Smart home:** implement `SmartHomeProvider` (`list_devices`, `set_power`) and register it in `SMART_HOME_PROVIDERS`.

Full guide with examples: [docs/extending.md](docs/extending.md).

## Development

```bash
uv sync
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

Web UI:

```bash
cd web
npm ci
npm test
npm run build
npm run dev
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for coding style and workflow.

## Browser notes

- **Microphone and secure contexts:** browsers only grant microphone access on secure origins. Chrome and Firefox treat `http://localhost` as secure, so the locally served UI works without HTTPS.
- **Local network access:** when the GitHub Pages UI (an https page) connects to your local server, Chrome may ask for permission to access devices on your local network. Allow it; the server answers the required Private Network Access preflight.
- **Other origins:** the server only accepts requests from the origins in `server.cors_origins`. Add your own if you host the UI elsewhere.

## Roadmap

- Fully local LLM as the default setup
- Smart home integration, starting with a Home Assistant provider
- Wake word detection
- More voices and languages
- Hand tracking and gestures (see [docs/future-ideas.md](docs/future-ideas.md))

## Security

The server has no authentication and binds to `127.0.0.1` by default. Do not expose it to the internet. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Leonard Roepcke
