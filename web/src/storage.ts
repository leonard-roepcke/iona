import { DEFAULT_SERVER_URL, normalizeServerUrl } from "./url";

export const SERVER_URL_KEY = "iona.serverUrl";
export const THEME_KEY = "iona.theme";

export type ThemePreference = "light" | "dark" | "system";

export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readItem(store: KeyValueStore | null, key: string): string | null {
  if (store === null) {
    return null;
  }
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

export function writeItem_inplace(store: KeyValueStore | null, key: string, value: string): void {
  if (store === null) {
    return;
  }
  try {
    store.setItem(key, value);
  } catch {
    return;
  }
}

export function readServerUrl(
  store: KeyValueStore | null,
  fallback: string = DEFAULT_SERVER_URL,
): string {
  const stored = readItem(store, SERVER_URL_KEY);
  if (stored === null) {
    return fallback;
  }
  const result = normalizeServerUrl(stored);
  return result.ok ? result.url : fallback;
}

export function saveServerUrl_inplace(store: KeyValueStore | null, url: string): void {
  writeItem_inplace(store, SERVER_URL_KEY, url);
}

export function readThemePreference(store: KeyValueStore | null): ThemePreference {
  const stored = readItem(store, THEME_KEY);
  if (stored === "light" || stored === "dark") {
    return stored;
  }
  return "system";
}

export function saveThemePreference_inplace(
  store: KeyValueStore | null,
  preference: ThemePreference,
): void {
  if (preference === "system") {
    removeItem_inplace(store, THEME_KEY);
    return;
  }
  writeItem_inplace(store, THEME_KEY, preference);
}

function removeItem_inplace(store: KeyValueStore | null, key: string): void {
  if (store === null) {
    return;
  }
  try {
    store.removeItem(key);
  } catch {
    return;
  }
}
