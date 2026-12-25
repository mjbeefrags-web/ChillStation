/** The festival button's hint: a ring that fills as a drop comes up in the song, and bursts when it lands. Pure. */

/** Seconds before a drop that the ring starts filling. */
const LEAD = 16;
/** Seconds the burst lasts. */
const BURST = 1.4;

export interface DropHint {
  /** 0..1 how close the next drop is. */
  charge: number;
  /** A drop has just landed. */
  hit: boolean;
}

export function dropHint(drops: { t: number }[], t: number): DropHint {
  let next = Infinity, hit = false;
  for (const d of drops) {
    if (d.t > t) next = Math.min(next, d.t);
    else if (t - d.t < BURST) hit = true;
  }
  return { charge: Math.max(0, 1 - (next - t) / LEAD), hit };
}
