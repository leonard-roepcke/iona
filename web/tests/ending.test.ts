import { describe, expect, it } from "vitest";
import { parseDemoState, demoLevels } from "../src/demo";
import {
  classifyDisconnect,
  formatDuration,
  needsHealthProbe,
  parseCallEnded,
} from "../src/ending";

describe("parseCallEnded", () => {
  it("recognizes the server's call-ended message", () => {
    expect(parseCallEnded({ type: "call-ended", reason: "agent" })).toEqual({ reason: "agent" });
    expect(parseCallEnded({ type: "call-ended" })).toEqual({ reason: "agent" });
  });

  it("ignores other messages", () => {
    expect(parseCallEnded({ type: "something-else" })).toBeNull();
    expect(parseCallEnded("call-ended")).toBeNull();
    expect(parseCallEnded(null)).toBeNull();
  });
});

describe("classifyDisconnect", () => {
  const base = { state: "listening" as const, agentAnnounced: false, serverHealthy: false };

  it("treats an announced end as Iona ending the call", () => {
    expect(classifyDisconnect({ ...base, agentAnnounced: true })).toBe("ended-by-agent");
  });

  it("treats a clean hang-up from a healthy server as Iona ending the call", () => {
    expect(classifyDisconnect({ ...base, serverHealthy: true })).toBe("ended-by-agent");
  });

  it("reports a lost connection when the server is gone", () => {
    expect(classifyDisconnect(base)).toBe("connection-lost");
    expect(classifyDisconnect({ ...base, state: "bot-speaking" })).toBe("connection-lost");
  });

  it("ignores disconnects outside an active call", () => {
    expect(classifyDisconnect({ ...base, state: "connecting" })).toBe("ignore");
    expect(classifyDisconnect({ ...base, state: "idle" })).toBe("ignore");
    expect(classifyDisconnect({ ...base, state: "ended", agentAnnounced: true })).toBe("ignore");
    expect(classifyDisconnect({ ...base, state: "error" })).toBe("ignore");
  });

  it("only probes the server when the end was not announced", () => {
    expect(needsHealthProbe("listening", false)).toBe(true);
    expect(needsHealthProbe("listening", true)).toBe(false);
    expect(needsHealthProbe("connecting", false)).toBe(false);
  });
});

describe("formatDuration", () => {
  it("formats minutes and hours", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(83_400)).toBe("1:23");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
    expect(formatDuration(-5)).toBe("0:00");
  });
});

describe("demo mode", () => {
  it("parses a known demo state", () => {
    expect(parseDemoState("?demo=bot-speaking")).toBe("bot-speaking");
    expect(parseDemoState("?demo=nope")).toBeNull();
    expect(parseDemoState("")).toBeNull();
  });

  it("drives the matching level source", () => {
    const levels = demoLevels("bot-speaking", 1200);
    expect(levels.user).toBe(0);
    expect(levels.bot).toBeGreaterThanOrEqual(0);
    expect(demoLevels("thinking", 1200)).toEqual({ user: 0, bot: 0 });
  });
});
