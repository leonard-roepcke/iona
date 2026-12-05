import type { ConnectView, MicView } from "./controls";
import { type IndicatorState, indicatorLabel } from "./indicator";
import type { Theme } from "./theme";
import { themeToggleLabel } from "./theme";
import type { Transcript, TranscriptEntry } from "./transcript";

export type Elements = {
  form: HTMLFormElement;
  urlInput: HTMLInputElement;
  connectButton: HTMLButtonElement;
  indicator: HTMLElement;
  indicatorLabel: HTMLElement;
  providers: HTMLElement;
  micStatus: HTMLElement;
  micToggle: HTMLButtonElement;
  error: HTMLElement;
  transcript: HTMLOListElement;
  transcriptEmpty: HTMLElement;
  clearTranscript: HTMLButtonElement;
  themeToggle: HTMLButtonElement;
  botAudio: HTMLAudioElement;
};

export function findElements(root: Document): Elements {
  return {
    form: requireElement(root, "connect-form", HTMLFormElement),
    urlInput: requireElement(root, "server-url", HTMLInputElement),
    connectButton: requireElement(root, "connect-button", HTMLButtonElement),
    indicator: requireElement(root, "indicator", HTMLElement),
    indicatorLabel: requireElement(root, "indicator-label", HTMLElement),
    providers: requireElement(root, "providers", HTMLElement),
    micStatus: requireElement(root, "mic-status", HTMLElement),
    micToggle: requireElement(root, "mic-toggle", HTMLButtonElement),
    error: requireElement(root, "error", HTMLElement),
    transcript: requireElement(root, "transcript", HTMLOListElement),
    transcriptEmpty: requireElement(root, "transcript-empty", HTMLElement),
    clearTranscript: requireElement(root, "clear-transcript", HTMLButtonElement),
    themeToggle: requireElement(root, "theme-toggle", HTMLButtonElement),
    botAudio: requireElement(root, "bot-audio", HTMLAudioElement),
  };
}

export function renderIndicator_inplace(elements: Elements, state: IndicatorState): void {
  elements.indicator.dataset.state = state;
  elements.indicatorLabel.textContent = indicatorLabel(state);
}

export function renderConnect_inplace(elements: Elements, view: ConnectView): void {
  elements.connectButton.textContent = view.label;
  elements.connectButton.disabled = view.disabled;
  elements.urlInput.disabled = view.inputDisabled;
}

export function renderMic_inplace(elements: Elements, view: MicView): void {
  elements.micStatus.dataset.mic = view.status;
  elements.micStatus.textContent = view.label;
  elements.micToggle.textContent = view.buttonLabel;
  elements.micToggle.disabled = view.disabled;
  elements.micToggle.setAttribute("aria-pressed", String(view.pressed));
}

export function renderError_inplace(elements: Elements, message: string | null): void {
  elements.error.hidden = message === null;
  elements.error.textContent = message ?? "";
}

export function renderProviders_inplace(elements: Elements, text: string | null): void {
  elements.providers.hidden = text === null;
  elements.providers.textContent = text ?? "";
}

export function renderTheme_inplace(elements: Elements, root: HTMLElement, theme: Theme): void {
  root.dataset.theme = theme;
  elements.themeToggle.setAttribute("aria-label", themeToggleLabel(theme));
  elements.themeToggle.title = themeToggleLabel(theme);
}

export function renderTranscript_inplace(elements: Elements, transcript: Transcript): void {
  const list = elements.transcript;
  const keep = new Set(transcript.entries.map((entry) => String(entry.id)));
  removeStaleItems_inplace(list, keep);
  transcript.entries.forEach((entry) => upsertEntry_inplace(list, entry));
  elements.transcriptEmpty.hidden = transcript.entries.length > 0;
  list.scrollTop = list.scrollHeight;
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
  item.className = `message ${entry.speaker}`;
  item.dataset.id = String(entry.id);
  const speaker = document.createElement("span");
  speaker.className = "speaker";
  speaker.textContent = entry.speaker === "user" ? "You" : "Iona";
  const text = document.createElement("span");
  text.className = "text";
  const interim = document.createElement("span");
  interim.className = "interim";
  item.append(speaker, text, interim);
  return item;
}

function fillEntryItem_inplace(item: HTMLLIElement, entry: TranscriptEntry): void {
  const text = item.querySelector(".text");
  const interim = item.querySelector(".interim");
  if (text !== null && text.textContent !== entry.text) {
    text.textContent = entry.text;
  }
  const interimText = entry.interim === "" || entry.text === "" ? entry.interim : ` ${entry.interim}`;
  if (interim !== null && interim.textContent !== interimText) {
    interim.textContent = interimText;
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
