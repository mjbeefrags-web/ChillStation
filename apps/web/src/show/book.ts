/** The show book: what a person has decided about each song's show, and how that becomes a show file. Pure. */
import type { ShowScript } from "../festival/analysis/analyze";
import { compileShow, measureEnergy, type Song } from "./compile";
import type { InShow, ShowPlan, Treatment } from "./plan";
import { autoTreatment, isTreatment, matchTreatment, type Pack } from "./treatment";

export interface Edit {
  v: 1;
  treatment?: Treatment;
  /** 1..7 */
  act?: number;
  /** Cues switched off for good. */
  off?: string[];
}

export function isEdit(x: unknown): x is Edit {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const e = x as Record<string, unknown>;
  return e.v === 1
    && (e.treatment === undefined || isTreatment(e.treatment))
    && (e.act === undefined || (Number.isInteger(e.act) && (e.act as number) >= 1 && (e.act as number) <= 7))
    && (e.off === undefined || (Array.isArray(e.off) && e.off.length <= 2000 && e.off.every((c) => typeof c === "string")));
}

/** Where in the night a song belongs when it is simply played, outside a running order. */
export function actFor(energy: number): number {
  return energy < 4.6 ? 4 : energy < 6 ? 6 : energy < 7.4 ? 3 : energy < 8.8 ? 2 : 5;
}

export function buildShow(song: Song, script: ShowScript, edit: Edit | null, o: { night: number; act?: number; slot?: number; show?: InShow | null }): ShowPlan {
  const treatment = edit?.treatment ?? autoTreatment(song.key, script);
  const act = edit?.act ?? o.act ?? actFor(treatment.energy ?? measureEnergy(script));
  return compileShow(song, script, treatment, { act, night: o.night, slot: o.slot, show: o.show });
}

export function matchPack<S extends { title: string; artist: string }>(pack: Pack, songs: readonly S[]): { song: S; treatment: Treatment }[] {
  return songs.flatMap((song) => { const treatment = matchTreatment(pack, song.title, song.artist); return treatment ? [{ song, treatment }] : []; });
}
