/** The night as a whole: seven acts, and which song belongs in which. Pure. */

export interface Act { n: number; name: string; what: string; /** 0..1: as far as the rig may go. */ ceiling: number; share: number }
export const ACTS: Act[] = [
  { n: 1, name: "Arrival", what: "Mystery. Few lights, long shots, nobody is shown everything yet.", ceiling: 0.66, share: 0.12 },
  { n: 2, name: "First explosion", what: "The rig opens for the first time and the crowd finds out what it can do.", ceiling: 0.9, share: 0.15 },
  { n: 3, name: "Relentless", what: "One after another, no gaps, beat to beat.", ceiling: 0.93, share: 0.22 },
  { n: 4, name: "Intermission", what: "Dark and slow. The ears and the legs get a rest so the peak means something.", ceiling: 0.55, share: 0.14 },
  { n: 5, name: "Second explosion", what: "The peak. Everything held back until now is allowed.", ceiling: 1, share: 0.17 },
  { n: 6, name: "Release", what: "Hands down, lights up in the crowd, sung rather than shouted.", ceiling: 0.76, share: 0.1 },
  { n: 7, name: "Destruction and rebirth", what: "It all comes down, and what is left is morning.", ceiling: 1, share: 0.1 },
];

export const ceiling = (act: number): number => (ACTS[act - 1] ?? ACTS[1]).ceiling;

export interface Rated { energy: number; bpm: number }

/**
 * Put songs in an order that breathes: medium songs open, hard ones hit twice, soft ones sit in the
 * intermission and the release, and the very hardest closes. Neighbours inside an act sit close in tempo.
 */
export function arrange<T extends Rated>(songs: readonly T[]): { song: T; act: number }[] {
  if (!songs.length) return [];
  const pool = [...songs].sort((a, b) => a.energy - b.energy || a.bpm - b.bpm);
  const size = shares(pool.length);
  const take = (act: number, from: (left: T[]) => number): T[] => Array.from({ length: size[act - 1] }, () => pool.splice(from(pool), 1)[0]);
  // the loudest songs are spoken for first, then the softest, and what is left fills the middle
  const acts: T[][] = [];
  const top = (l: T[]) => l.length - 1, soft = () => 0, mid = (l: T[]) => Math.floor(l.length / 2);
  acts[7] = take(7, top); acts[5] = take(5, top);
  acts[4] = take(4, soft); acts[6] = take(6, soft); acts[1] = take(1, soft);
  acts[2] = take(2, mid); acts[3] = take(3, mid);
  acts[1].sort((a, b) => a.energy - b.energy);
  for (const a of [2, 3, 5]) acts[a] = chain(acts[a]);
  acts[4].sort((a, b) => b.energy - a.energy);
  acts[6].sort((a, b) => b.energy - a.energy);
  acts[7].sort((a, b) => a.energy - b.energy);
  return acts.flatMap((list, act) => (list ?? []).map((song) => ({ song, act })));
}

/** How many songs each act gets. Short sets keep the acts that matter most. */
function shares(n: number): number[] {
  if (n < 7) { const keep = [2, 5, 1, 4, 6, 7].slice(0, n); return ACTS.map((a) => (keep.includes(a.n) ? 1 : 0)); }
  const out = ACTS.map((a) => Math.max(1, Math.floor(a.share * n)));
  const order = [2, 4, 1, 0, 3, 5, 6];
  for (let i = 0, left = n - out.reduce((a, b) => a + b, 0); left !== 0; i++) {
    const k = order[i % 7];
    if (left > 0) { out[k]++; left--; } else if (out[k] > 1) { out[k]--; left++; }
  }
  return out;
}

/** Nearest tempo next, so one song can run into another. */
function chain<T extends Rated>(songs: T[]): T[] {
  const left = [...songs].sort((a, b) => a.bpm - b.bpm), out: T[] = [];
  while (left.length) {
    const last = out.at(-1);
    let k = 0;
    if (last) left.forEach((s, i) => { if (tempoGap(last.bpm, s.bpm) < tempoGap(last.bpm, left[k].bpm)) k = i; });
    out.push(left.splice(k, 1)[0]);
  }
  return out;
}

/** How far apart two tempos feel, 0..: half and double time count as the same. */
export function tempoGap(a: number, b: number): number {
  return Math.min(...[0.5, 1, 2].map((k) => Math.abs(a / (b * k) - 1)));
}
