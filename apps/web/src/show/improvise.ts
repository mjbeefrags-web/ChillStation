/** No analysis for this song yet (a preview, or the first seconds): work the rig from what is being heard. Pure. */
import type { Section } from "../festival/types";
import { CONCEPT } from "./concepts";
import { CROWD, DANCE, LIGHT } from "./compile";
import type { Cue, Lane, ShotId, Treatment } from "./plan";
import type { Frame } from "./runner";

export interface Heard { section: Section; sectionBar: number; sectionBars: number; beat: number; /** First frame of this part. */ start: boolean; /** Drops before this one. */ drops: number }

const CUTS: ShotId[] = ["foh", "pit", "long", "behind", "jib", "crowd", "stage", "heli", "cable", "side", "fisheye", "drone", "orbit", "phone", "wide", "truss", "rail", "faces", "swoop", "flares", "crew", "flyover", "toys", "close", "skim", "mosh", "reveal", "surfcam"];

export function improvise(t: Treatment, h: Heard): Frame {
  const { section: s, sectionBar: b } = h, drop = s === "drop", quiet = s === "intro" || s === "break" || s === "outro";
  const dark = s === "build" && b >= h.sectionBars - 1 && h.beat % 4 >= 2;
  const level = drop ? 0.9 : s === "chorus" ? 0.75 : s === "build" ? 0.6 : quiet ? 0.35 : 0.5;
  const cue = (lane: Lane, kind: string, dur = 8, l = level): Cue => ({ id: `live-${lane}-${kind}-${lane === "camera" ? b : 0}`, lane, kind, t: 0, dur, level: l, why: "Played by ear: this song hasn't been analysed." });
  const every = drop ? 2 : s === "chorus" || s === "build" ? 4 : 8, cut = h.drops * 7 + Math.floor(b / every) + { intro: 0, verse: 3, chorus: 6, build: 9, drop: 12, break: 5, outro: 8 }[s];
  const idea = t.concepts[h.drops % t.concepts.length], c = CONCEPT[idea];
  const dance = DANCE[t.dance];
  const state: Frame["state"] = {
    light: cue("light", dark ? "dark" : drop ? LIGHT[t.light].drop[Math.floor(b / 4) % 4] : LIGHT[t.light][s]),
    laser: cue("laser", drop ? "burst" : s === "chorus" ? "sheet" : s === "build" && b > h.sectionBars / 2 ? "tunnel" : "off"),
    screen: cue("screen", drop || s === "chorus" ? (Math.floor(b / 8) % 2 ? "live" : t.screens[1]) : quiet ? t.screens[2] : t.screens[0]),
    sky: cue("sky", drop && c.sky ? c.sky : s === "intro" ? "night" : t.sky),
    camera: cue("camera", CUTS[cut % CUTS.length]),
    crowd: cue("crowd", s === "build" && b >= h.sectionBars - 1 ? "down" : drop && b >= 4 ? "pit" : CROWD[s][0]),
    dancers: cue("dancers", dance[s]),
  };
  const fired: Cue[] = [], active: Frame["active"] = [];
  if (drop && b < c.bars) active.push({ cue: cue("stage", idea, c.bars), u: b / c.bars });
  if (drop && b < 4 && t.fx !== "none") active.push({ cue: cue("fx", t.fx, 4), u: b / 4 });
  if (drop && h.start) { fired.push(cue("stage", idea, c.bars), cue("pyro", "co2")); if (!c.noFire) fired.push(cue("pyro", "flames")); if (h.drops === 2) fired.push(cue("pyro", "confetti")); }
  return { state, fired, active };
}
