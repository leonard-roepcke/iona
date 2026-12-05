import { healthUrl } from "./url";

export type Providers = { stt: string; llm: string; tts: string };

export type Health = {
  status: string;
  name: string;
  version: string;
  providers: Providers;
};

export type HealthResult = { ok: true; health: Health } | { ok: false; url: string };

export type FetchLike = (url: string, init?: RequestInit) => Promise<Pick<Response, "ok" | "json">>;

export const HEALTH_TIMEOUT_MS = 4000;

export function parseHealth(payload: unknown): Health | null {
  if (!isRecord(payload) || payload.status !== "ok") {
    return null;
  }
  const providers = isRecord(payload.providers) ? payload.providers : {};
  return {
    status: "ok",
    name: asText(payload.name, "Iona"),
    version: asText(payload.version, "unknown"),
    providers: {
      stt: asText(providers.stt, "unknown"),
      llm: asText(providers.llm, "unknown"),
      tts: asText(providers.tts, "unknown"),
    },
  };
}

export function formatProviders(health: Health): string {
  const { stt, llm, tts } = health.providers;
  return `STT ${stt} · LLM ${llm} · TTS ${tts}`;
}

export function compactProviders(health: Health): string {
  const { stt, llm, tts } = health.providers;
  return [stt, llm, tts].join(" · ");
}

export async function checkHealth(
  serverUrl: string,
  fetchFn: FetchLike,
  timeoutMs: number = HEALTH_TIMEOUT_MS,
): Promise<HealthResult> {
  const url = healthUrl(serverUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(url, { signal: controller.signal, cache: "no-store" });
    const health = response.ok ? parseHealth(await response.json()) : null;
    return health === null ? { ok: false, url } : { ok: true, health };
  } catch {
    return { ok: false, url };
  } finally {
    clearTimeout(timer);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asText(value: unknown, fallback: string): string {
  return typeof value === "string" && value !== "" ? value : fallback;
}
