import { describe, expect, it } from "vitest";
import {
  type IndicatorEvent,
  type IndicatorState,
  indicatorLabel,
  isConversationActive,
  isResting,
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

describe("ended and error states", () => {
  it("ends an active call gracefully", () => {
    expect(run(["call-ended"], "bot-speaking")).toBe("ended");
    expect(run(["call-ended"], "listening")).toBe("ended");
    expect(run(["call-ended"], "connecting")).toBe("ended");
  });

  it("does not end a call that never started", () => {
    expect(run(["call-ended"])).toBe("idle");
    expect(run(["call-ended"], "error")).toBe("error");
  });

  it("fails from any state", () => {
    expect(run(["failed"], "connecting")).toBe("error");
    expect(run(["failed"], "thinking")).toBe("error");
  });

  it("can call again after ending or failing", () => {
    expect(run(["connect-requested", "ready"], "ended")).toBe("listening");
    expect(run(["connect-requested"], "error")).toBe("connecting");
  });

  it("ignores late conversation events after the call", () => {
    expect(run(["bot-started-speaking", "ready"], "ended")).toBe("ended");
    expect(run(["user-started-speaking"], "error")).toBe("error");
  });
});

describe("indicator helpers", () => {
  it("labels every state", () => {
    expect(indicatorLabel("ended")).toBe("Call ended");
    expect(indicatorLabel("ended", "agent")).toBe("Iona ended the call");
    expect(indicatorLabel("ended", "user")).toBe("Call ended");
    expect(indicatorLabel("bot-speaking")).toBe("Iona is speaking");
    expect(indicatorLabel("user-speaking")).toBe("You are speaking");
    expect(indicatorLabel("thinking")).toBe("Thinking…");
  });

  it("knows when a conversation is active", () => {
    expect(isConversationActive("idle")).toBe(false);
    expect(isConversationActive("connecting")).toBe(false);
    expect(isConversationActive("listening")).toBe(true);
    expect(isConversationActive("ended")).toBe(false);
    expect(isConversationActive("error")).toBe(false);
  });

  it("knows resting states", () => {
    expect(isResting("idle")).toBe(true);
    expect(isResting("ended")).toBe(true);
    expect(isResting("error")).toBe(true);
    expect(isResting("thinking")).toBe(false);
  });
});
