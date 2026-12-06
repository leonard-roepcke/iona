# Configuration

Iona uses [pydantic-settings](https://docs.pydantic.dev/latest/concepts/pydantic_settings/). Every setting can be set in `config.toml`, in `.env`, or as an environment variable.

## Sources and precedence

Highest priority first:

1. Explicit overrides (command line flags `--host` / `--port`, or keyword arguments to `load_settings`)
2. Environment variables
3. `.env` file in the current directory
4. TOML file: the path given by `--config`, else `IONA_CONFIG`, else `config.toml` in the current directory (a missing file is fine)
5. Built-in defaults

Environment variable names use the prefix `IONA_` and `__` to separate nesting levels. The TOML key `[llm] model` becomes `IONA_LLM__MODEL`.

List values are given as JSON in environment variables:

```bash
IONA_TOOLS__ENABLED='["get_time"]'
```

## Agent

| TOML key | Env var | Default | Description |
| --- | --- | --- | --- |
| `agent.name` | `IONA_AGENT__NAME` | `"Iona"` | Name the assistant uses for itself. |
| `agent.user_name` | `IONA_AGENT__USER_NAME` | `"Leonard"` | Your name. Used in the built-in prompt, the default farewell and the `end_call` tool description. |
| `agent.greet_on_connect` | `IONA_AGENT__GREET_ON_CONNECT` | `true` | Iona greets you when you connect. |
| `agent.greeting` | `IONA_AGENT__GREETING` | `"{name} is online."` | Fixed greeting spoken on connect, without an LLM call. `{name}` is replaced by `agent.name`, `{user}` by `agent.user_name`. |
| `agent.farewell` | `IONA_AGENT__FAREWELL` | `"Goodbye, {user}."` | Example goodbye in the prompt, and the one spoken when `end_call` is called without a farewell. Same placeholders as `greeting`. |
| `agent.extra_instructions` | `IONA_AGENT__EXTRA_INSTRUCTIONS` | none | Text appended to the system prompt (built-in or custom), separated by a blank line. The easy way to add your own rules. |
| `agent.system_prompt` | `IONA_AGENT__SYSTEM_PROMPT` | none | Replaces the built-in `DEFAULT_SYSTEM_PROMPT` (direct, concise, spoken-friendly, knows when to use `end_call`), which otherwise gets `name`, `user_name` and `farewell` filled in. A custom prompt should tell the model when to call `end_call` if that tool is enabled. |

## Listening

When Iona decides that you have finished speaking, and when she hangs up on silence.

| TOML key | Env var | Default | Description |
| --- | --- | --- | --- |
| `listening.turn_detection` | `IONA_LISTENING__TURN_DETECTION` | `"smart"` | `smart`: the local Smart Turn v3 model judges from your voice whether your sentence is finished. `silence`: a fixed silence timeout. |
| `listening.end_of_speech_secs` | `IONA_LISTENING__END_OF_SPEECH_SECS` | `0.8` | `silence` mode: total seconds of silence before Iona answers. Lower is snappier but may cut you off mid-thought. Never shorter than `speech_stop_secs`. |
| `listening.max_pause_secs` | `IONA_LISTENING__MAX_PAUSE_SECS` | `3.0` | `smart` mode: longest silence Iona waits while the model thinks you are not done yet. |
| `listening.allow_interruptions` | `IONA_LISTENING__ALLOW_INTERRUPTIONS` | `true` | Talking while Iona speaks stops her. |
| `listening.idle_timeout_secs` | `IONA_LISTENING__IDLE_TIMEOUT_SECS` | `600.0` | Hang up after this many seconds without activity. `0` disables it. |
| `listening.speech_confidence` | `IONA_LISTENING__SPEECH_CONFIDENCE` | `0.7` | Silero VAD confidence (0 to 1) needed to count a sound as speech. |
| `listening.speech_start_secs` | `IONA_LISTENING__SPEECH_START_SECS` | `0.2` | Seconds of speech before you count as speaking (and can interrupt). |
| `listening.speech_stop_secs` | `IONA_LISTENING__SPEECH_STOP_SECS` | `0.2` | Seconds of quiet before the VAD reports a pause. Both modes wait at least this long. Pipecat logs a warning when it differs from 0.2. |
| `listening.min_volume` | `IONA_LISTENING__MIN_VOLUME` | `0.6` | Minimum loudness (0 to 1) for speech. Raise it in noisy rooms. |

How it maps to Pipecat: the four `speech_*`/`min_volume` keys are the `VADParams` of `SileroVADAnalyzer`. In `smart` mode the stop strategy is `TurnAnalyzerUserTurnStopStrategy` with `LocalSmartTurnAnalyzerV3(params=SmartTurnParams(stop_secs=max_pause_secs))`; a finished sentence is answered right after the VAD pause and one model run. In `silence` mode it is `SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=end_of_speech_secs - speech_stop_secs)`. `allow_interruptions` sets `enable_interruptions` on both start strategies; `idle_timeout_secs` is the `PipelineWorker` idle timeout.

Response feels slow? Try `turn_detection = "silence"` with `end_of_speech_secs = 0.5`.

## Language model

| TOML key | Env var | Default | Description |
| --- | --- | --- | --- |
| `llm.provider` | `IONA_LLM__PROVIDER` | `"anthropic"` | `anthropic`, `ollama` or `openai`. |
| `llm.model` | `IONA_LLM__MODEL` | `"claude-haiku-5-5"` | Model name. With `ollama`, the Claude default is replaced by `llama3.2`. |
| `llm.base_url` | `IONA_LLM__BASE_URL` | none | API base URL. `ollama` defaults to `http://localhost:11434/v1`; `openai` uses the OpenAI API if unset. |
| `llm.temperature` | `IONA_LLM__TEMPERATURE` | unset | Sampling temperature. Leave unset for Claude (newer models reject it). |
| `llm.max_tokens` | `IONA_LLM__MAX_TOKENS` | `300` | Maximum tokens per answer. Short answers suit voice. |

Providers:

- **anthropic**: requires `ANTHROPIC_API_KEY`. Without it, startup of a session fails with `MissingApiKeyError` and a hint on how to set the key.
- **ollama**: fully local. Run `ollama pull llama3.2` first.
- **openai**: any OpenAI-compatible server (OpenAI, LM Studio, vLLM, llama.cpp server, ...). Uses `OPENAI_API_KEY` if set, otherwise sends a placeholder key for servers that do not need one.

## Text-to-speech

| TOML key | Env var | Default | Description |
| --- | --- | --- | --- |
| `tts.provider` | `IONA_TTS__PROVIDER` | `"piper"` | TTS provider name: `piper` or `kokoro`. |
| `tts.voice` | `IONA_TTS__VOICE` | `"en_GB-southern_english_female-low"` | Voice of the chosen provider. Piper: a [Piper voice](https://huggingface.co/rhasspy/piper-voices) name. Kokoro: a voice ID such as `bm_george`, `bm_lewis` or `bm_fable` (the first letter picks the language, `b` is British English). |
| `tts.speaker` | `IONA_TTS__SPEAKER` | none | Piper only: speaker of a multi-speaker voice, by name or index from the voice's `.onnx.json` (e.g. `obadiah` for `en_GB-semaine-medium`). |
| `tts.speed` | `IONA_TTS__SPEED` | `1.0` | Speaking rate; above 1 is faster. |
| `tts.models_dir` | `IONA_TTS__MODELS_DIR` | `"models/piper"` | Directory for Piper voice files. Missing voices are downloaded on first use. |
| `tts.kokoro_model` | `IONA_TTS__KOKORO_MODEL` | `"models/kokoro/kokoro-v1.0.onnx"` | Kokoro ONNX model file. |
| `tts.kokoro_voices` | `IONA_TTS__KOKORO_VOICES` | `"models/kokoro/voices-v1.0.bin"` | Kokoro voices file. |
| `tts.use_cuda` | `IONA_TTS__USE_CUDA` | `false` | Run Piper on the GPU. |

`./scripts/download_models.sh [voice]` downloads a Piper voice ahead of time; `WITH_KOKORO=1 ./scripts/download_models.sh` also downloads the Kokoro model.

The TTS model is loaded once when the server starts and shared by all sessions.

Piper is the default because it is fast on a laptop CPU: on an 8-core laptop under load, Piper starts speaking one sentence in about 0.2 to 1.6 s (real-time factor 0.3 to 1.3), while Kokoro sounds more natural but needs 6 to 23 s (real-time factor 2 to 7). Kokoro suits a fast desktop CPU or a GPU.


### Voice presets

`tts.presets` lists the voices you can pick in the web UI and Android app (Settings > Voice).
The server lists them at `GET /api/voices`; the client sends the chosen id in the WebRTC offer
as `requestData: {"voice": "<id>"}`, and it applies to that call. All preset models are loaded
at startup. If `tts.voice` matches no preset, it is offered as `default`.

```toml
[[tts.presets]]
id = "vctk-p250"
label = "VCTK p250"
provider = "piper"
voice = "en_GB-vctk-medium"
speaker = "p250"
```

## Speech-to-text

| TOML key | Env var | Default | Description |
| --- | --- | --- | --- |
| `stt.provider` | `IONA_STT__PROVIDER` | `"whisper"` | STT provider name. |
| `stt.model` | `IONA_STT__MODEL` | `"base.en"` | Whisper model, e.g. `tiny.en`, `base.en`, `small.en`, `medium.en`. |
| `stt.device` | `IONA_STT__DEVICE` | `"auto"` | `auto`, `cpu` or `cuda`. |
| `stt.compute_type` | `IONA_STT__COMPUTE_TYPE` | `"int8"` | faster-whisper compute type. `int8` is fastest on CPU; use `float16` on a GPU. |
| `stt.language` | `IONA_STT__LANGUAGE` | `"en"` | Spoken language. |

## Tools

| TOML key | Env var | Default | Description |
| --- | --- | --- | --- |
| `tools.enabled` | `IONA_TOOLS__ENABLED` | `["get_time", "list_devices", "set_device_power", "end_call"]` | Tools offered to the LLM. Use `[]` to disable all. Remove `end_call` if Iona should never hang up by herself. |
| `tools.smart_home_provider` | `IONA_TOOLS__SMART_HOME_PROVIDER` | `"fake"` | `fake` (in-memory demo devices) or `none`. |

## Server

| TOML key | Env var | Default | Description |
| --- | --- | --- | --- |
| `server.host` | `IONA_SERVER__HOST` | `"127.0.0.1"` | Bind address. Keep it local, see [SECURITY.md](../SECURITY.md). |
| `server.port` | `IONA_SERVER__PORT` | `7860` | HTTP port. |
| `server.cors_origins` | `IONA_SERVER__CORS_ORIGINS` | `["https://leonard-roepcke.github.io", "http://localhost:7860", "http://127.0.0.1:7860", "http://localhost:5173", "http://127.0.0.1:5173"]` | Origins allowed to call the API. |
| `server.web_dir` | `IONA_SERVER__WEB_DIR` | `"web/dist"` | Built web UI served at `/` if `index.html` exists. |

## Secrets

Secrets are top-level settings and accept both a plain and a prefixed env var name. Set them in `.env` or the environment, never in `config.toml`.

| Setting | Env var | Default |
| --- | --- | --- |
| `anthropic_api_key` | `ANTHROPIC_API_KEY` or `IONA_ANTHROPIC_API_KEY` | none |
| `openai_api_key` | `OPENAI_API_KEY` or `IONA_OPENAI_API_KEY` | none |

## Example `config.toml`

The repository's `config.toml` lists every option with its default and a short explanation; a test keeps it equal to the defaults in code. A personal config only needs what differs:

```toml
[agent]
user_name = "Sam"
greeting = "Hi {user}, {name} here."
extra_instructions = "Answer in British English."

[listening]
turn_detection = "silence"
end_of_speech_secs = 0.6

[llm]
provider = "ollama"
model = "llama3.2"
```

## Example `.env`

```bash
ANTHROPIC_API_KEY=your-anthropic-api-key-here
IONA_LLM__TEMPERATURE=0.5
```
