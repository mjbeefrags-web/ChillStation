/** Lab only: put a song's show at any moment, without sound and without waiting for it. */
import { compileShow } from "../show/compile";
import type { ShowPart } from "../show/album";
import { ShowRunner } from "../show/runner";
import { autoTreatment, songKey } from "../show/treatment";
import type { Treatment } from "../show/plan";
import type { ShowScript } from "./analysis/analyze";
import type { Festival } from "./festival";
import { SilentSong } from "./silent";

/** `?song=1`: the saved analysis of library song 1, with its own treatment if it has one. */
export async function openSong(fest: Festival, id: string, over: Partial<Treatment> = {}, part: ShowPart | undefined = undefined): Promise<SilentSong> {
  const script = (await (await fetch(`/api/v1/shows/${id}`)).json()) as ShowScript;
  const [track] = (await (await fetch(`/api/v1/tracks?ids=${id}`)).json()) as { title: string; artist: string; album?: string; album_id: number; track_number: number }[];
  const saved = await fetch(`/api/v1/shows/${id}/plan`).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { treatment?: Treatment } | null;
  const key = songKey(track.title, track.artist), treatment = { ...(saved?.treatment ?? autoTreatment(key, script)), ...over };
  fest.play(new ShowRunner(compileShow({ key, title: track.title, artist: track.artist }, script, treatment, { act: part === "open" ? 1 : part === "close" ? 7 : 5, night: 0, slot: track.album_id * 7 + track.track_number - 1, show: part === undefined ? null : { part, no: track.track_number, of: 17 } })));
  fest.setWorld("show");
  fest.setAlbum(track.album);
  return new SilentSong(track.title, script);
}

/** Jump to `t` and let the show settle there for `run` seconds. */
export function settle(fest: Festival, song: SilentSong, t: number, run = 1.5, dt = 1 / 30): string {
  song.t = Math.max(0, t - run); song.playing = true;
  for (let k = 0; k < run; k += dt) fest.update(song.update(dt));
  song.playing = false;
  fest.update(song.update(0.001));
  return `${song.t.toFixed(2)} ${Object.values(fest.now.state).map((c) => `${c!.lane}=${c!.kind}`).join(" ")} | ${fest.now.active.map((a) => a.cue.kind).join(",")} | ${fest.onAir}`;
}
