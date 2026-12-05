import { describe, expect, it } from "vitest";
import {
  EMPTY_TRANSCRIPT,
  entryText,
  reduceTranscript,
  type Transcript,
  type TranscriptEvent,
} from "../src/transcript";

function run(events: TranscriptEvent[]): Transcript {
  return events.reduce(reduceTranscript, EMPTY_TRANSCRIPT);
}

function texts(transcript: Transcript): string[] {
  return transcript.entries.map((entry) => `${entry.speaker}: ${entryText(entry)}`);
}

describe("reduceTranscript", () => {
  it("replaces interim user text with the final text", () => {
    const transcript = run([
      { type: "user-input", text: "turn on", final: false },
      { type: "user-input", text: "turn on the lamp", final: false },
      { type: "user-input", text: "Turn on the lamp.", final: true },
    ]);
    expect(texts(transcript)).toEqual(["user: Turn on the lamp."]);
    expect(transcript.entries[0].interim).toBe("");
  });

  it("joins several final user segments into one turn", () => {
    const transcript = run([
      { type: "user-input", text: "Hello.", final: true },
      { type: "user-input", text: "How are", final: false },
      { type: "user-input", text: "How are you?", final: true },
    ]);
    expect(texts(transcript)).toEqual(["user: Hello. How are you?"]);
  });

  it("appends bot text per turn", () => {
    const transcript = run([
      { type: "user-input", text: "Hi", final: true },
      { type: "bot-output", text: "Hello there." },
      { type: "bot-output", text: "How can I help?" },
      { type: "bot-turn-ended" },
      { type: "bot-output", text: "Still here." },
    ]);
    expect(texts(transcript)).toEqual([
      "user: Hi",
      "bot: Hello there. How can I help?",
      "bot: Still here.",
    ]);
  });

  it("starts a new user entry after the bot spoke", () => {
    const transcript = run([
      { type: "user-input", text: "One", final: true },
      { type: "bot-output", text: "Two" },
      { type: "user-input", text: "Three", final: false },
    ]);
    expect(texts(transcript)).toEqual(["user: One", "bot: Two", "user: Three"]);
    expect(transcript.entries.map((entry) => entry.id)).toEqual([1, 2, 3]);
  });

  it("finalizes leftover interim text when the bot answers", () => {
    const transcript = run([
      { type: "user-input", text: "dangling words", final: false },
      { type: "bot-output", text: "Sorry?" },
    ]);
    expect(transcript.entries[0]).toMatchObject({ text: "dangling words", open: false });
  });

  it("ignores empty text", () => {
    const transcript = run([
      { type: "user-input", text: "   ", final: true },
      { type: "bot-output", text: "" },
    ]);
    expect(transcript).toEqual(EMPTY_TRANSCRIPT);
  });

  it("clears everything", () => {
    const transcript = run([
      { type: "user-input", text: "Hi", final: true },
      { type: "clear" },
    ]);
    expect(transcript).toEqual(EMPTY_TRANSCRIPT);
  });

  it("does not mutate the previous transcript", () => {
    const before = run([{ type: "user-input", text: "Hi", final: false }]);
    const snapshot = structuredClone(before);
    reduceTranscript(before, { type: "user-input", text: "Hi there", final: true });
    expect(before).toEqual(snapshot);
  });
});
