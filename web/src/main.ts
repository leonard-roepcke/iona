import "./style.css";
import { connectView, micView } from "./controls";
import { type AppError, classifyConnectError, errorMessage } from "./errors";
import { checkHealth, formatProviders } from "./health";
import {
  type IndicatorEvent,
  type IndicatorState,
  isConversationActive,
  reduceIndicator,
} from "./indicator";
import { createSession, type Session, type SessionHandlers } from "./session";
import {
  type KeyValueStore,
  readServerUrl,
  readThemePreference,
  saveServerUrl_inplace,
  saveThemePreference_inplace,
} from "./storage";
import { resolveTheme, type Theme, toggledTheme } from "./theme";
import { EMPTY_TRANSCRIPT, reduceTranscript, type TranscriptEvent } from "./transcript";
import { defaultServerUrl, normalizeServerUrl } from "./url";
import {
  findElements,
  renderConnect_inplace,
  renderError_inplace,
  renderIndicator_inplace,
  renderMic_inplace,
  renderProviders_inplace,
  renderTheme_inplace,
  renderTranscript_inplace,
} from "./view";

const elements = findElements(document);
const store = safeLocalStorage();
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

const app = {
  indicator: "idle" as IndicatorState,
  transcript: EMPTY_TRANSCRIPT,
  session: null as Session | null,
  generation: 0,
  theme: "light" as Theme,
};

function safeLocalStorage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function dispatchIndicator(event: IndicatorEvent): void {
  app.indicator = reduceIndicator(app.indicator, event);
  renderIndicator_inplace(elements, app.indicator);
  renderConnect_inplace(elements, connectView(app.indicator));
  renderMicState();
}

function dispatchTranscript(event: TranscriptEvent): void {
  app.transcript = reduceTranscript(app.transcript, event);
  renderTranscript_inplace(elements, app.transcript);
}

function renderMicState(): void {
  const connected = app.session !== null && isConversationActive(app.indicator);
  const enabled = app.session?.isMicEnabled() ?? false;
  renderMic_inplace(elements, micView(connected, enabled));
}

function showError(error: AppError | null): void {
  renderError_inplace(elements, error === null ? null : errorMessage(error));
}

function isCurrent(generation: number): boolean {
  return generation === app.generation;
}

async function startConnection(): Promise<void> {
  const parsed = normalizeServerUrl(elements.urlInput.value);
  if (!parsed.ok) {
    showError({ kind: "invalid-url", reason: parsed.reason });
    return;
  }
  elements.urlInput.value = parsed.url;
  saveServerUrl_inplace(store, parsed.url);
  showError(null);
  const generation = ++app.generation;
  dispatchIndicator("connect-requested");
  const health = await checkHealth(parsed.url, (url, init) => fetch(url, init));
  if (!isCurrent(generation)) {
    return;
  }
  if (!health.ok) {
    showError({ kind: "server-unreachable", url: health.url });
    dispatchIndicator("disconnected");
    return;
  }
  renderProviders_inplace(elements, formatProviders(health.health));
  await openSession(parsed.url, generation);
}

async function openSession(serverUrl: string, generation: number): Promise<void> {
  const session = createSession(serverUrl, buildHandlers(generation));
  app.session = session;
  try {
    await session.connect();
    renderMicState();
  } catch (error) {
    if (!isCurrent(generation)) {
      return;
    }
    showError(classifyConnectError(error));
    await stopConnection();
  }
}

function buildHandlers(generation: number): SessionHandlers {
  const guard =
    <Args extends unknown[]>(handler: (...args: Args) => void) =>
    (...args: Args) => {
      if (isCurrent(generation)) {
        handler(...args);
      }
    };
  return {
    onIndicator: guard(dispatchIndicator),
    onUserInput: guard((text: string, final: boolean) =>
      dispatchTranscript({ type: "user-input", text, final }),
    ),
    onBotText: guard((text: string) => dispatchTranscript({ type: "bot-output", text })),
    onBotTurnEnded: guard(() => dispatchTranscript({ type: "bot-turn-ended" })),
    onBotTrack: guard(playBotTrack),
    onDisconnected: guard(handleUnexpectedDisconnect),
    onError: guard(showError),
  };
}

function playBotTrack(track: MediaStreamTrack): void {
  elements.botAudio.srcObject = new MediaStream([track]);
  elements.botAudio.play().catch(() => undefined);
}

function handleUnexpectedDisconnect(): void {
  if (app.indicator === "connecting") {
    return;
  }
  const wasActive = isConversationActive(app.indicator);
  void stopConnection();
  if (wasActive) {
    showError({ kind: "connection-lost" });
  }
}

async function stopConnection(): Promise<void> {
  app.generation += 1;
  const session = app.session;
  app.session = null;
  elements.botAudio.srcObject = null;
  renderProviders_inplace(elements, null);
  dispatchIndicator("disconnected");
  dispatchTranscript({ type: "bot-turn-ended" });
  await session?.disconnect().catch(() => undefined);
}

function handleSubmit(event: SubmitEvent): void {
  event.preventDefault();
  if (app.indicator === "idle") {
    void startConnection();
    return;
  }
  void stopConnection();
}

function toggleMic(): void {
  const session = app.session;
  if (session === null) {
    return;
  }
  session.setMicEnabled(!session.isMicEnabled());
  renderMicState();
}

function applyTheme(theme: Theme): void {
  app.theme = theme;
  renderTheme_inplace(elements, document.documentElement, theme);
}

function toggleTheme(): void {
  const next = toggledTheme(app.theme);
  saveThemePreference_inplace(store, next);
  applyTheme(next);
}

function followSystemTheme(): void {
  if (readThemePreference(store) === "system") {
    applyTheme(resolveTheme("system", darkQuery.matches));
  }
}

function init(): void {
  elements.urlInput.value = readServerUrl(store, defaultServerUrl(window.location.origin));
  applyTheme(resolveTheme(readThemePreference(store), darkQuery.matches));
  darkQuery.addEventListener("change", followSystemTheme);
  elements.form.addEventListener("submit", handleSubmit);
  elements.micToggle.addEventListener("click", toggleMic);
  elements.themeToggle.addEventListener("click", toggleTheme);
  elements.clearTranscript.addEventListener("click", () => dispatchTranscript({ type: "clear" }));
  window.addEventListener("beforeunload", () => void app.session?.disconnect());
  dispatchIndicator("disconnected");
  renderTranscript_inplace(elements, app.transcript);
}

init();
