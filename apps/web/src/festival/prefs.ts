/** Festival settings (saved per device) and the one live Festival instance, for the FX pads. */
import { create } from "zustand";
import type { Cue, Feel, Festival, Quality, Ride } from "./festival";
import { Encore } from "./setlist";
import type { ShowSource } from "./types";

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
  ride: Ride; // stand in the pit, get carried over it, or watch from the cameras
  haptics: boolean; // the phone thumps with the show
}

interface FestivalState extends Prefs {
  /** true while the full-screen player shows the Festival view. */
  full: boolean;
  set(p: Partial<Prefs>): void;
  setFull(full: boolean): void;
}

const KEY = "chill.festival";
export const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isPhone = typeof matchMedia !== "undefined" && (matchMedia("(max-width: 767px)").matches || matchMedia("(pointer: coarse)").matches);

function load(): Prefs {
  const base: Prefs = { mode: reduced ? "off" : "ambient", quality: "auto", world: "album", photosafe: true, lyrics: true, surreal: true, ride: reduced ? "watch" : "pit", haptics: true };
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
    const { mode, quality, world, photosafe, lyrics, surreal, ride, haptics } = get();
    localStorage.setItem(KEY, JSON.stringify({ mode, quality, world, photosafe, lyrics, surreal, ride, haptics }));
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
let playing: ShowSource | null = null;
const encore = new Encore();
export const activeFestival = (): Festival | null => active;

export function setActiveFestival(f: Festival | null, source: ShowSource | null = null): void {
  active = f;
  playing = source;
  encore.reset();
  if (f) f.onFeel = feel;
  // for checking a moment from the console: chillFest().setShot("pit")
  (window as unknown as { chillFest: () => Festival | null }).chillFest = activeFestival;
}

/** A new song: its own running order, and nobody has asked for anything back yet. */
export function newSong(seed: number): void {
  encore.reset();
  active?.newSong(seed);
}

/** Is there a drop behind us worth hearing again? */
export function canRunBack(): boolean { return !!playing?.runBack?.(0); }

/** Take the song back to just before the last drop, on the bar line. Returns how many times it's been asked for. */
export function runItBack(): number {
  const last = playing?.runBack?.(0);
  if (!last) return 0;
  const plan = playing!.runBack!(encore.levelFor(last))!;
  playing!.jump!(plan);
  const times = encore.took(plan);
  if (active) active.level = times;
  return times;
}

const THUMP: Record<Feel, number | number[]> = { land: 12, hit: 28, fall: [60, 30, 40], drop: [40, 30, 90], slam: [30, 20, 140] };
function feel(f: Feel): void {
  const s = useFestival.getState();
  if (s.full && s.haptics && !reduced) navigator.vibrate?.(THUMP[f]);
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
