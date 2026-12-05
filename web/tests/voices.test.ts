import { describe, expect, it } from "vitest";
import type { FetchLike } from "../src/health";
import type { KeyValueStore } from "../src/storage";
import {
  effectiveVoiceId,
  fetchVoices,
  offerRequestData,
  parseVoiceChoices,
  parseVoices,
  readVoiceChoice,
  saveVoiceChoice_inplace,
  VOICE_KEY,
  voiceLabel,
  voicesUrl,
  withVoiceChoice,
} from "../src/voices";

const PAYLOAD = {
  default: "southern",
  voices: [
    { id: "southern", label: "Southern English (female)" },
    { id: "vctk-p250", label: "VCTK p250" },
  ],
};

const CATALOG = {
  defaultId: "southern",
  voices: [
    { id: "southern", label: "Southern English (female)" },
    { id: "vctk-p250", label: "VCTK p250" },
  ],
};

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

describe("parseVoices", () => {
  it("parses the server payload", () => {
    expect(parseVoices(PAYLOAD)).toEqual(CATALOG);
  });

  it("rejects malformed or empty payloads", () => {
    expect(parseVoices(null)).toBeNull();
    expect(parseVoices({ detail: "Not Found" })).toBeNull();
    expect(parseVoices({ default: "x", voices: [] })).toBeNull();
    expect(parseVoices({ voices: [{ label: "no id" }, 3] })).toBeNull();
  });

  it("falls back to the first voice when the default is unknown", () => {
    expect(parseVoices({ ...PAYLOAD, default: "gone" })?.defaultId).toBe("southern");
    expect(parseVoices({ voices: PAYLOAD.voices })?.defaultId).toBe("southern");
  });

  it("uses the id as label and drops duplicates", () => {
    const parsed = parseVoices({ voices: [{ id: "a" }, { id: "a", label: "Again" }] });
    expect(parsed?.voices).toEqual([{ id: "a", label: "a" }]);
  });
});

describe("effectiveVoiceId", () => {
  it("keeps a stored voice that still exists", () => {
    expect(effectiveVoiceId(CATALOG, "vctk-p250")).toBe("vctk-p250");
  });

  it("falls back to the default for unknown or missing choices", () => {
    expect(effectiveVoiceId(CATALOG, "retired")).toBe("southern");
    expect(effectiveVoiceId(CATALOG, null)).toBe("southern");
  });

  it("passes the stored choice through without a catalog", () => {
    expect(effectiveVoiceId(null, "vctk-p250")).toBe("vctk-p250");
    expect(effectiveVoiceId(null, null)).toBeNull();
  });
});

describe("voiceLabel", () => {
  it("finds the label", () => {
    expect(voiceLabel(CATALOG, "vctk-p250")).toBe("VCTK p250");
    expect(voiceLabel(CATALOG, "nope")).toBeNull();
    expect(voiceLabel(null, "southern")).toBeNull();
  });
});

describe("offerRequestData", () => {
  it("wraps the voice id", () => {
    expect(offerRequestData("southern")).toEqual({ voice: "southern" });
  });

  it("omits request data without a voice", () => {
    expect(offerRequestData(null)).toBeUndefined();
    expect(offerRequestData("")).toBeUndefined();
  });
});

describe("voice choices", () => {
  it("parses stored choices defensively", () => {
    expect(parseVoiceChoices(null)).toEqual({});
    expect(parseVoiceChoices("not json")).toEqual({});
    expect(parseVoiceChoices("[1]")).toEqual({});
    expect(parseVoiceChoices('{"http://a":"x","http://b":2}')).toEqual({ "http://a": "x" });
  });

  it("adds a choice without touching the input", () => {
    const before = { "http://a": "x" };
    expect(withVoiceChoice(before, "http://b", "y")).toEqual({ "http://a": "x", "http://b": "y" });
    expect(before).toEqual({ "http://a": "x" });
  });

  it("persists per server url", () => {
    const store = memoryStore();
    saveVoiceChoice_inplace(store, "http://a", "southern");
    saveVoiceChoice_inplace(store, "http://b", "vctk-p250");
    expect(readVoiceChoice(store, "http://a")).toBe("southern");
    expect(readVoiceChoice(store, "http://b")).toBe("vctk-p250");
    expect(readVoiceChoice(store, "http://c")).toBeNull();
    expect(store.values.has(VOICE_KEY)).toBe(true);
  });

  it("tolerates missing storage", () => {
    expect(readVoiceChoice(null, "http://a")).toBeNull();
    expect(() => saveVoiceChoice_inplace(null, "http://a", "x")).not.toThrow();
  });
});

describe("fetchVoices", () => {
  it("loads the catalog from /api/voices", async () => {
    const calls: string[] = [];
    const fetchFn: FetchLike = async (url) => {
      calls.push(url);
      return { ok: true, json: async () => PAYLOAD };
    };
    expect(await fetchVoices("http://localhost:8000", fetchFn)).toEqual(CATALOG);
    expect(calls).toEqual([voicesUrl("http://localhost:8000")]);
    expect(calls[0]).toBe("http://localhost:8000/api/voices");
  });

  it("returns null for older servers and network errors", async () => {
    const notFound: FetchLike = async () => ({ ok: false, json: async () => ({}) });
    const failing: FetchLike = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await fetchVoices("http://x", notFound)).toBeNull();
    expect(await fetchVoices("http://x", failing)).toBeNull();
  });
});
