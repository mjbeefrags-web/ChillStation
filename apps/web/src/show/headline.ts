/** A concert out of a library: which songs make the cut, and in what order. Pure. */
import { arrange, type Rated } from "./acts";
import { songKey } from "./treatment";

export interface Candidate extends Rated { title: string; artist: string; lufs: number; is8d: boolean }

/** About an hour and a quarter, which is what a headline slot is. */
export const HEADLINE = 21;
/** Quieter than this there is nothing on the recording to play a show to. */
const SILENT = -40;

export function headline<T extends Candidate>(songs: readonly T[], size = HEADLINE): { song: T; act: number }[] {
  const once = new Map<string, T>();
  for (const s of songs) {
    if (s.lufs < SILENT) continue;
    const key = songKey(s.title, s.artist), had = once.get(key);
    if (!had || (had.is8d && !s.is8d)) once.set(key, s);
  }
  // evenly from the softest to the hardest: the quiet acts need songs as much as the peak does
  const all = [...once.values()].sort((a, b) => a.energy - b.energy);
  const n = Math.min(size, all.length);
  const picked = n === all.length ? all : Array.from({ length: n }, (_, i) => all[Math.round((i * (all.length - 1)) / Math.max(1, n - 1))]);
  return arrange(picked);
}
