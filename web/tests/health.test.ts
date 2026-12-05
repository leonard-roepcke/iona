import { describe, expect, it } from "vitest";
import { checkHealth, type FetchLike, formatProviders, parseHealth } from "../src/health";

const VALID = {
  status: "ok",
  name: "Iona",
  version: "0.1.0",
  providers: { stt: "whisper", llm: "anthropic", tts: "piper" },
};

function fakeFetch(ok: boolean, payload: unknown): FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const fetchFn = async (url: string) => {
    calls.push(url);
    return { ok, json: async () => payload };
  };
  return Object.assign(fetchFn, { calls });
}

describe("parseHealth", () => {
  it("parses a valid payload", () => {
    expect(parseHealth(VALID)).toEqual(VALID);
  });

  it("rejects payloads that are not ok", () => {
    expect(parseHealth({ status: "error" })).toBeNull();
    expect(parseHealth(null)).toBeNull();
    expect(parseHealth([])).toBeNull();
  });

  it("fills missing fields", () => {
    expect(parseHealth({ status: "ok" })?.providers).toEqual({
      stt: "unknown",
      llm: "unknown",
      tts: "unknown",
    });
  });
});

describe("formatProviders", () => {
  it("lists all providers", () => {
    const health = parseHealth(VALID);
    expect(health && formatProviders(health)).toBe("STT whisper · LLM anthropic · TTS piper");
  });
});

describe("checkHealth", () => {
  it("returns the health on success", async () => {
    const fetchFn = fakeFetch(true, VALID);
    const result = await checkHealth("http://localhost:7860", fetchFn);
    expect(result).toEqual({ ok: true, health: VALID });
    expect(fetchFn.calls).toEqual(["http://localhost:7860/api/health"]);
  });

  it("reports the url on http errors", async () => {
    const result = await checkHealth("http://localhost:7860", fakeFetch(false, {}));
    expect(result).toEqual({ ok: false, url: "http://localhost:7860/api/health" });
  });

  it("reports the url when fetch throws", async () => {
    const failing: FetchLike = async () => {
      throw new TypeError("Failed to fetch");
    };
    const result = await checkHealth("http://localhost:9", failing);
    expect(result).toEqual({ ok: false, url: "http://localhost:9/api/health" });
  });

  it("aborts after the timeout", async () => {
    const hanging: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const result = await checkHealth("http://localhost:7860", hanging, 10);
    expect(result.ok).toBe(false);
  });
});
