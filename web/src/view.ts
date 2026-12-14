import type { CallView, MicView } from "./controls";
import type { IndicatorState } from "./indicator";
import type { ThemePreference } from "./storage";
import { THEME_COLORS, type Theme } from "./theme";
import type { Transcript, TranscriptEntry } from "./transcript";
import type { VoiceCatalog } from "./voices";

export type Health = "unknown" | "ok" | "down";

export type Elements = {
  app: HTMLElement;
  visual: HTMLElement;
  orb: HTMLCanvasElement;
  statusLabel: HTMLElement;
  statusDetail: HTMLElement;
  error: HTMLElement;
  errorText: HTMLElement;
  errorSettings: HTMLButtonElement;
  micToggle: HTMLButtonElement;
  callButton: HTMLButtonElement;
  callLabel: HTMLElement;
  transcriptToggle: HTMLButtonElement;
  transcriptCount: HTMLElement;
  transcriptPanel: HTMLElement;
  transcriptClose: HTMLButtonElement;
  transcript: HTMLOListElement;
  transcriptEmpty: HTMLElement;
  clearTranscript: HTMLButtonElement;
  serverChip: HTMLButtonElement;
  serverDot: HTMLElement;
  serverLabel: HTMLElement;
  settingsOpen: HTMLButtonElement;
  settings: HTMLDialogElement;
  settingsForm: HTMLFormElement;
  urlInput: HTMLInputElement;
  serverTest: HTMLButtonElement;
  serverTestResult: HTMLElement;
  settingsError: HTMLElement;
  voiceField: HTMLElement;
  voiceSelect: HTMLSelectElement;
  voiceHint: HTMLElement;
  botAudio: HTMLAudioElement;
};

export function findElements(root: Document): Elements {
  const find = <T extends HTMLElement>(id: string, type: { new (): T; prototype: T }) =>
    requireElement(root, id, type);
  return {
    app: find("app", HTMLElement),
    visual: find("visual", HTMLElement),
    orb: find("orb", HTMLCanvasElement),
    statusLabel: find("status-label", HTMLElement),
    statusDetail: find("status-detail", HTMLElement),
    error: find("error", HTMLElement),
    errorText: find("error-text", HTMLElement),
    errorSettings: find("error-settings", HTMLButtonElement),
    micToggle: find("mic-toggle", HTMLButtonElement),
    callButton: find("call-button", HTMLButtonElement),
    callLabel: find("call-label", HTMLElement),
    transcriptToggle: find("transcript-toggle", HTMLButtonElement),
    transcriptCount: find("transcript-count", HTMLElement),
    transcriptPanel: find("transcript-panel", HTMLElement),
    transcriptClose: find("transcript-close", HTMLButtonElement),
    transcript: find("transcript", HTMLOListElement),
    transcriptEmpty: find("transcript-empty", HTMLElement),
    clearTranscript: find("clear-transcript", HTMLButtonElement),
    serverChip: find("server-chip", HTMLButtonElement),
    serverDot: find("server-dot", HTMLElement),
    serverLabel: find("server-label", HTMLElement),
    settingsOpen: find("settings-open", HTMLButtonElement),
    settings: find("settings", HTMLDialogElement),
    settingsForm: find("settings-form", HTMLFormElement),
    urlInput: find("server-url", HTMLInputElement),
    serverTest: find("server-test", HTMLButtonElement),
    serverTestResult: find("server-test-result", HTMLElement),
    settingsError: find("settings-error", HTMLElement),
    voiceField: find("voice-field", HTMLElement),
    voiceSelect: find("voice-select", HTMLSelectElement),
    voiceHint: find("voice-hint", HTMLElement),
    botAudio: find("bot-audio", HTMLAudioElement),
  };
}

export function renderState_inplace(elements: Elements, state: IndicatorState, label: string): void {
  elements.visual.dataset.state = state;
  elements.app.dataset.state = state;
  setText_inplace(elements.statusLabel, label);
}

export function renderDetail_inplace(elements: Elements, detail: string): void {
  setText_inplace(elements.statusDetail, detail);
}

export function renderCall_inplace(elements: Elements, view: CallView): void {
  elements.callButton.dataset.action = view.action;
  elements.callButton.classList.toggle("mn-btn--danger", view.action === "end");
  elements.callButton.classList.toggle("mn-btn--secondary", view.action === "cancel");
  setText_inplace(elements.callLabel, view.label);
}

export function renderMic_inplace(elements: Elements, view: MicView): void {
  elements.micToggle.dataset.mic = view.status;
  elements.micToggle.disabled = view.disabled;
  elements.micToggle.setAttribute("aria-label", view.label);
  elements.micToggle.setAttribute("aria-pressed", String(view.pressed));
  elements.micToggle.classList.toggle("mn-btn--danger", view.pressed);
}

export function renderError_inplace(elements: Elements, message: string | null): void {
  elements.error.hidden = message === null;
  setText_inplace(elements.errorText, message ?? "");
}

export function renderServer_inplace(elements: Elements, label: string, health: Health): void {
  setText_inplace(elements.serverLabel, label);
  elements.serverDot.dataset.health = health;
  elements.serverChip.setAttribute("aria-label", `Server ${label}, ${healthWord(health)}. Open settings`);
}

export function renderTheme_inplace(root: HTMLElement, theme: Theme): void {
  root.dataset.theme = theme;
  const meta = root.ownerDocument.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  meta?.setAttribute("content", THEME_COLORS[theme]);
}

export function renderThemeChoice_inplace(elements: Elements, preference: ThemePreference): void {
  const inputs = elements.settingsForm.querySelectorAll<HTMLInputElement>('input[name="theme"]');
  inputs.forEach((input) => {
    input.checked = input.value === preference;
  });
}

export function renderTranscriptOpen_inplace(elements: Elements, open: boolean): void {
  elements.app.dataset.transcript = open ? "open" : "closed";
  elements.transcriptPanel.hidden = !open;
  elements.transcriptToggle.setAttribute("aria-expanded", String(open));
  elements.transcriptToggle.setAttribute("aria-label", open ? "Hide transcript" : "Show transcript");
}

export function renderSettingsMessage_inplace(
  target: HTMLElement,
  message: string | null,
  tone: "ok" | "bad" | "pending" = "bad",
): void {
  target.hidden = message === null;
  target.dataset.tone = tone;
  setText_inplace(target, message ?? "");
}

export function renderVoices_inplace(
  elements: Elements,
  catalog: VoiceCatalog | null,
  selectedId: string | null,
): void {
  elements.voiceField.hidden = catalog === null;
  if (catalog === null) {
    elements.voiceSelect.replaceChildren();
    return;
  }
  const options = catalog.voices.map((voice) => {
    const option = elements.voiceSelect.ownerDocument.createElement("option");
    option.value = voice.id;
    option.textContent = voice.label;
    return option;
  });
  elements.voiceSelect.replaceChildren(...options);
  elements.voiceSelect.value = selectedId ?? catalog.defaultId;
}

export function renderVoiceHint_inplace(elements: Elements, visible: boolean): void {
  elements.voiceHint.hidden = !visible;
}

export function renderTranscript_inplace(elements: Elements, transcript: Transcript): void {
  const list = elements.transcript;
  const keep = new Set(transcript.entries.map((entry) => String(entry.id)));
  removeStaleItems_inplace(list, keep);
  transcript.entries.forEach((entry) => upsertEntry_inplace(list, entry));
  const count = transcript.entries.length;
  elements.transcriptEmpty.hidden = count > 0;
  elements.transcriptCount.hidden = count === 0;
  setText_inplace(elements.transcriptCount, count > 99 ? "99+" : String(count));
  list.scrollTop = list.scrollHeight;
}

function healthWord(health: Health): string {
  if (health === "ok") {
    return "online";
  }
  return health === "down" ? "not reachable" : "not checked yet";
}

function setText_inplace(element: HTMLElement, text: string): void {
  if (element.textContent !== text) {
    element.textContent = text;
  }
}

function removeStaleItems_inplace(list: HTMLOListElement, keep: Set<string>): void {
  Array.from(list.children)
    .filter((child) => child instanceof HTMLElement && !keep.has(child.dataset.id ?? ""))
    .forEach((child) => child.remove());
}

function upsertEntry_inplace(list: HTMLOListElement, entry: TranscriptEntry): void {
  const existing = list.querySelector<HTMLLIElement>(`li[data-id="${entry.id}"]`);
  const item = existing ?? createEntryItem(list.ownerDocument, entry);
  fillEntryItem_inplace(item, entry);
  if (existing === null) {
    list.append(item);
  }
}

function createEntryItem(document: Document, entry: TranscriptEntry): HTMLLIElement {
  const item = document.createElement("li");
  item.className = `app-message app-message--${entry.speaker}`;
  item.dataset.id = String(entry.id);
  const speaker = document.createElement("span");
  speaker.className = "app-message__speaker";
  speaker.textContent = entry.speaker === "user" ? "You" : "Iona";
  const bubble = document.createElement("p");
  bubble.className = "app-message__bubble";
  const text = document.createElement("span");
  text.className = "app-message__text";
  const interim = document.createElement("span");
  interim.className = "app-message__interim";
  bubble.append(text, interim);
  item.append(speaker, bubble);
  return item;
}

function fillEntryItem_inplace(item: HTMLLIElement, entry: TranscriptEntry): void {
  const text = item.querySelector<HTMLElement>(".app-message__text");
  const interim = item.querySelector<HTMLElement>(".app-message__interim");
  item.dataset.open = String(entry.open);
  if (text !== null) {
    setText_inplace(text, entry.text);
  }
  const interimText = entry.interim === "" || entry.text === "" ? entry.interim : ` ${entry.interim}`;
  if (interim !== null) {
    setText_inplace(interim, interimText);
  }
}

function requireElement<T extends HTMLElement>(
  root: Document,
  id: string,
  type: { new (): T; prototype: T },
): T {
  const element = root.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`Missing element #${id}`);
  }
  return element;
}
