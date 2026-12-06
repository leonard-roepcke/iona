# Architecture

Iona consists of two parts:

- **Browser UI** (`web/`): a Vite + TypeScript app using `@pipecat-ai/client-js` and `@pipecat-ai/small-webrtc-transport`. It captures the microphone, plays the bot's audio and shows live transcripts. It is deployed to GitHub Pages and can also be served by the local server.
- **Local server** (`src/iona/`): a FastAPI app that handles WebRTC signalling and runs one Pipecat pipeline per connected client.

## Components

| Component | Implementation | Runs |
| --- | --- | --- |
| Transport | Pipecat `SmallWebRTCTransport` | local |
| Voice activity detection | `SileroVADAnalyzer` | local |
| Speech-to-text | `WhisperSTTService` (faster-whisper, `base.en`, int8) | local |
| Language model | `AnthropicLLMService`, `OLLamaLLMService` or `OpenAILLMService` | cloud or local |
| Tools | `get_time`, `list_devices`, `set_device_power`, `end_call` | local |
| Text-to-speech | `PiperTTSService` (`en_GB-southern_english_female-low`), optionally `KokoroTTSService` | local |
| Orchestration | `PipelineWorker` + `WorkerRunner` | local |

## Frame flow

Each connection gets its own pipeline:

```mermaid
flowchart LR
    In["transport.input()"] --> STT["STT"]
    STT --> UserAgg["user aggregator<br/>(Silero VAD)"]
    UserAgg --> LLM["LLM"]
    LLM --> TTS["TTS"]
    TTS --> Out["transport.output()"]
    Out --> AsstAgg["assistant aggregator"]
    LLM <-.->|function calls| Tools["tools"]
```

1. `transport.input()` emits audio frames from the browser.
2. The STT service transcribes speech into transcription frames.
3. The user aggregator (with Silero VAD and the turn detection chosen in `[listening]`) detects when the user starts and stops speaking, collects the transcription and adds a user message to the shared `LLMContext`, then triggers the LLM.
4. The LLM streams text tokens. If it requests a function call, the registered tool handler runs and the result is fed back into the context.
5. The TTS service turns text into audio frames. Text without anything to say (only punctuation, emoji or markdown markers) is dropped before synthesis, so it never opens a TTS context that ends without audio.
6. `transport.output()` sends the audio to the browser.
7. The assistant aggregator stores what the bot actually said in the context.

`PipelineWorker` enables RTVI automatically, so the browser receives user and bot transcripts as RTVI events over the WebRTC data channel.

On connect, if `agent.greet_on_connect` is true, the bot queues a `TTSSpeakFrame` with the fixed `agent.greeting` (`build_greeting`, default "Iona is online."), so Iona speaks first instantly without an LLM call. If you talk over it, the greeting is simply dropped. On a client disconnect, the worker is cancelled.

## Ending the call from the server

When the conversation is over, the LLM calls the `end_call` tool with a short `farewell`. The handler returns a `ToolResult` and `make_pipecat_handler` turns it into frames pushed downstream from the LLM, in this order:

1. `TTSSpeakFrame(farewell)`: the goodbye is synthesised and queued for playback.
2. The function result goes into the context with `run_llm=False`, so the LLM does not answer again.
3. `RTVIServerMessageFrame` with `{"type": "call-ended", "reason": "agent"}`: the RTVI observer sends it to the client right away as an RTVI `server-message`.
4. `EndWorkerFrame(reason="agent")`: it travels behind the farewell; when it reaches the end of the pipeline the worker queues an `EndFrame`. The output transport plays all queued audio before it stops on that `EndFrame`, then closes the WebRTC connection.

So the client first receives the `call-ended` server message, then hears the complete farewell, then sees a normal server-side disconnect.

Client message (RTVI envelope):

```json
{"label": "rtvi-ai", "type": "server-message", "data": {"type": "call-ended", "reason": "agent"}}
```

With `@pipecat-ai/client-js`, handle it in `onServerMessage` (or the `serverMessage` event).

## Module map

```
src/iona/
├── __init__.py          __version__
├── __main__.py          main(argv): CLI (--host, --port, --config), runs uvicorn
├── config.py            Settings, nested settings models, load_settings()
├── prompts.py           DEFAULT_SYSTEM_PROMPT, build_system_prompt(settings),
│                        build_greeting(settings)
├── server.py            create_app(settings, bot_runner): FastAPI app, CORS, PNA, routes
├── bot.py               run_bot(connection, settings): builds and runs one session
├── pipeline.py          build_processors(), build_context(), build_worker()
├── providers/
│   ├── __init__.py      STT_REGISTRY, LLM_REGISTRY, TTS_REGISTRY, create_stt/llm/tts
│   ├── registry.py      ProviderRegistry, UnknownProviderError
│   ├── tts.py           shared Piper/Kokoro models, preload_tts(), speakable_text()
│   └── whisper.py       shared Whisper model, preload_whisper()
└── tools/
    ├── __init__.py      SMART_HOME_PROVIDERS, build_tools()
    ├── base.py          Tool, ToolResult, to_function_schema, to_tools_schema,
    │                    execute_tool, make_pipecat_handler, register_tools_inplace
    ├── builtin.py       make_time_tool()
    ├── session.py       make_end_call_tool(): agent capabilities that act on the session
    └── smart_home.py    Device, SmartHomeProvider, FakeSmartHomeProvider,
                         DeviceNotFoundError, make_smart_home_tools()
```

Design notes:

- Importing `iona.providers` never loads a model. Heavy Pipecat service imports happen inside the factory functions, so tests and the health endpoint stay fast.
- `server.create_app` takes an injectable `bot_runner`, so the HTTP layer can be tested without audio or models.
- Whisper and the TTS model are loaded once at server startup (`server.lifespan`) and shared by all sessions, so connecting is fast.
- Local TTS services wait up to 30 s for a sentence's first audio (`LOCAL_TTS_STOP_FRAME_TIMEOUT_SECS`). Pipecat's default of 3 s is shorter than local synthesis of a long sentence on a busy CPU, which closed the context early and reported "TTS context ... completed with no audio" (and three in a row made the TTS unusable and ended the call).
- `execute_tool` never raises: unknown tools and handler exceptions become `{"error": ...}` results the LLM can explain to the user.

## HTTP endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | `{"status": "ok", "name", "version", "providers": {"stt", "llm", "tts"}}` |
| `POST` | `/api/offer` | Receives an SDP offer, starts a bot session, returns the SDP answer |
| `PATCH` | `/api/offer` | Receives trickled ICE candidates, returns `{"status": "success"}` |
| `GET` | `/` | Built web UI from `server.web_dir`, or a help page if it is not built |

## Signalling

```mermaid
sequenceDiagram
    participant Browser as Browser UI
    participant Server as FastAPI server
    participant Handler as SmallWebRTCRequestHandler
    participant Bot as run_bot

    Browser->>Server: GET /api/health
    Server-->>Browser: {"status": "ok", ...}
    Browser->>Server: POST /api/offer {sdp, type: "offer"}
    Server->>Handler: handle_web_request(request, callback)
    Handler->>Handler: create SmallWebRTCConnection
    Handler->>Server: callback(connection)
    Server->>Bot: start background task run_bot(connection, settings)
    Handler-->>Server: answer
    Server-->>Browser: {sdp, type: "answer", pc_id}
    Browser->>Server: PATCH /api/offer {pc_id, candidates}
    Server->>Handler: handle_patch_request(patch)
    Server-->>Browser: {"status": "success"}
    Browser-->>Bot: WebRTC media (audio) + data channel (RTVI)
```

When the page is served from GitHub Pages (https) and the server is on `localhost`, Chrome sends a CORS preflight with `Access-Control-Request-Private-Network: true`. The server answers with `Access-Control-Allow-Private-Network: true` for allowed origins only.

The `SmallWebRTCRequestHandler` lives on `app.state.webrtc_handler` and is closed when the app shuts down.

## Interruption handling

Iona supports barge-in: you can talk over the bot.

1. Silero VAD in the user aggregator detects that the user started speaking while the bot is talking.
2. Pipecat pushes an interruption through the pipeline. The LLM stops generating, the TTS drops queued text and `transport.output()` stops sending buffered audio.
3. The assistant aggregator records only the part of the answer that was actually spoken, so the context stays truthful.
4. When the user stops speaking, the new transcription is aggregated and the LLM runs again.
