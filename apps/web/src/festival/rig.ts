/** Where every lamp points, for each light state. Everything runs off the song's beats, so a seek lands in the right place. Pure. */
import type { LightId } from "../show/plan";

export interface LampCtx { beat: number; phase: number; kick: number; energy: number; /** 0..1 through this part of the song. */ progress: number; bar: number }
export interface LampPose { pan: number; tilt: number; inten: number; /** Point it at somebody instead of using pan and tilt. */ aim?: "hero" | "crowd"; white?: boolean }

/** tilt: 0 straight down, 1.57 level with the crowd, 3.1 straight up. The first half of the lamps hang at the back, the rest at the front. */
export function lamp(state: LightId, i: number, n: number, c: LampCtx): LampPose {
  const half = Math.ceil(n / 2), front = i >= half, k = front ? i - half : i, m = front ? n - half : half;
  const f = m > 1 ? k / (m - 1) : 0.5, off = f - 0.5, side = off < 0 ? -1 : 1, b = c.beat + c.phase;
  const swing = (beats: number, lag = 0) => Math.sin((b / beats) * Math.PI * 2 + lag);
  switch (state) {
    case "dark": return { pan: 0, tilt: 1.4, inten: 0 };
    case "low": return { pan: swing(32, i) * 0.35, tilt: 2 + swing(24, i * 1.3) * 0.2, inten: 0.24 };
    case "wash": return { pan: swing(32, i * 0.7) * 0.5, tilt: 1.3 + swing(24, i) * 0.12, inten: 0.4 };
    case "single": { const me = front && k === Math.floor(m / 2); return { pan: 0, tilt: 1, inten: me ? 1.3 : 0, aim: me ? "hero" : undefined, white: me }; }
    case "sweep": return { pan: swing(8, i * 0.35) * 0.75, tilt: 1.35 + swing(8, i * 0.35 + 1.57) * 0.22, inten: 0.5 + c.kick * 0.3 };
    case "fan": return { pan: off * 1.5 + side * 0.18 * swing(8), tilt: 2.15 + swing(16) * 0.2, inten: 0.65 + c.kick * 0.45 };
    case "converge": return { pan: -off * 1.1 * c.progress + off * 1.4 * (1 - c.progress), tilt: 1.3 + c.progress * 1.35, inten: 0.3 + c.progress * 0.7 };
    case "chase": { const at = (b * 2) % m, d = Math.min(Math.abs(at - k), m - Math.abs(at - k)); return { pan: off * 1.5 + swing(4) * 0.15, tilt: 1.45 + (front ? 0.5 : 0) + swing(8) * 0.2, inten: 0.18 + Math.max(0, 1 - d / 1.8) * 1.25 }; }
    case "silhouette": return front ? { pan: 0, tilt: 1.5, inten: 0.04 } : { pan: off * 0.9, tilt: 1.62 + swing(16, i) * 0.05, inten: 0.65 + c.kick * 0.25 };
    case "pulse": return { pan: (k % 2 ? 1 : -1) * 0.35 + off * 0.6, tilt: 1.5 + Math.sin(c.phase * Math.PI) * 0.4, inten: 0.12 + c.kick * 1.2 };
    case "cage": return { pan: 0, tilt: front ? 0.12 : 0.02, inten: 0.75 + c.kick * 0.5 };
    case "search": { const me = k === (front ? 1 : m - 2); return { pan: 0, tilt: 1.3, inten: me ? 1.25 : 0.05, aim: me ? "crowd" : undefined, white: me }; }
    case "halo": return { pan: -off * 1.7, tilt: (front ? 2.35 : 2.6) + swing(32) * 0.1, inten: 0.55 + c.kick * 0.35 };
  }
}

/** Where the two searchlights are looking, wandering over the field. */
export function searchSpot(which: number, beat: number): [number, number] {
  const a = beat / 7 + which * 2.1;
  return [Math.sin(a) * 18 + Math.sin(a * 0.43) * 6, 32 + Math.cos(a * 0.71) * 17];
}

/** Frames are capped at a tenth of a second so nothing jumps, but a song change has to end on time even on a very slow screen. */
export const realTime = (dt: number, sinceLastMs: number): number => Math.max(dt, Math.min(2, sinceLastMs / 1000));

/** Past this tempo people feel the song at half speed, so the lights do too: 190 BPM is a 95 BPM nod, not three flashes a second. */
export const HALF_TIME = 165;
export const feltKick = (kick: number, beat: number, bpm: number): number => (bpm > HALF_TIME && beat % 2 ? kick * 0.2 : kick);
