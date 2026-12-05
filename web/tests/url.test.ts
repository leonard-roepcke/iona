import { describe, expect, it } from "vitest";
import { DEFAULT_SERVER_URL, defaultServerUrl, healthUrl, normalizeServerUrl, offerUrl } from "../src/url";
import { readServerUrl } from "../src/storage";

describe("normalizeServerUrl", () => {
  it("accepts the default url unchanged", () => {
    expect(normalizeServerUrl(DEFAULT_SERVER_URL)).toEqual({ ok: true, url: DEFAULT_SERVER_URL });
  });

  it("trims whitespace and trailing slashes", () => {
    expect(normalizeServerUrl("  http://localhost:7860///  ")).toEqual({
      ok: true,
      url: "http://localhost:7860",
    });
  });

  it("keeps a path prefix", () => {
    expect(normalizeServerUrl("https://example.org/iona/")).toEqual({
      ok: true,
      url: "https://example.org/iona",
    });
  });

  it("drops query and hash", () => {
    expect(normalizeServerUrl("http://127.0.0.1:7860/?x=1#top")).toEqual({
      ok: true,
      url: "http://127.0.0.1:7860",
    });
  });

  it("rejects empty input", () => {
    expect(normalizeServerUrl("   ").ok).toBe(false);
  });

  it("rejects garbage", () => {
    expect(normalizeServerUrl("not a url").ok).toBe(false);
  });

  it("rejects non-http protocols", () => {
    const result = normalizeServerUrl("ftp://localhost:7860");
    expect(result).toEqual({
      ok: false,
      reason: "The server URL must start with http:// or https://.",
    });
  });
});

describe("endpoint helpers", () => {
  it("builds the health url", () => {
    expect(healthUrl("http://localhost:7860")).toBe("http://localhost:7860/api/health");
  });

  it("builds the offer url", () => {
    expect(offerUrl("http://localhost:7860")).toBe("http://localhost:7860/api/offer");
  });
});

describe("defaultServerUrl", () => {
  it("uses the page origin when Iona serves the UI", () => {
    expect(defaultServerUrl("http://localhost:7861")).toBe("http://localhost:7861");
  });

  it("falls back to localhost on GitHub Pages", () => {
    expect(defaultServerUrl("https://leonard-roepcke.github.io")).toBe(DEFAULT_SERVER_URL);
  });

  it("falls back to localhost for file or invalid origins", () => {
    expect(defaultServerUrl("null")).toBe(DEFAULT_SERVER_URL);
    expect(defaultServerUrl("file://")).toBe(DEFAULT_SERVER_URL);
  });
});

describe("readServerUrl fallback", () => {
  it("returns the given fallback when nothing is stored", () => {
    expect(readServerUrl(null, "http://localhost:7861")).toBe("http://localhost:7861");
  });
});
