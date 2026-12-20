/** Festival settings (saved per device) and the one live Festival instance, for the FX pads. */
import { create } from "zustand";
import type { Cue, Festival, Quality } from "./festival";

/** Kept in sync with WORLDS in festival.ts (this file must not import three.js). */
export const WORLD_NAMES = ["Main Stage", "Neon Rave", "Inferno", "Ice Palace", "Sunset"];

/** Open the full-screen player straight on the Festival view. */
export function openFestival(open: () => void): void {
  localStorage.setItem("chill.stage", "festival");
  open();
}

export type FestivalMode = "ambient" | "off";
export type FestivalQuality = Quality | "auto";

interface Prefs {
  mode: FestivalMode;
  quality: FestivalQuality;
  world: string; // "album" = colours from the cover, or a name from WORLDS
  photosafe: boolean;
  lyrics: boolean; // the floating lyric hologram in the Festival view
  surreal: boolean; // portals to other worlds on drops, the giant performer, bullet-time
}

interface FestivalState extends Prefs {
  /** true while the full-screen player shows the Festival view. */
  full: boolean;
  set(p: Partial<Prefs>): void;
  setFull(full: boolean): void;
}

const KEY = "chill.festival";
const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isPhone = typeof matchMedia !== "undefined" && (matchMedia("(max-width: 767px)").matches || matchMedia("(pointer: coarse)").matches);

function load(): Prefs {
  const base: Prefs = { mode: reduced ? "off" : "ambient", quality: "auto", world: "album", photosafe: true, lyrics: true, surreal: true };
  try {
    return { ...base, ...(JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<Prefs>) };
  } catch {
    return base;
  }
}

export const useFestival = create<FestivalState>((set, get) => ({
  ...load(),
  full: false,
  set(p) {
    set(p);
    const { mode, quality, world, photosafe, lyrics, surreal } = get();
    localStorage.setItem(KEY, JSON.stringify({ mode, quality, world, photosafe, lyrics, surreal }));
  },
  setFull(full) { set({ full }); },
}));

/** "auto" quality: modest behind the app on a phone, richer on a computer. */
export function resolveQuality(q: FestivalQuality): Quality {
  if (q !== "auto") return q;
  if (isPhone) return "low";
  const cores = navigator.hardwareConcurrency || 4;
  return cores >= 8 ? "high" : "medium";
}

let active: Festival | null = null;
export function setActiveFestival(f: Festival | null): void {
  active = f;
  // console handle for checking camera shots: chillShot("pit")
  (window as unknown as { chillShot: (s: string) => void }).chillShot = (s) => active?.setShot(s as never);
}
/** Fire an effect on the running show (FX pads). */
export function fireCue(cue: Cue): void { active?.cue(cue); }

/** WebGL available? (Otherwise the CSS aura stays.) */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
