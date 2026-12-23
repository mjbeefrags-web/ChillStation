/**
 * "ChillStation Sound" — the settings for how the player shapes every song on the way out.
 * This is the one source of truth; the audio engine (engine.ts) subscribes to it and the
 * Sound page writes to it. Persisted so your voicing follows you on this device.
 *
 * Every stage here is transparent when off: with Rich voicing off, loudness off, the limiter
 * off and spatial off, the graph is a straight wire and the song plays exactly as it was made.
 */
import { create } from "zustand";

export type Voicing = "off" | "rich" | "adaptive";
export type LoudnessTarget = "night" | "balanced" | "loud" | "reference";
export type Spatial = "off" | "room" | "wide";

/** Integrated-loudness targets (LUFS). Streaming norms: Spotify −14, YouTube −16, EBU R128 −23. */
export const LOUDNESS_LUFS: Record<LoudnessTarget, number> = {
  night: -20,      // quieter and more even, for late nights
  balanced: -14,   // the streaming standard
  loud: -11,       // pushed, leans on the limiter
  reference: -23,  // broadcast reference, leaves full dynamics
};

export const TARGET_LABEL: Record<LoudnessTarget, string> = {
  night: "Night", balanced: "Balanced", loud: "Loud", reference: "Reference",
};

export interface SoundState {
  /** Tone voicing: off (flat), rich (a fixed hi-fi voicing), adaptive (per-song from analysis). */
  voicing: Voicing;
  /** Match every song to one loudness so nothing jumps in volume. */
  normalize: boolean;
  target: LoudnessTarget;
  /** True-peak brickwall limiter on the way out (−1 dBTP). */
  limiter: boolean;
  /** Headphone space: off, room (crossfeed), wide (crossfeed + motion). */
  spatial: Spatial;
  /** Crossfade between songs, in seconds. 0 = gapless/off. */
  crossfade: number;
  set(patch: Partial<Omit<SoundState, "set">>): void;
}

const KEY = "chill.sound.v1";
const LEGACY_ENHANCER = "chill.enhancer";

function load(): Omit<SoundState, "set"> {
  const base: Omit<SoundState, "set"> = {
    voicing: "rich", normalize: true, target: "balanced", limiter: true, spatial: "off", crossfade: 0,
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...base, ...(JSON.parse(raw) as Partial<SoundState>) };
    // migrate the old single on/off enhancer flag
    if (localStorage.getItem(LEGACY_ENHANCER) === "off") base.voicing = "off";
  } catch { /* private mode */ }
  return base;
}

export const useSound = create<SoundState>((set, get) => ({
  ...load(),
  set(patch) {
    set(patch);
    const { set: _omit, ...state } = get();
    void _omit;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
  },
}));

/** The current loudness target in LUFS (for the engine's makeup-gain maths). */
export const targetLufs = (): number => LOUDNESS_LUFS[useSound.getState().target];
