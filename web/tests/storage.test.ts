import { describe, expect, it } from "vitest";
import {
  type KeyValueStore,
  readServerUrl,
  readThemePreference,
  SERVER_URL_KEY,
  saveServerUrl_inplace,
  saveThemePreference_inplace,
  THEME_KEY,
} from "../src/storage";
import { DEFAULT_SERVER_URL } from "../src/url";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

function throwingStore(): KeyValueStore {
  const fail = () => {
    throw new Error("blocked");
  };
  return { getItem: fail, setItem: fail, removeItem: fail };
}

describe("server url storage", () => {
  it("falls back to the default", () => {
    expect(readServerUrl(memoryStore())).toBe(DEFAULT_SERVER_URL);
  });

  it("falls back when storage is unavailable", () => {
    expect(readServerUrl(null)).toBe(DEFAULT_SERVER_URL);
    expect(readServerUrl(throwingStore())).toBe(DEFAULT_SERVER_URL);
  });

  it("reads and normalizes a stored url", () => {
    const store = memoryStore({ [SERVER_URL_KEY]: " http://192.168.1.5:7860/ " });
    expect(readServerUrl(store)).toBe("http://192.168.1.5:7860");
  });

  it("ignores an invalid stored url", () => {
    const store = memoryStore({ [SERVER_URL_KEY]: "javascript:alert(1)" });
    expect(readServerUrl(store)).toBe(DEFAULT_SERVER_URL);
  });

  it("saves under the iona key", () => {
    const store = memoryStore();
    saveServerUrl_inplace(store, "http://localhost:8000");
    expect(store.values.get("iona.serverUrl")).toBe("http://localhost:8000");
  });

  it("does not throw when saving fails", () => {
    expect(() => saveServerUrl_inplace(throwingStore(), "http://x.test")).not.toThrow();
  });
});

describe("theme storage", () => {
  it("defaults to system", () => {
    expect(readThemePreference(memoryStore())).toBe("system");
    expect(readThemePreference(memoryStore({ [THEME_KEY]: "purple" }))).toBe("system");
  });

  it("round-trips an explicit theme", () => {
    const store = memoryStore();
    saveThemePreference_inplace(store, "dark");
    expect(readThemePreference(store)).toBe("dark");
  });

  it("removes the key for system", () => {
    const store = memoryStore({ [THEME_KEY]: "light" });
    saveThemePreference_inplace(store, "system");
    expect(store.values.has(THEME_KEY)).toBe(false);
  });
});
