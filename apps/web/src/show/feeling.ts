/**
 * How it feels, bar by bar: rage, euphoria, or both at once. The best moments at a rage show are where one
 * turns into the other, so this finds that point in the song and builds the drop round it. Pure.
 */
import type { SectionLabel, ShowScript } from "../festival/analysis/analyze";

export const FEELINGS = ["calm", "rage", "euphoria", "both"] as const;
export type Feeling = (typeof FEELINGS)[number];

/** Artists whose songs live on the switch between the two: theirs go back and forth more. */
const WEAVE = new Set(["travis scott"]);
export const weaves = (artist: string): boolean => WEAVE.has(artist.toLowerCase().split(/\s*(?:,|&|\bfeat\b|\bft\b|\bx\b)\s*/)[0].trim());

/** How open a stretch of the song sounds: voice and highs against the bass. */
function open(s: ShowScript, from: number, to: number): number {
  const { fps, vocal, treble, bass } = s.env, a = Math.max(0, Math.round(from * fps)), b = Math.min(vocal.length, Math.round(to * fps)); if (b <= a) return 0;
  let n = 0; for (let i = a; i < b; i++) n += (vocal[i] + (treble[i] ?? 0)) / 2 - (bass[i] ?? 0); return n / (b - a) / 255;
}
/** The bar of a drop where it opens up. Half way, unless the song says otherwise. */
export function turnBar(s: ShowScript, at: (bar: number) => number, bars: number): number {
  const half = bars >= 16 ? 8 : 4; let best = half, most = 0.05;
  for (let b = 4; b <= Math.min(16, bars - 4); b += 4) { const step = open(s, at(b), at(b + 4)) - open(s, at(b - 4), at(b)); if (step > most) { most = step; best = b; } }
  return best;
}

export interface Part { label: SectionLabel; bars: number; /** The bar it opens up. */ turn: number; /** The performer goes up on the first beat. */ flies: boolean; weave: boolean; loud: boolean; /** The same part has just been played. */ again: boolean }
export function feelings(p: Part): { bar: number; kind: Feeling }[] {
  const plan: [number, Feeling][] = [], { bars } = p;
  if (p.label === "drop") {
    if (p.flies) { plan.push([0, "euphoria"], [8, "both"]); if (p.weave) plan.push([16, "rage"], [20, "euphoria"], [28, "both"]); }
    else if (bars < 8) plan.push([0, "rage"]);
    else if (bars < 12) plan.push([0, "rage"], [Math.min(p.turn, bars - 4), "both"]);
    else {
      const t = Math.min(p.turn, bars - 8 > 3 ? bars - 8 : 4), hold = p.weave && bars < 24 ? 4 : 8;
      plan.push([0, "rage"], [t, "euphoria"], [t + hold, "both"]); if (p.weave) plan.push([t + hold + 8, "rage"], [t + hold + 12, "euphoria"], [t + hold + 20, "both"]);
    }
  } else if (p.label === "chorus") { if (p.weave && bars >= 8) plan.push([0, "euphoria"], [4, "both"]); else plan.push([0, p.weave || (p.again && p.loud) ? "both" : "euphoria"]); }
  else if (p.label === "verse" && p.weave && p.loud && bars >= 8) plan.push([0, "calm"], [Math.floor(bars / 8) * 4, "rage"]);
  else plan.push([0, "calm"]);
  const out: { bar: number; kind: Feeling }[] = [];
  for (const [bar, kind] of plan) if (bar === 0 || (bar < bars && kind !== out.at(-1)!.kind)) out.push({ bar, kind });
  return out;
}
