import { describe, expect, it } from "vitest";
import { connectView, micView } from "../src/controls";
import { isBotAudioTrack, shouldShowBotOutput, shouldShowUserInput } from "../src/events";
import { resolveTheme, themeToggleLabel, toggledTheme } from "../src/theme";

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
    expect(micView(true, true)).toMatchObject({ status: "live", buttonLabel: "Mute" });
    expect(micView(true, false)).toMatchObject({
      status: "muted",
      buttonLabel: "Unmute",
      pressed: true,
    });
  });
});

describe("connectView", () => {
  it("labels the button by state", () => {
    expect(connectView("idle").label).toBe("Connect");
    expect(connectView("connecting").label).toBe("Cancel");
    expect(connectView("listening")).toEqual({
      label: "Disconnect",
      disabled: false,
      inputDisabled: true,
    });
  });
});

describe("theme", () => {
  it("resolves system preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("toggles and labels", () => {
    expect(toggledTheme("dark")).toBe("light");
    expect(themeToggleLabel("light")).toBe("Switch to dark mode");
  });
});
