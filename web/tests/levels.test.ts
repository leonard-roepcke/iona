import { describe, expect, it } from "vitest";
import {
  blendVisual,
  LEVEL_ENVELOPE,
  mixRgb,
  normalizeLevel,
  SILENT_LEVELS,
  smoothLevel,
  smoothLevels,
  visualTarget,
} from "../src/levels";

describe("normalizeLevel", () => {
  it("gates out background noise", () => {
    expect(normalizeLevel(0)).toBe(0);
    expect(normalizeLevel(0.01)).toBe(0);
  });

  it("lifts quiet speech and clamps loud input", () => {
    expect(normalizeLevel(0.1)).toBeGreaterThan(0.3);
    expect(normalizeLevel(1)).toBe(1);
    expect(normalizeLevel(5)).toBe(1);
  });

  it("treats invalid numbers as silence", () => {
    expect(normalizeLevel(Number.NaN)).toBe(0);
    expect(normalizeLevel(-1)).toBe(0);
  });
});

describe("smoothLevel", () => {
  it("attacks faster than it releases", () => {
    const rising = smoothLevel(0, 1, 50, LEVEL_ENVELOPE);
    const falling = 1 - smoothLevel(1, 0, 50, LEVEL_ENVELOPE);
    expect(rising).toBeGreaterThan(falling);
  });

  it("never overshoots the target", () => {
    expect(smoothLevel(0, 1, 10_000, LEVEL_ENVELOPE)).toBeCloseTo(1);
    expect(smoothLevel(0.2, 0.8, 16, LEVEL_ENVELOPE)).toBeLessThan(0.8);
  });

  it("does not move without elapsed time", () => {
    expect(smoothLevel(0.3, 1, 0, LEVEL_ENVELOPE)).toBe(0.3);
    expect(smoothLevel(0.3, 1, -20, LEVEL_ENVELOPE)).toBe(0.3);
  });

  it("jumps when the envelope is instant", () => {
    expect(smoothLevel(0, 0.7, 16, { attackMs: 0, releaseMs: 0 })).toBe(0.7);
  });

  it("smooths both sources independently", () => {
    const next = smoothLevels(SILENT_LEVELS, { user: 1, bot: 0 }, 50);
    expect(next.user).toBeGreaterThan(0);
    expect(next.bot).toBe(0);
  });
});

describe("visualTarget", () => {
  it("follows the bot level only while Iona speaks", () => {
    const loud = { user: 0.9, bot: 0.9 };
    const speaking = visualTarget("bot-speaking", loud, "dark");
    const thinking = visualTarget("thinking", loud, "dark");
    expect(speaking.energy).toBeGreaterThan(0.9);
    expect(thinking.energy).toBeLessThan(0.3);
  });

  it("follows the mic level while the user speaks", () => {
    const quiet = visualTarget("user-speaking", { user: 0, bot: 1 }, "dark");
    const loud = visualTarget("user-speaking", { user: 1, bot: 0 }, "dark");
    expect(loud.energy).toBeGreaterThan(quiet.energy);
    expect(loud.energy).toBeLessThanOrEqual(1);
  });

  it("gives each state its own look", () => {
    const connecting = visualTarget("connecting", SILENT_LEVELS, "dark");
    const thinking = visualTarget("thinking", SILENT_LEVELS, "dark");
    const ended = visualTarget("ended", SILENT_LEVELS, "dark");
    expect(connecting.arc).toBe(1);
    expect(thinking.spin).toBeGreaterThan(0);
    expect(ended.presence).toBeLessThan(1);
    expect(visualTarget("error", SILENT_LEVELS, "dark").core).not.toEqual(ended.core);
  });

  it("uses a separate palette for the light theme", () => {
    const dark = visualTarget("listening", SILENT_LEVELS, "dark");
    const light = visualTarget("listening", SILENT_LEVELS, "light");
    expect(light.core).not.toEqual(dark.core);
  });
});

describe("blendVisual", () => {
  it("moves gradually toward the target", () => {
    const from = visualTarget("idle", SILENT_LEVELS, "dark");
    const to = visualTarget("thinking", SILENT_LEVELS, "dark");
    const step = blendVisual(from, to, 16);
    expect(step.spin).toBeGreaterThan(from.spin);
    expect(step.spin).toBeLessThan(to.spin);
    expect(blendVisual(from, to, 60_000).spin).toBeCloseTo(to.spin);
  });

  it("mixes colors linearly", () => {
    expect(mixRgb([0, 0, 0], [1, 0.5, 0.2], 0.5)).toEqual([0.5, 0.25, 0.1]);
  });
});
