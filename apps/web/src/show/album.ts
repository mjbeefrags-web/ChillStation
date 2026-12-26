/** One album as one show: its own order, from a dark first song to everybody on the stage at the end. Pure. */
import type { InShow } from "./plan";

export type ShowPart = "open" | "close" | null;
export interface Slot { act: number; part: ShowPart }

export function albumShow(songs: readonly { energy: number }[]): Slot[] {
  const n = songs.length; if (!n) return []; if (n === 1) return [{ act: 5, part: "close" }];
  const inside = songs.map((s, i) => ({ e: s.energy, i })).slice(1, -1), sorted = songs.map((s) => s.energy).sort((a, b) => a - b), soft = Math.min(6.8, sorted[Math.floor(n * 0.25)]);
  const late = inside.filter((x) => x.i >= n * 0.4), peak = (late.length ? late : inside).reduce<{ e: number; i: number } | null>((a, b) => (!a || b.e > a.e ? b : a), null);
  return songs.map((s, i): Slot => {
    if (i === 0) return { act: 1, part: "open" };
    if (i === n - 1) return { act: 7, part: "close" };
    if (i === peak?.i) return { act: 5, part: null };
    if (s.energy < soft) return { act: i < (peak?.i ?? 0) ? 4 : 6, part: null };
    return { act: i < n / 3 ? 2 : 3, part: null };
  });
}

/** Not listened to yet: somewhere in the middle, until it has been. */
const UNHEARD = 6.4;
export interface AlbumNight { /** What the player calls the list it is playing from. */ url: string; title: string; songs: Record<string, InShow & { act: number }> }
/**
 * The running order so far. Songs that have begun keep the act they were given: `held` is how many, counting from the first.
 * `energy`: null for a song nobody has listened to yet.
 */
export function albumNight(url: string, title: string, songs: readonly { id: number; energy: number | null }[], held = 0, before: AlbumNight | null = null): AlbumNight {
  const slots = albumShow(songs.map((s) => ({ energy: s.energy ?? UNHEARD })));
  return { url, title, songs: Object.fromEntries(songs.map((s, i) => [s.id, i < held && before?.songs[s.id] ? before.songs[s.id] : { act: slots[i].act, part: slots[i].part, no: i + 1, of: songs.length }])) };
}
