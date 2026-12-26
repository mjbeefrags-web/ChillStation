/** The moves that belong to one song: something nobody else on the album does. Pure. */
import { JUMPS, type JumpId } from "../festival/jumps";
import type { MoveId } from "./plan";

/** One for every song. In an order where neighbours on a record look nothing like each other. */
export const SIGNATURES = ["lasso", "wings", "box", "spin", "crawl", "tide", "kick", "lock", "mill", "bow", "skank", "glide", "slam", "roof", "tilt", "pump", "climb", "shake"] as const satisfies readonly MoveId[];
/** What the crews answer it with. */
const SECONDS = ["stomp", "jump", "march", "headbang", "push", "robot", "circle", "bounce"] as const satisfies readonly MoveId[];
/** What it turns into when the song opens up. */
const SOFT = ["wings", "tide", "wave", "bow", "float", "climb", "reach", "glide", "roof"] as const satisfies readonly MoveId[];
/** The song's gesture, that everybody in the field knows. */
const GESTURES = ["c.chop", "c.clap", "c.fist", "c.cheer", "c.point", "c.jump2", "c.sway"] as const;

export interface Steps { signature: MoveId; second: MoveId; soft: MoveId; /** What the crowd does to this one. */ crowd: string; /** How people leave the stage in it. */ jump: JumpId }

export function stepsFor(slot: number): Steps {
  const n = SIGNATURES.length, k = ((slot % (n * SECONDS.length)) + n * SECONDS.length) % (n * SECONDS.length), signature = SIGNATURES[k % n], soft = SOFT.filter((m) => m !== signature);
  return { signature, second: SECONDS[(k + Math.floor(k / n) * 3) % SECONDS.length], soft: soft[(k * 5) % soft.length], crowd: GESTURES[(k * 3) % GESTURES.length], jump: JUMPS[(k * 2) % JUMPS.length] };
}

/** Song id to slot. Songs on one record count up from wherever that record starts, so none of them share a move. */
export function slotsOf(songs: readonly { id: number; album_id: number; track_number: number }[]): Map<number, number> {
  const albums = new Map<number, { id: number; track_number: number }[]>();
  for (const s of songs) { const a = albums.get(s.album_id); if (a) a.push(s); else albums.set(s.album_id, [s]); }
  const out = new Map<number, number>();
  for (const [album, list] of albums) list.sort((a, b) => a.track_number - b.track_number || a.id - b.id).forEach((s, i) => out.set(s.id, album * 7 + i));
  return out;
}
