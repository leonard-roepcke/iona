import { describe, expect, it } from "vitest";
import { classifyConnectError, describeUnknown, errorMessage } from "../src/errors";

describe("errorMessage", () => {
  it("explains an unreachable server with the url", () => {
    const message = errorMessage({
      kind: "server-unreachable",
      url: "http://localhost:7860/api/health",
    });
    expect(message).toContain("Iona server not reachable — start it with `uv run iona`");
    expect(message).toContain("http://localhost:7860/api/health");
  });

  it("explains a denied microphone", () => {
    expect(errorMessage({ kind: "mic-denied" })).toMatch(/Microphone access was denied/);
  });

  it("explains a lost connection", () => {
    expect(errorMessage({ kind: "connection-lost" })).toMatch(/Connection to Iona was lost/);
  });

  it("includes details without doubled punctuation", () => {
    expect(errorMessage({ kind: "connection-failed", detail: "timeout." })).toBe(
      "Could not connect to Iona: timeout.",
    );
    expect(errorMessage({ kind: "connection-failed", detail: "" })).toBe(
      "Could not connect to Iona.",
    );
  });

  it("passes invalid url reasons through", () => {
    expect(errorMessage({ kind: "invalid-url", reason: "Bad." })).toBe("Bad.");
  });
});

describe("classifyConnectError", () => {
  it("detects permission errors from the transport", () => {
    expect(classifyConnectError({ type: "permissions", message: "nope" })).toEqual({
      kind: "mic-denied",
    });
  });

  it("detects browser NotAllowedError", () => {
    const error = Object.assign(new Error("denied"), { name: "NotAllowedError" });
    expect(classifyConnectError(error)).toEqual({ kind: "mic-denied" });
  });

  it("detects a missing microphone", () => {
    expect(classifyConnectError({ type: "not-found", message: "no mic" })).toEqual({
      kind: "mic-unavailable",
      detail: "no mic",
    });
  });

  it("falls back to a connection failure", () => {
    expect(classifyConnectError(new Error("boom"))).toEqual({
      kind: "connection-failed",
      detail: "boom",
    });
  });
});

describe("describeUnknown", () => {
  it("handles strings, errors and RTVI messages", () => {
    expect(describeUnknown("plain")).toBe("plain");
    expect(describeUnknown(new Error("err"))).toBe("err");
    expect(describeUnknown({ data: { message: "from bot" } })).toBe("from bot");
    expect(describeUnknown({ data: { error: "bad" } })).toBe("bad");
    expect(describeUnknown(42)).toBe("");
  });
});
