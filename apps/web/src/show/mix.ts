/** The sound side of a transition: when the next song starts, and what the two do while both are playing. Pure. */
import type { ShowScript } from "../festival/analysis/analyze";
import type { TransitionKind } from "./transitions";

export interface Mix {
  /** Seconds into the old song at which the new one starts. null: when it ends by itself. */
  leave: number | null;
  /** Seconds the old song keeps playing underneath, fading. */
  tail: number;
  /** Seconds of nothing between the two. */
  gap: number;
  /** Speed the new song starts at so its beat fits the old one. It eases to 1. Pitch is kept. */
  rate: number;
}

const TAIL: Record<TransitionKind, number> = { beatmatch: 6, afterglow: 8, tunnel: 5, silence: 0, blackout: 0, ember: 0 };
const GAP: Record<TransitionKind, number> = { beatmatch: 0, afterglow: 0, tunnel: 0, silence: 1.6, blackout: 0.9, ember: 1.4 };
/** Past this a listener hears the song running fast, so it isn't bent at all. */
const BEND = 0.05;
const SHORTEST = 40;

/** The last moment with music in it: files often end in seconds of nothing. */
export function musicEnds(s: ShowScript): number {
  const e = s.env.energy;
  let i = e.length - 1;
  while (i > 0 && e[i] < 10) i--;
  return Math.min(s.duration, (i + 1) / s.env.fps);
}

export function planMix(from: ShowScript, to: ShowScript | null, kind: TransitionKind): Mix {
  const end = musicEnds(from), tail = TAIL[kind], gap = GAP[kind];
  if (end < SHORTEST) return { leave: null, tail: 0, gap, rate: 1 };
  if (kind !== "beatmatch" || !to || !to.downbeats.length) return { leave: end - tail, tail, gap, rate: 1 };
  const ratio = [0.5, 1, 2].map((k) => (from.bpm * k) / to.bpm).reduce((a, b) => (Math.abs(b - 1) < Math.abs(a - 1) ? b : a));
  const rate = Math.abs(ratio - 1) <= BEND ? ratio : 1;
  const first = to.downbeats[0] / rate;
  const bar = [...from.downbeats].reverse().find((d) => d - first + tail <= end && d - first > 0);
  return { leave: bar === undefined ? end - tail : bar - first, tail, gap, rate };
}
