/** How far "Run it back" goes, and when each word is sung. Pure. */

/** A stable number for a song, so its show is its own. */
export function seedOf(key: string): number {
  let h = 7;
  for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export interface RunBack {
  /** Song time to jump at (a bar line, just ahead). */
  at: number;
  /** Song time to jump to (a bar line before the drop). */
  to: number;
  /** The drop being run back. */
  drop: number;
}

/** Bars of run-up before the drop, shorter every time the crowd asks again. */
const RUN_UP = [8, 4, 4, 2];
/** Still "that drop" for this many bars after it. */
const REACH = 40;

export function runBackPlan(downbeats: number[], drops: { t: number }[], t: number, level: number): RunBack | null {
  const drop = drops.filter((d) => d.t <= t + 0.01).at(-1)?.t;
  if (drop === undefined || !downbeats.length) return null;
  const dropBar = nearest(downbeats, drop);
  const bar = downbeats.findIndex((d) => d > t + 0.06); // needs a moment to act before the line
  if (bar < 0 || bar - dropBar > REACH) return null;
  const to = downbeats[Math.max(0, dropBar - RUN_UP[Math.min(level, RUN_UP.length - 1)])];
  return { at: downbeats[bar], to, drop };
}

function nearest(a: number[], t: number): number {
  let best = 0;
  for (let i = 1; i < a.length; i++) if (Math.abs(a[i] - t) < Math.abs(a[best] - t)) best = i;
  return best;
}

export interface Word { word: string; t0: number; t1: number }

/**
 * Lyrics files time whole lines. Share the line's time between its words by length, at no slower
 * than a natural pace, so the words light up roughly as they're sung.
 */
export function wordTimes(text: string, start: number, end: number): Word[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const weight = words.map((w) => 2 + w.replace(/[^\p{L}\p{N}]/gu, "").length);
  const total = weight.reduce((a, b) => a + b, 0);
  const span = Math.min(end - start, total * 0.13);
  let at = start;
  return words.map((word, i) => {
    const t0 = at;
    at += (weight[i] / total) * span;
    return { word, t0, t1: at };
  });
}

/** Counts how many times the crowd has had this drop back. Each time the run-up is shorter and it hits harder. */
export class Encore {
  private drop: number | null = null;
  private times = 0;
  levelFor(plan: { drop: number }): number { return plan.drop === this.drop ? this.times : 0; }
  took(plan: { drop: number }): number {
    this.times = this.levelFor(plan) + 1;
    this.drop = plan.drop;
    return this.times;
  }
  reset(): void { this.drop = null; this.times = 0; }
}
