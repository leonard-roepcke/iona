export const DEFAULT_SERVER_URL = "http://localhost:7860";

const HOSTED_UI_SUFFIX = ".github.io";

export function defaultServerUrl(pageOrigin: string): string {
  const parsed = parseUrl(pageOrigin);
  if (parsed === null || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
    return DEFAULT_SERVER_URL;
  }
  if (parsed.hostname.endsWith(HOSTED_UI_SUFFIX)) {
    return DEFAULT_SERVER_URL;
  }
  return parsed.origin;
}

export type UrlResult = { ok: true; url: string } | { ok: false; reason: string };

export function normalizeServerUrl(raw: string): UrlResult {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { ok: false, reason: "Enter the Iona server URL, e.g. http://localhost:7860." };
  }
  const parsed = parseUrl(trimmed);
  if (parsed === null) {
    return { ok: false, reason: `"${trimmed}" is not a valid URL.` };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "The server URL must start with http:// or https://." };
  }
  const withoutQuery = `${parsed.origin}${parsed.pathname}`;
  return { ok: true, url: stripTrailingSlashes(withoutQuery) };
}

export function healthUrl(serverUrl: string): string {
  return `${serverUrl}/api/health`;
}

export function offerUrl(serverUrl: string): string {
  return `${serverUrl}/api/offer`;
}

function parseUrl(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

function stripTrailingSlashes(text: string): string {
  return text.replace(/\/+$/, "");
}
