import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import "./components.css";
import "./call.css";
import "./sheet.css";
import { callView, micView, serverLabel, statusDetail } from "./controls";
import { demoLevels, DEMO_TRANSCRIPT, parseDemoState } from "./demo";
import { classifyDisconnect, needsHealthProbe, parseCallEnded } from "./ending";
import { type AppError, classifyConnectError, errorMessage } from "./errors";
import { checkHealth, compactProviders } from "./health";
import {
  type EndedBy,
  type IndicatorEvent,
  type IndicatorState,
  indicatorLabel,
  isConversationActive,
  isResting,
  reduceIndicator,
} from "./indicator";
import { type Levels, normalizeLevel, SILENT_LEVELS } from "./levels";
import { type OrbHandle, startOrb } from "./orb";
import { createSession, type Session, type SessionHandlers } from "./session";
import {
  type KeyValueStore,
  readServerUrl,
  readThemePreference,
  saveServerUrl_inplace,
  saveThemePreference_inplace,
  type ThemePreference,
} from "./storage";
import { wireSettings_inplace } from "./settings";
import { resolveTheme, type Theme } from "./theme";
import { EMPTY_TRANSCRIPT, reduceTranscript, type TranscriptEvent } from "./transcript";
import { defaultServerUrl } from "./url";
import {
  findElements,
  type Health,
  renderCall_inplace,
  renderDetail_inplace,
  renderError_inplace,
  renderMic_inplace,
  renderServer_inplace,
  renderState_inplace,
  renderTheme_inplace,
  renderTranscript_inplace,
  renderTranscriptOpen_inplace,
} from "./view";
import {
  effectiveVoiceId,
  fetchVoices,
  readVoiceChoice,
  saveVoiceChoice_inplace,
  type VoiceCatalog,
  voiceLabel,
} from "./voices";
import { acquireWakeLock, vibrate } from "./wake";

const elements = findElements(document);
const store = safeLocalStorage();
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const wideQuery = window.matchMedia("(min-width: 1100px)");
const demoState = parseDemoState(window.location.search);

const DISCONNECT_PROBE_MS = 1500;
const CALL_ENDED_GRACE_MS = 4000;

const app = {
  indicator: "idle" as IndicatorState,
  endedBy: null as EndedBy | null,
  transcript: EMPTY_TRANSCRIPT,
  transcriptOpen: false,
  session: null as Session | null,
  generation: 0,
  theme: "dark" as Theme,
  themePreference: "system" as ThemePreference,
  serverUrl: "",
  health: "unknown" as Health,
  providers: null as string | null,
  voices: null as VoiceCatalog | null,
  levels: SILENT_LEVELS as Levels,
  callStartedAt: null as number | null,
  callEndedAt: null as number | null,
  agentAnnounced: false,
  wakeLock: null as { release: () => Promise<void> } | null,
  orb: null as OrbHandle | null,
};

function safeLocalStorage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function dispatchIndicator(event: IndicatorEvent): void {
  const previous = app.indicator;
  app.indicator = reduceIndicator(app.indicator, event);
  trackCallClock_inplace(previous, app.indicator);
  if (isResting(app.indicator)) {
    app.levels = SILENT_LEVELS;
  }
  renderStatus();
  void syncWakeLock();
}

function trackCallClock_inplace(previous: IndicatorState, next: IndicatorState): void {
  if (!isConversationActive(previous) && isConversationActive(next)) {
    app.callStartedAt = Date.now();
    app.callEndedAt = null;
  }
  if (isConversationActive(previous) && isResting(next)) {
    app.callEndedAt = Date.now();
  }
}

function renderStatus(): void {
  renderState_inplace(elements, app.indicator, indicatorLabel(app.indicator, app.endedBy));
  renderCall_inplace(elements, callView(app.indicator));
  renderMicState();
  renderDetail();
}

function renderDetail(): void {
  const started = app.callStartedAt ?? Date.now();
  const detail = statusDetail(app.indicator, {
    providers: app.providers,
    voice: voiceLabel(app.voices, currentVoiceId()),
    elapsedMs: (app.callEndedAt ?? Date.now()) - started,
    endedBy: app.endedBy,
    serverLabel: serverLabel(app.serverUrl),
  });
  renderDetail_inplace(elements, detail);
}

function currentVoiceId(): string | null {
  return effectiveVoiceId(app.voices, readVoiceChoice(store, app.serverUrl));
}

function loadVoices(url: string): Promise<VoiceCatalog | null> {
  return fetchVoices(url, (target, init) => fetch(target, init));
}

async function refreshVoices(): Promise<void> {
  const url = app.serverUrl;
  const catalog = await loadVoices(url);
  if (url !== app.serverUrl) {
    return;
  }
  app.voices = catalog;
  renderDetail();
}

function changeVoice(url: string, voiceId: string): void {
  saveVoiceChoice_inplace(store, url, voiceId);
  if (url === app.serverUrl) {
    renderDetail();
  }
}

function renderMicState(): void {
  const connected = app.session !== null && isConversationActive(app.indicator);
  const enabled = app.session?.isMicEnabled() ?? false;
  renderMic_inplace(elements, micView(connected, enabled));
}

function dispatchTranscript(event: TranscriptEvent): void {
  app.transcript = reduceTranscript(app.transcript, event);
  renderTranscript_inplace(elements, app.transcript);
}

function showError(error: AppError | null): void {
  renderError_inplace(elements, error === null ? null : errorMessage(error));
}

function setHealth(health: Health, providers: string | null): void {
  app.health = health;
  app.providers = providers ?? app.providers;
  renderServer_inplace(elements, serverLabel(app.serverUrl), health);
  renderDetail();
}

function isCurrent(generation: number): boolean {
  return generation === app.generation;
}

async function syncWakeLock(): Promise<void> {
  const wanted = !isResting(app.indicator) && demoState === null;
  if (wanted && app.wakeLock === null) {
    app.wakeLock = await acquireWakeLock(navigator);
    return;
  }
  if (!wanted && app.wakeLock !== null) {
    const lock = app.wakeLock;
    app.wakeLock = null;
    await lock.release().catch(() => undefined);
  }
}

async function startConnection(): Promise<void> {
  showError(null);
  app.endedBy = null;
  app.agentAnnounced = false;
  const generation = ++app.generation;
  dispatchIndicator("connect-requested");
  const [health, voices] = await Promise.all([
    checkHealth(app.serverUrl, (url, init) => fetch(url, init)),
    loadVoices(app.serverUrl),
  ]);
  if (!isCurrent(generation)) {
    return;
  }
  app.voices = voices ?? app.voices;
  if (!health.ok) {
    setHealth("down", null);
    failCall({ kind: "server-unreachable", url: health.url });
    return;
  }
  setHealth("ok", compactProviders(health.health));
  await openSession(generation);
}

async function openSession(generation: number): Promise<void> {
  const session = createSession(app.serverUrl, currentVoiceId(), buildHandlers(generation));
  app.session = session;
  try {
    await session.connect();
    renderMicState();
  } catch (error) {
    if (isCurrent(generation)) {
      failCall(classifyConnectError(error));
    }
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
    onDisconnected: guard(() => void handleServerDisconnect(generation)),
    onError: guard(showError),
    onUserLevel: guard((level: number) => setLevel("user", level)),
    onBotLevel: guard((level: number) => setLevel("bot", level)),
    onServerMessage: guard((message: unknown) => handleServerMessage(generation, message)),
  };
}

function setLevel(source: keyof Levels, raw: number): void {
  const muted = source === "user" && app.session?.isMicEnabled() === false;
  app.levels = { ...app.levels, [source]: muted ? 0 : normalizeLevel(raw) };
}

function playBotTrack(track: MediaStreamTrack): void {
  elements.botAudio.srcObject = new MediaStream([track]);
  elements.botAudio.play().catch(() => undefined);
}

function handleServerMessage(generation: number, message: unknown): void {
  if (parseCallEnded(message) === null) {
    return;
  }
  app.agentAnnounced = true;
  window.setTimeout(() => {
    if (isCurrent(generation) && isConversationActive(app.indicator)) {
      endCall("agent");
    }
  }, CALL_ENDED_GRACE_MS);
}

async function handleServerDisconnect(generation: number): Promise<void> {
  const probe = needsHealthProbe(app.indicator, app.agentAnnounced);
  const health = probe
    ? await checkHealth(app.serverUrl, (url, init) => fetch(url, init), DISCONNECT_PROBE_MS)
    : null;
  if (!isCurrent(generation)) {
    return;
  }
  const outcome = classifyDisconnect({
    state: app.indicator,
    agentAnnounced: app.agentAnnounced,
    serverHealthy: health?.ok === true,
  });
  if (outcome === "ended-by-agent") {
    endCall("agent");
    return;
  }
  if (outcome === "connection-lost") {
    failCall({ kind: "connection-lost" });
  }
}

function endCall(endedBy: EndedBy): void {
  app.endedBy = endedBy;
  showError(null);
  dispatchIndicator("call-ended");
  void teardownSession();
}

function failCall(error: AppError): void {
  showError(error);
  dispatchIndicator("failed");
  void teardownSession();
}

function cancelCall(): void {
  dispatchIndicator("disconnected");
  void teardownSession();
}

async function teardownSession(): Promise<void> {
  app.generation += 1;
  const session = app.session;
  app.session = null;
  app.levels = SILENT_LEVELS;
  elements.botAudio.srcObject = null;
  dispatchTranscript({ type: "bot-turn-ended" });
  renderMicState();
  await session?.disconnect().catch(() => undefined);
}

function handleCallButton(): void {
  vibrate(navigator, 12);
  const action = callView(app.indicator).action;
  if (action === "start") {
    void startConnection();
    return;
  }
  if (action === "cancel") {
    cancelCall();
    return;
  }
  endCall("user");
}

function toggleMic(): void {
  const session = app.session;
  if (session === null || !isConversationActive(app.indicator)) {
    return;
  }
  session.setMicEnabled(!session.isMicEnabled());
  if (!session.isMicEnabled()) {
    app.levels = { ...app.levels, user: 0 };
  }
  renderMicState();
}

function setTranscriptOpen(open: boolean): void {
  app.transcriptOpen = open;
  renderTranscriptOpen_inplace(elements, open);
}

function applyTheme(): void {
  app.theme = resolveTheme(app.themePreference, darkQuery.matches);
  renderTheme_inplace(document.documentElement, app.theme);
}

function changeTheme(preference: ThemePreference): void {
  app.themePreference = preference;
  saveThemePreference_inplace(store, preference);
  applyTheme();
}

function saveServer(url: string): void {
  const changed = url !== app.serverUrl;
  app.serverUrl = url;
  saveServerUrl_inplace(store, url);
  if (!changed) {
    return;
  }
  app.providers = null;
  app.voices = null;
  setHealth("unknown", null);
  void refreshHealth();
  void refreshVoices();
}

async function refreshHealth(): Promise<void> {
  const url = app.serverUrl;
  const result = await checkHealth(url, (target, init) => fetch(target, init));
  if (url !== app.serverUrl || demoState !== null) {
    return;
  }
  setHealth(result.ok ? "ok" : "down", result.ok ? compactProviders(result.health) : null);
}

function handleShortcut(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }
  if (elements.settings.open || isTypingTarget(event.target)) {
    return;
  }
  const key = event.key.toLowerCase();
  if (key === "m") {
    toggleMic();
    return;
  }
  if (key === "t") {
    setTranscriptOpen(!app.transcriptOpen);
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function orbInput() {
  const levels = demoState === null ? app.levels : demoLevels(app.indicator, performance.now());
  return { state: app.indicator, levels, theme: app.theme, reducedMotion: motionQuery.matches };
}

function launchOrb(): void {
  app.orb?.stop_inplace();
  app.orb = startOrb(elements.orb, orbInput);
  elements.visual.classList.toggle("no-webgl", app.orb === null);
}

function watchOrbContext(): void {
  elements.orb.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    app.orb?.stop_inplace();
    app.orb = null;
    elements.visual.classList.add("no-webgl");
  });
  elements.orb.addEventListener("webglcontextrestored", launchOrb);
}

function enterDemo(state: IndicatorState): void {
  app.indicator = state;
  app.endedBy = state === "ended" ? "agent" : null;
  app.providers = "whisper · claude-haiku-5-5 · piper";
  app.callStartedAt = Date.now() - 83_000;
  app.callEndedAt = state === "ended" ? Date.now() : null;
  DEMO_TRANSCRIPT.forEach((event) => dispatchTranscript(event));
  setHealth(state === "error" ? "down" : "ok", app.providers);
  if (state === "error") {
    showError({ kind: "server-unreachable", url: `${app.serverUrl}/api/health` });
  }
  renderStatus();
  renderMic_inplace(elements, micView(isConversationActive(state), true));
}

function wireEvents(): void {
  const openSettings = wireSettings_inplace(elements, {
    currentUrl: () => app.serverUrl,
    currentTheme: () => app.themePreference,
    onThemeChange: changeTheme,
    onSave: saveServer,
    loadVoices,
    chosenVoice: (url, catalog) => effectiveVoiceId(catalog, readVoiceChoice(store, url)),
    onVoiceChange: changeVoice,
    isCallActive: () => !isResting(app.indicator),
  });
  elements.settingsOpen.addEventListener("click", openSettings);
  elements.serverChip.addEventListener("click", openSettings);
  elements.errorSettings.addEventListener("click", openSettings);
  elements.callButton.addEventListener("click", handleCallButton);
  elements.micToggle.addEventListener("click", toggleMic);
  elements.transcriptToggle.addEventListener("click", () => setTranscriptOpen(!app.transcriptOpen));
  elements.transcriptClose.addEventListener("click", () => setTranscriptOpen(false));
  elements.clearTranscript.addEventListener("click", () => dispatchTranscript({ type: "clear" }));
  darkQuery.addEventListener("change", applyTheme);
  document.addEventListener("keydown", handleShortcut);
  document.addEventListener("visibilitychange", () => void syncWakeLock());
  window.setInterval(renderDetail, 1000);
  window.addEventListener("beforeunload", () => void app.session?.disconnect());
}

function init(): void {
  app.serverUrl = readServerUrl(store, defaultServerUrl(window.location.origin));
  app.themePreference = readThemePreference(store);
  applyTheme();
  renderServer_inplace(elements, serverLabel(app.serverUrl), app.health);
  setTranscriptOpen(wideQuery.matches);
  wireEvents();
  watchOrbContext();
  renderStatus();
  renderTranscript_inplace(elements, app.transcript);
  void refreshVoices();
  if (demoState !== null) {
    enterDemo(demoState);
  } else {
    void refreshHealth();
  }
  launchOrb();
}

init();
