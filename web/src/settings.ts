import { checkHealth, formatProviders } from "./health";
import type { ThemePreference } from "./storage";
import { parseThemePreference } from "./theme";
import { normalizeServerUrl } from "./url";
import {
  type Elements,
  renderSettingsMessage_inplace,
  renderThemeChoice_inplace,
  renderVoiceHint_inplace,
  renderVoices_inplace,
} from "./view";
import type { VoiceCatalog } from "./voices";

export type SettingsHooks = {
  currentUrl: () => string;
  currentTheme: () => ThemePreference;
  onThemeChange: (preference: ThemePreference) => void;
  onSave: (url: string) => void;
  loadVoices: (url: string) => Promise<VoiceCatalog | null>;
  chosenVoice: (url: string, catalog: VoiceCatalog) => string | null;
  onVoiceChange: (url: string, voiceId: string) => void;
  isCallActive: () => boolean;
};

type VoiceState = { requestedUrl: string; loadedUrl: string | null };

export function wireSettings_inplace(elements: Elements, hooks: SettingsHooks): () => void {
  const voices: VoiceState = { requestedUrl: "", loadedUrl: null };
  const loadVoices = (url: string) => void loadVoices_inplace(elements, hooks, voices, url);
  const open = () => {
    openSettings_inplace(elements, hooks);
    loadVoices(hooks.currentUrl());
  };
  elements.settingsForm.addEventListener("submit", (event) => handleSubmit(elements, hooks, event));
  elements.settingsForm.addEventListener("change", (event) => handleThemeChange(hooks, event));
  elements.voiceSelect.addEventListener("change", () => handleVoiceChange(elements, hooks, voices));
  elements.serverTest.addEventListener("click", () => void testServer(elements, loadVoices));
  elements.urlInput.addEventListener("change", () => reloadVoicesForInput(elements, loadVoices));
  elements.settings.addEventListener("click", (event) => closeOnBackdrop_inplace(elements, event));
  return open;
}

function openSettings_inplace(elements: Elements, hooks: SettingsHooks): void {
  elements.urlInput.value = hooks.currentUrl();
  renderThemeChoice_inplace(elements, hooks.currentTheme());
  renderSettingsMessage_inplace(elements.settingsError, null);
  renderSettingsMessage_inplace(elements.serverTestResult, null);
  elements.urlInput.removeAttribute("aria-invalid");
  if (!elements.settings.open) {
    elements.settings.showModal();
  }
}

function handleSubmit(elements: Elements, hooks: SettingsHooks, event: SubmitEvent): void {
  const submitter = event.submitter;
  if (!(submitter instanceof HTMLButtonElement) || submitter.value !== "save") {
    return;
  }
  const parsed = normalizeServerUrl(elements.urlInput.value);
  if (!parsed.ok) {
    event.preventDefault();
    elements.urlInput.setAttribute("aria-invalid", "true");
    renderSettingsMessage_inplace(elements.settingsError, parsed.reason);
    elements.urlInput.focus();
    return;
  }
  hooks.onSave(parsed.url);
}

async function loadVoices_inplace(
  elements: Elements,
  hooks: SettingsHooks,
  voices: VoiceState,
  url: string,
): Promise<void> {
  voices.requestedUrl = url;
  const catalog = await hooks.loadVoices(url);
  if (voices.requestedUrl !== url) {
    return;
  }
  voices.loadedUrl = catalog === null ? null : url;
  renderVoices_inplace(elements, catalog, catalog === null ? null : hooks.chosenVoice(url, catalog));
  renderVoiceHint_inplace(elements, catalog !== null && hooks.isCallActive());
}

function reloadVoicesForInput(elements: Elements, loadVoices: (url: string) => void): void {
  const parsed = normalizeServerUrl(elements.urlInput.value);
  if (parsed.ok) {
    loadVoices(parsed.url);
  }
}

function handleVoiceChange(elements: Elements, hooks: SettingsHooks, voices: VoiceState): void {
  const voiceId = elements.voiceSelect.value;
  if (voices.loadedUrl === null || voiceId === "") {
    return;
  }
  hooks.onVoiceChange(voices.loadedUrl, voiceId);
  renderVoiceHint_inplace(elements, hooks.isCallActive());
}

function handleThemeChange(hooks: SettingsHooks, event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.name !== "theme") {
    return;
  }
  hooks.onThemeChange(parseThemePreference(target.value));
}

async function testServer(elements: Elements, loadVoices: (url: string) => void): Promise<void> {
  const parsed = normalizeServerUrl(elements.urlInput.value);
  if (!parsed.ok) {
    renderSettingsMessage_inplace(elements.serverTestResult, parsed.reason, "bad");
    return;
  }
  elements.serverTest.disabled = true;
  renderSettingsMessage_inplace(elements.serverTestResult, "Checking…", "pending");
  loadVoices(parsed.url);
  const result = await checkHealth(parsed.url, (url, init) => fetch(url, init));
  elements.serverTest.disabled = false;
  if (!result.ok) {
    renderSettingsMessage_inplace(elements.serverTestResult, "Not reachable", "bad");
    return;
  }
  const summary = `Online · v${result.health.version} · ${formatProviders(result.health)}`;
  renderSettingsMessage_inplace(elements.serverTestResult, summary, "ok");
}

function closeOnBackdrop_inplace(elements: Elements, event: MouseEvent): void {
  if (event.target === elements.settings) {
    elements.settings.close("cancel");
  }
}
