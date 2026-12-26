/** The black hole that opens over the stage: how hard it pulls and how big it has got, second by second. Pure; psyche.ts draws it. */
export interface Hole { /** 0..1 how far the picture is pulled in. */ pull: number; /** 0..1 its own size: 1 is the whole picture gone. */ size: number; /** 0..1 how far the next world has burst back out. */ out: number; on: boolean }

/** Seconds the new world takes to come back out. */
export const OPEN = 1.1;
const ease = (a: number, b: number, v: number) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };

/** `t` seconds after it opened, when everything has to be inside it after `fall` seconds: the beat the drop lands on. */
export function swallow(t: number, fall: number): Hole {
  if (t < 0 || fall <= 0 || t >= fall + OPEN) return { pull: 0, size: 0, out: t >= fall && fall > 0 ? 1 : 0, on: false };
  const u = t / fall;
  if (u < 1) return { pull: u * u, size: 0.10 * ease(0, 0.3, u) + 0.90 * ease(0.8, 1, u) ** 1.5, out: 0, on: true };
  const k = (t - fall) / OPEN;
  return { pull: 0, size: 0, out: 1 - (1 - k) * (1 - k), on: true };
}
