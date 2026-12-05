import { describe, expect, it } from "vitest";
import {
  type IndicatorEvent,
  type IndicatorState,
  indicatorLabel,
  isConversationActive,
  reduceIndicator,
} from "../src/indicator";

function run(events: IndicatorEvent[], start: IndicatorState = "idle"): IndicatorState {
  return events.reduce(reduceIndicator, start);
}

describe("reduceIndicator", () => {
  it("goes from idle to connecting to listening", () => {
    expect(run(["connect-requested"])).toBe("connecting");
    expect(run(["connect-requested", "ready"])).toBe("listening");
  });

  it("follows a full conversation turn", () => {
    const events: IndicatorEvent[] = [
      "connect-requested",
      "ready",
      "user-started-speaking",
      "user-stopped-speaking",
    ];
    expect(run(events)).toBe("thinking");
    expect(run([...events, "bot-started-speaking"])).toBe("bot-speaking");
    expect(run([...events, "bot-started-speaking", "bot-stopped-speaking"])).toBe("listening");
  });

  it("lets the user interrupt the bot", () => {
    expect(run(["user-started-speaking"], "bot-speaking")).toBe("user-speaking");
  });

  it("ignores conversation events while idle or connecting", () => {
    expect(run(["user-started-speaking"])).toBe("idle");
    expect(run(["bot-started-speaking"], "connecting")).toBe("connecting");
  });

  it("ignores a stray user-stopped event", () => {
    expect(run(["user-stopped-speaking"], "bot-speaking")).toBe("bot-speaking");
  });

  it("returns to idle on disconnect from any state", () => {
    const states: IndicatorState[] = ["connecting", "listening", "thinking", "bot-speaking"];
    states.forEach((state) => expect(reduceIndicator(state, "disconnected")).toBe("idle"));
  });

  it("does not restart connecting while connected", () => {
    expect(reduceIndicator("listening", "connect-requested")).toBe("listening");
  });
});

describe("indicator helpers", () => {
  it("labels every state", () => {
    expect(indicatorLabel("bot-speaking")).toBe("Iona is speaking");
    expect(indicatorLabel("user-speaking")).toBe("You are speaking");
    expect(indicatorLabel("thinking")).toBe("Thinking…");
  });

  it("knows when a conversation is active", () => {
    expect(isConversationActive("idle")).toBe(false);
    expect(isConversationActive("connecting")).toBe(false);
    expect(isConversationActive("listening")).toBe(true);
  });
});
