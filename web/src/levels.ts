import type { IndicatorState } from "./indicator";
import type { Theme } from "./theme";

export type Rgb = readonly [number, number, number];

export type Envelope = { attackMs: number; releaseMs: number };

export type Levels = { user: number; bot: number };

export type VisualTarget = {
  energy: number;
  core: Rgb;
  halo: Rgb;
  spin: number;
  arc: number;
  turbulence: number;
  presence: number;
};

type Look = Omit<VisualTarget, "energy"> & { baseEnergy: number; source: keyof Levels | null };

export const LEVEL_ENVELOPE: Envelope = { attackMs: 45, releaseMs: 220 };
export const VISUAL_ENVELOPE: Envelope = { attackMs: 380, releaseMs: 380 };
export const SILENT_LEVELS: Levels = { user: 0, bot: 0 };

const NOISE_GATE = 0.015;

const PALETTES: Record<Theme, Record<string, Rgb>> = {
  dark: {
    iona: [0.64, 0.71, 0.49],
    ionaHalo: [0.37, 0.41, 0.32],
    user: [0.49, 0.81, 1],
    userHalo: [0.29, 0.46, 0.57],
    think: [0.75, 0.79, 0.96],
    thinkHalo: [0.43, 0.45, 0.55],
    rest: [0.55, 0.58, 0.74],
    restHalo: [0.2, 0.22, 0.3],
    ended: [0.88, 0.69, 0.41],
    endedHalo: [0.49, 0.4, 0.28],
    error: [0.97, 0.46, 0.56],
    errorHalo: [0.53, 0.29, 0.35],
  },
  light: {
    iona: [0.35, 0.42, 0.23],
    ionaHalo: [0.65, 0.68, 0.56],
    user: [0.2, 0.41, 0.48],
    userHalo: [0.58, 0.67, 0.69],
    think: [0.18, 0.23, 0.12],
    thinkHalo: [0.57, 0.58, 0.51],
    rest: [0.57, 0.53, 0.41],
    restHalo: [0.76, 0.73, 0.66],
    ended: [0.6, 0.38, 0.06],
    endedHalo: [0.78, 0.66, 0.48],
    error: [0.71, 0.27, 0.18],
    errorHalo: [0.83, 0.6, 0.54],
  },
};

const LOOKS: Record<IndicatorState, (palette: Record<string, Rgb>) => Look> = {
  idle: (palette) => look(palette.rest, palette.restHalo, { baseEnergy: 0.04, presence: 0.62 }),
  connecting: (palette) =>
    look(palette.iona, palette.ionaHalo, { baseEnergy: 0.08, arc: 1, spin: 1.4, presence: 0.75 }),
  listening: (palette) =>
    look(palette.iona, palette.ionaHalo, { baseEnergy: 0.1, source: "user", presence: 0.9 }),
  "user-speaking": (palette) =>
    look(palette.user, palette.userHalo, { baseEnergy: 0.18, source: "user", turbulence: 0.5 }),
  thinking: (palette) =>
    look(palette.think, palette.thinkHalo, { baseEnergy: 0.16, spin: 0.9, turbulence: 0.7 }),
  "bot-speaking": (palette) =>
    look(palette.iona, palette.ionaHalo, { baseEnergy: 0.16, source: "bot", turbulence: 0.45 }),
  ended: (palette) => look(palette.ended, palette.endedHalo, { baseEnergy: 0.02, presence: 0.68 }),
  error: (palette) => look(palette.error, palette.errorHalo, { baseEnergy: 0.05, presence: 0.7 }),
};

function look(core: Rgb, halo: Rgb, overrides: Partial<Look>): Look {
  return {
    core,
    halo,
    spin: 0,
    arc: 0,
    turbulence: 0.25,
    presence: 1,
    baseEnergy: 0,
    source: null,
    ...overrides,
  };
}

export function normalizeLevel(raw: number): number {
  if (!Number.isFinite(raw) || raw <= NOISE_GATE) {
    return 0;
  }
  const gated = (Math.min(raw, 1) - NOISE_GATE) / (1 - NOISE_GATE);
  return Math.min(1, Math.sqrt(gated) * 1.2);
}

export function smoothLevel(
  current: number,
  target: number,
  elapsedMs: number,
  envelope: Envelope,
): number {
  const tau = target > current ? envelope.attackMs : envelope.releaseMs;
  if (tau <= 0) {
    return target;
  }
  const factor = 1 - Math.exp(-Math.max(0, elapsedMs) / tau);
  return current + (target - current) * factor;
}

export function smoothLevels(current: Levels, target: Levels, elapsedMs: number): Levels {
  return {
    user: smoothLevel(current.user, target.user, elapsedMs, LEVEL_ENVELOPE),
    bot: smoothLevel(current.bot, target.bot, elapsedMs, LEVEL_ENVELOPE),
  };
}

export function visualTarget(state: IndicatorState, levels: Levels, theme: Theme): VisualTarget {
  const { baseEnergy, source, ...rest } = LOOKS[state](PALETTES[theme]);
  const level = source === null ? 0 : levels[source];
  return { ...rest, energy: Math.min(1, baseEnergy + level * (1 - baseEnergy)) };
}

export function blendVisual(
  current: VisualTarget,
  target: VisualTarget,
  elapsedMs: number,
): VisualTarget {
  const factor = smoothLevel(0, 1, elapsedMs, VISUAL_ENVELOPE);
  const mix = (from: number, to: number) => from + (to - from) * factor;
  return {
    energy: smoothLevel(current.energy, target.energy, elapsedMs, LEVEL_ENVELOPE),
    core: mixRgb(current.core, target.core, factor),
    halo: mixRgb(current.halo, target.halo, factor),
    spin: mix(current.spin, target.spin),
    arc: mix(current.arc, target.arc),
    turbulence: mix(current.turbulence, target.turbulence),
    presence: mix(current.presence, target.presence),
  };
}

export function mixRgb(from: Rgb, to: Rgb, factor: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * factor,
    from[1] + (to[1] - from[1]) * factor,
    from[2] + (to[2] - from[2]) * factor,
  ];
}
