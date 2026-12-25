/** Where a song's creative direction comes from: written by hand (a pack), or worked out from the recording. Pure. */
import type { ShowScript } from "../festival/analysis/analyze";
import { hash, measureEnergy } from "./compile";
import { CONCEPTS, FX, LIVE_LOOKS, rng, SCREENS, SKIES, type CameraStyle, type ConceptId, type DanceStyle, type FxId, type LightStyle, type ScreenId, type SkyId, type Treatment } from "./plan";

const LIGHT_STYLES: LightStyle[] = ["hard", "silk", "cage", "backlit", "search", "fire"];
const CAMERA_STYLES: CameraStyle[] = ["broadcast", "handheld", "fans", "cinema", "surveillance"];
const DANCE_STYLES: DanceStyle[] = ["rage", "ritual", "glide", "machine", "float", "none"];

/** Same song, however the file was tagged: no brackets, no "feat.", first artist only. */
export function songKey(title: string, artist: string): string {
  const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[([{][^)\]}]*[)\]}]/g, " ").replace(/\b(feat|ft|featuring)\b.*$/u, " ").replace(/[^\p{L}\p{N}?!]+/gu, " ").trim();
  return `${plain(title) || title.toLowerCase().trim()}|${plain(artist.split(/\s*(?:,|&|\bfeat\b|\bx\b)\s*/i)[0])}`;
}

export type Pack = Record<string, Treatment>;
export function matchTreatment(pack: Pack, title: string, artist: string): Treatment | null { return pack[songKey(title, artist)] ?? null; }

const SOFT = { sky: ["stars", "nebula", "aurora", "dawn", "galaxy"], big: ["clouds", "chrome", "moire", "warp", "melt"], calm: ["clouds", "melt", "cells", "cover"], ideas: ["ascension", "afterworld", "void", "infinite", "rebirth"], light: ["silk", "backlit", "search"], dance: ["float", "glide", "none"], fx: ["trails", "melt", "none"] } as const;
const HARD = { sky: ["hole", "storm", "ember", "nebula", "galaxy", "night"], big: ["petals", "whirlpool", "frames", "zigzag", "kaleido", "eye", "fire", "hole"], calm: ["static", "rain", "grid", "cells", "moire", "zigzag"], ideas: ["portal", "earthquake", "ritual", "collapse", "giant", "rebirth", "infinite"], light: ["hard", "cage", "fire", "search", "backlit"], dance: ["rage", "machine", "ritual"], fx: ["trails", "kaleido", "glitch", "vhs", "thermal", "fisheye"] } as const;

const FIRST = ["Glass", "Iron", "Violet", "Drowned", "Paper", "Neon", "Salt", "Hollow", "Velvet", "Static", "Copper", "Ghost", "Chrome", "Burning", "Midnight", "Plastic"];
const SECOND: Record<SkyId, string[]> = {
  night: ["Car Park", "Rooftop", "Motorway"], stars: ["Observatory", "Desert", "Field"], nebula: ["Garden", "Bloom", "Reef"], galaxy: ["Carousel", "Wheel", "Spiral"], hole: ["Drain", "Eclipse", "Well"],
  aurora: ["Curtain", "Glacier", "Harbour"], storm: ["Tower", "Coast", "Antenna"], ember: ["Foundry", "Temple", "Furnace"], dawn: ["Platform", "Balcony", "Shore"], empty: ["Room", "Corridor", "Basement"],
};

/** From the recording, or from a number 1..10 when nothing has been heard yet. */
export function autoTreatment(key: string, s: ShowScript | number): Treatment {
  const r = rng(hash(key)), e = typeof s === "number" ? s : measureEnergy(s), W = e >= 5.5 ? HARD : SOFT;
  const one = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)];
  const sky = one<SkyId>(W.sky), h = r() * 360, gap = one([28, 150, 180, 210, 90]);
  const big = one<ScreenId>(W.big), calm = one<ScreenId>((W.calm as readonly ScreenId[]).filter((x) => x !== big));
  const ideas: ConceptId[] = [];
  while (ideas.length < (e >= 7 ? 3 : 2)) { const c = one<ConceptId>(W.ideas); if (!ideas.includes(c)) ideas.push(c); }
  const universe = `${one(FIRST)} ${one(SECOND[sky])}`;
  return {
    universe, logline: `${universe}: worked out from the recording, ${e >= 7 ? "loud and close" : e >= 5 ? "steady, with room to rise" : "slow and wide"}.`,
    palette: [hsl(h, 85, 58), hsl(h + gap, 90, 60), hsl(h + gap / 2, 70, 82)],
    sky, screens: [calm, big, one<ScreenId>(["cover", "clouds", "static", "warp"])], live: one(LIVE_LOOKS),
    light: one<LightStyle>(W.light), camera: one(CAMERA_STYLES), dance: one<DanceStyle>(W.dance), fx: one<FxId>(W.fx), concepts: ideas, by: "auto",
  };
}

function hsl(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
  return `#${f(0)}${f(8)}${f(4)}`;
}

// ------------------------------------------------------------------ packs

/** Is this a treatment the festival can play? Packs are files from outside, so nothing in them is taken on trust. */
export function isTreatment(x: unknown): x is Treatment {
  if (!x || typeof x !== "object") return false;
  const t = x as Record<string, unknown>;
  const text = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max;
  const of = (v: unknown, list: readonly string[]) => typeof v === "string" && list.includes(v);
  const list = (v: unknown, n: [number, number], ok: (y: unknown) => boolean) => Array.isArray(v) && v.length >= n[0] && v.length <= n[1] && v.every(ok);
  return text(t.universe, 80) && text(t.logline, 400)
    && list(t.palette, [3, 3], (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c))
    && of(t.sky, SKIES) && list(t.screens, [3, 3], (v) => of(v, SCREENS)) && of(t.live, LIVE_LOOKS)
    && of(t.light, LIGHT_STYLES) && of(t.camera, CAMERA_STYLES) && of(t.dance, DANCE_STYLES) && of(t.fx, FX)
    && list(t.concepts, [1, 3], (v) => of(v, CONCEPTS))
    && (t.energy === undefined || (typeof t.energy === "number" && t.energy >= 1 && t.energy <= 10));
}

export function readPack(json: string): { songs: Pack; skipped: string[] } {
  const d = JSON.parse(json) as { festi?: unknown; songs?: unknown };
  if (d?.festi !== "shows" || !d.songs || typeof d.songs !== "object") throw new Error("That isn't a Festi show file.");
  const songs: Pack = {}, skipped: string[] = [];
  for (const [k, v] of Object.entries(d.songs)) if (isTreatment(v)) songs[k] = v; else skipped.push(k);
  return { songs, skipped };
}
export const writePack = (songs: Pack): string => JSON.stringify({ festi: "shows", v: 1, songs }, null, 2);
