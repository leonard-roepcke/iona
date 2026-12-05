import type { IndicatorState } from "./indicator";
import type { Levels } from "./levels";
import type { TranscriptEvent } from "./transcript";

const DEMO_STATES: ReadonlySet<string> = new Set([
  "idle",
  "connecting",
  "listening",
  "user-speaking",
  "thinking",
  "bot-speaking",
  "ended",
  "error",
]);

export const DEMO_TRANSCRIPT: readonly TranscriptEvent[] = [
  { type: "bot-output", text: "Hi, I'm Iona. What can I do for you?" },
  { type: "bot-turn-ended" },
  { type: "user-input", text: "Turn on the living room lights and dim them to forty percent.", final: true },
  { type: "bot-output", text: "Done. The living room lights are on at forty percent." },
  { type: "bot-turn-ended" },
  { type: "user-input", text: "What time is it?", final: true },
  { type: "bot-output", text: "It's twenty past seven in the evening." },
];

export function parseDemoState(search: string): IndicatorState | null {
  const value = new URLSearchParams(search).get("demo");
  if (value === null || !DEMO_STATES.has(value)) {
    return null;
  }
  return value as IndicatorState;
}

export function demoLevels(state: IndicatorState, timeMs: number): Levels {
  const seconds = timeMs / 1000;
  const syllables = Math.abs(Math.sin(seconds * 7.3)) * 0.6 + Math.abs(Math.sin(seconds * 2.1)) * 0.4;
  const phrase = Math.sin(seconds * 0.9) > -0.6 ? 1 : 0.1;
  const voice = Math.min(1, syllables * phrase * 0.85);
  if (state === "bot-speaking") {
    return { user: 0, bot: voice };
  }
  if (state === "user-speaking") {
    return { user: voice, bot: 0 };
  }
  return { user: 0, bot: 0 };
}
