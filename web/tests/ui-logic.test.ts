import { describe, expect, it } from "vitest";
import { callView, micView, serverLabel, statusDetail } from "../src/controls";
import { isBotAudioTrack, shouldShowBotOutput, shouldShowUserInput } from "../src/events";
import { parseThemePreference, resolveTheme } from "../src/theme";

describe("shouldShowBotOutput", () => {
  it("shows new sentence segments", () => {
    expect(shouldShowBotOutput({ text: "Hi.", output_type: "sentence", spoken_status: "new" })).toBe(
      true,
    );
    expect(shouldShowBotOutput({ text: "Hi.", output_type: "sentence" })).toBe(true);
  });

  it("hides progress updates of the same segment", () => {
    expect(
      shouldShowBotOutput({ text: "Hi.", output_type: "sentence", spoken_status: "completed" }),
    ).toBe(false);
    expect(
      shouldShowBotOutput({ text: "Hi", output_type: "sentence", spoken_status: "in-progress" }),
    ).toBe(false);
  });

  it("hides words, tokens, backchannels and expressions", () => {
    const hidden = ["word", "token", "backchannel", "expression_sound", "expression_pause"];
    hidden.forEach((outputType) =>
      expect(shouldShowBotOutput({ text: "x", output_type: outputType })).toBe(false),
    );
  });

  it("hides empty text", () => {
    expect(shouldShowBotOutput({ text: "  ", output_type: "sentence" })).toBe(false);
  });
});

describe("shouldShowUserInput", () => {
  it("shows transcriptions only", () => {
    expect(shouldShowUserInput({ text: "hi", input_type: "transcription" })).toBe(true);
    expect(shouldShowUserInput({ text: "mhm", input_type: "backchannel" })).toBe(false);
    expect(shouldShowUserInput({ text: "", input_type: "transcription" })).toBe(false);
  });
});

describe("isBotAudioTrack", () => {
  it("accepts remote audio only", () => {
    expect(isBotAudioTrack("audio")).toBe(true);
    expect(isBotAudioTrack("audio", { local: false })).toBe(true);
    expect(isBotAudioTrack("audio", { local: true })).toBe(false);
    expect(isBotAudioTrack("video")).toBe(false);
  });
});

describe("micView", () => {
  it("is disabled while disconnected", () => {
    expect(micView(false, true)).toMatchObject({ status: "off", disabled: true });
  });

  it("shows live and muted states", () => {
    expect(micView(true, true)).toMatchObject({ status: "live", label: "Mute microphone" });
    expect(micView(true, false)).toMatchObject({
      status: "muted",
      label: "Unmute microphone",
      pressed: true,
    });
  });
});

describe("callView", () => {
  it("offers one primary action per state", () => {
    expect(callView("idle")).toEqual({ label: "Start call", action: "start" });
    expect(callView("connecting")).toEqual({ label: "Cancel", action: "cancel" });
    expect(callView("listening")).toEqual({ label: "End call", action: "end" });
    expect(callView("bot-speaking").action).toBe("end");
    expect(callView("ended")).toEqual({ label: "Call again", action: "start" });
    expect(callView("error")).toEqual({ label: "Try again", action: "start" });
  });
});

describe("statusDetail", () => {
  const facts = {
    providers: "whisper · claude · piper",
    voice: null,
    elapsedMs: 83_000,
    endedBy: null,
    serverLabel: "localhost:7860",
  };

  it("shows the call clock and providers during a call", () => {
    expect(statusDetail("listening", facts)).toBe("1:23  ·  whisper · claude · piper");
    expect(statusDetail("thinking", { ...facts, providers: null })).toBe("1:23");
  });

  it("describes connecting and resting states", () => {
    expect(statusDetail("connecting", facts)).toBe("Reaching localhost:7860");
    expect(statusDetail("idle", facts)).toBe("whisper · claude · piper");
    expect(statusDetail("idle", { ...facts, providers: null })).toBe("Start a call and just talk");
    expect(statusDetail("error", facts)).toBe("");
  });

  it("puts the voice label before the providers", () => {
    const voiced = { ...facts, voice: "VCTK p250" };
    expect(statusDetail("idle", voiced)).toBe("VCTK p250  ·  whisper · claude · piper");
    expect(statusDetail("listening", voiced)).toBe("1:23  ·  VCTK p250  ·  whisper · claude · piper");
    expect(statusDetail("idle", { ...voiced, providers: null })).toBe("VCTK p250");
  });

  it("says who ended the call", () => {
    expect(statusDetail("ended", { ...facts, endedBy: "agent" })).toBe("Iona wrapped up after 1:23");
    expect(statusDetail("ended", { ...facts, endedBy: "user" })).toBe("You hung up after 1:23");
  });
});

describe("serverLabel", () => {
  it("shows host and path without the scheme", () => {
    expect(serverLabel("http://localhost:7860")).toBe("localhost:7860");
    expect(serverLabel("https://box.tail.ts.net/iona")).toBe("box.tail.ts.net/iona");
    expect(serverLabel("not a url")).toBe("not a url");
  });
});

describe("theme", () => {
  it("resolves system preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("parses stored choices", () => {
    expect(parseThemePreference("dark")).toBe("dark");
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("sepia")).toBe("system");
  });
});
