import type { FetchLike } from "./health";
import { type KeyValueStore, readItem, writeItem_inplace } from "./storage";

export const VOICE_KEY = "iona.voice";
export const VOICES_TIMEOUT_MS = 4000;

export type Voice = { id: string; label: string };

export type VoiceCatalog = { defaultId: string; voices: readonly Voice[] };

export type VoiceChoices = Readonly<Record<string, string>>;

export type VoiceRequestData = { voice: string };

export function voicesUrl(serverUrl: string): string {
  return `${serverUrl}/api/voices`;
}

export function parseVoices(payload: unknown): VoiceCatalog | null {
  if (!isRecord(payload) || !Array.isArray(payload.voices)) {
    return null;
  }
  const voices = uniqueVoices(payload.voices.map(parseVoice).filter(isVoice));
  if (voices.length === 0) {
    return null;
  }
  const requested = typeof payload.default === "string" ? payload.default : "";
  const known = voices.some((voice) => voice.id === requested);
  return { defaultId: known ? requested : voices[0].id, voices };
}

export function effectiveVoiceId(catalog: VoiceCatalog | null, storedId: string | null): string | null {
  if (catalog === null) {
    return storedId;
  }
  const known = catalog.voices.some((voice) => voice.id === storedId);
  return known && storedId !== null ? storedId : catalog.defaultId;
}

export function voiceLabel(catalog: VoiceCatalog | null, voiceId: string | null): string | null {
  const match = catalog?.voices.find((voice) => voice.id === voiceId);
  return match?.label ?? null;
}

export function offerRequestData(voiceId: string | null): VoiceRequestData | undefined {
  return voiceId === null || voiceId === "" ? undefined : { voice: voiceId };
}

export function parseVoiceChoices(raw: string | null): VoiceChoices {
  if (raw === null) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? stringEntries(parsed) : {};
  } catch {
    return {};
  }
}

export function withVoiceChoice(choices: VoiceChoices, serverUrl: string, voiceId: string): VoiceChoices {
  return { ...choices, [serverUrl]: voiceId };
}

export function readVoiceChoice(store: KeyValueStore | null, serverUrl: string): string | null {
  return parseVoiceChoices(readItem(store, VOICE_KEY))[serverUrl] ?? null;
}

export function saveVoiceChoice_inplace(
  store: KeyValueStore | null,
  serverUrl: string,
  voiceId: string,
): void {
  const choices = parseVoiceChoices(readItem(store, VOICE_KEY));
  writeItem_inplace(store, VOICE_KEY, JSON.stringify(withVoiceChoice(choices, serverUrl, voiceId)));
}

export async function fetchVoices(
  serverUrl: string,
  fetchFn: FetchLike,
  timeoutMs: number = VOICES_TIMEOUT_MS,
): Promise<VoiceCatalog | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(voicesUrl(serverUrl), { signal: controller.signal, cache: "no-store" });
    return response.ok ? parseVoices(await response.json()) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseVoice(value: unknown): Voice | null {
  if (!isRecord(value) || typeof value.id !== "string" || value.id === "") {
    return null;
  }
  const label = typeof value.label === "string" && value.label !== "" ? value.label : value.id;
  return { id: value.id, label };
}

function isVoice(value: Voice | null): value is Voice {
  return value !== null;
}

function uniqueVoices(voices: readonly Voice[]): Voice[] {
  return voices.filter((voice, index) => voices.findIndex((other) => other.id === voice.id) === index);
}

function stringEntries(record: Record<string, unknown>): VoiceChoices {
  const pairs = Object.entries(record).filter((pair): pair is [string, string] => typeof pair[1] === "string");
  return Object.fromEntries(pairs);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
