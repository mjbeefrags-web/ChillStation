/**
 * What a show is made of. One engine plays every song; everything that makes a song its own world lives in
 * data: a Treatment (the creative direction, written by hand or generated) and a ShowPlan (timed cues,
 * compiled from the treatment and the song's own analysis). Pure types, no three.js.
 */
import type { SectionLabel } from "../festival/analysis/analyze";
import type { ShowPart } from "./album";
import type { Steps } from "./steps";

export const PLAN_VERSION = 1;

/** The ten big ideas. A song gets three at most. */
export const CONCEPTS = ["portal", "earthquake", "ascension", "void", "ritual", "collapse", "rebirth", "infinite", "giant", "afterworld"] as const;
export type ConceptId = (typeof CONCEPTS)[number];

/** What is overhead. */
export const SKIES = ["night", "stars", "nebula", "galaxy", "hole", "aurora", "storm", "ember", "dawn", "empty"] as const;
export type SkyId = (typeof SKIES)[number];

/** What runs on the screens. The order is the shader's mode number. */
export const SCREENS = ["petals", "whirlpool", "frames", "zigzag", "clouds", "kaleido", "melt", "chrome", "eye", "warp", "grid", "rain", "cells", "moire", "fire", "hole", "live", "cover", "static"] as const;
export type ScreenId = (typeof SCREENS)[number];

/** How the live camera feed is graded before it goes on the screens. */
export const LIVE_LOOKS = ["clean", "thermal", "vhs", "threshold", "chrome"] as const;
export type LiveLook = (typeof LIVE_LOOKS)[number];

export const LIGHTS = ["dark", "low", "wash", "single", "sweep", "fan", "converge", "chase", "silhouette", "pulse", "cage", "search", "halo"] as const;
export type LightId = (typeof LIGHTS)[number];

export const SHOTS = ["foh", "long", "pit", "rail", "crowd", "wide", "side", "stage", "behind", "jib", "cable", "drone", "heli", "fisheye", "phone", "dancer", "orbit", "truss", "faces", "close", "soar", "flyover", "reveal", "skim", "swoop", "mosh", "flares", "toys", "surfcam", "crew"] as const;
export type ShotId = (typeof SHOTS)[number];

/** What each angle is called where people choose one. */
export const SHOT_NAME: Record<ShotId, string> = {
  foh: "Front of house", long: "Long lens", pit: "Pit", rail: "Barrier", crowd: "In the crowd", wide: "Back of the field", side: "Wings", stage: "On stage, handheld",
  behind: "Behind the performer", jib: "Crane", cable: "Cable cam", drone: "Drone", heli: "Helicopter", fisheye: "Fisheye", phone: "Somebody's phone", dancer: "With the dancers", orbit: "Orbit", truss: "Up in the lights", faces: "The front row", close: "Close-up",
  soar: "Up with the performer", flyover: "Drone over the crowd", reveal: "Drone pulling away", skim: "Drone skimming the hands", swoop: "Drone diving in", mosh: "Edge of the mosh pit", flares: "Flares", toys: "What they brought", surfcam: "Crowd surfer's view", crew: "With one crew",
};

export const MOVES = ["still", "bounce", "stomp", "headbang", "wave", "reach", "robot", "circle", "jump", "float", "kneel", "march", "push",
  "lasso", "mill", "box", "kick", "glide", "shake", "bow", "crawl", "lock", "roof", "slam", "spin", "tide", "pump", "skank", "wings", "climb", "tilt"] as const;
export type MoveId = (typeof MOVES)[number];
export const FORMATIONS = ["off", "line", "wedge", "columns", "ring", "scatter", "runway", "altar", "crews"] as const;
export type FormationId = (typeof FORMATIONS)[number];

export const FX = ["none", "trails", "kaleido", "melt", "glitch", "vhs", "thermal", "fisheye", "tunnel", "blackhole"] as const;
export type FxId = (typeof FX)[number];

export type LightStyle = "hard" | "silk" | "cage" | "backlit" | "search" | "fire";
export type CameraStyle = "broadcast" | "handheld" | "fans" | "cinema" | "surveillance";
export type DanceStyle = "rage" | "ritual" | "glide" | "machine" | "float" | "none";

/** The creative direction for one song. */
export interface Treatment {
  /** The name of its world. */
  universe: string;
  /** What this show says, in a sentence. */
  logline: string;
  /** Stage light: main, accent, highlight (hex). */
  palette: [string, string, string];
  sky: SkyId;
  /** Screens for the verses, the big parts and the quiet parts. */
  screens: [ScreenId, ScreenId, ScreenId];
  live: LiveLook;
  light: LightStyle;
  camera: CameraStyle;
  dance: DanceStyle;
  /** The one screen-wide effect this song is allowed. */
  fx: FxId;
  /** In order of appearance: the song's drops use them one after another. 1 to 3. */
  concepts: ConceptId[];
  /** 1..10. Left out: measured from the recording. */
  energy?: number;
  /** Written by a person or by the generator. */
  by?: "hand" | "auto";
}

export const LANES = ["light", "laser", "screen", "sky", "stage", "pyro", "camera", "crowd", "dancers", "fx", "sound", "wild", "mood"] as const;
export type Lane = (typeof LANES)[number];

export interface Cue {
  id: string;
  lane: Lane;
  /** Seconds into the song. */
  t: number;
  dur: number;
  /** What happens: a LightId on the light lane, a ShotId on the camera lane, a ConceptId on the stage lane… */
  kind: string;
  /** 0..1 how hard. */
  level: number;
  /** Why it is here. A cue without a reason doesn't belong in the show. */
  why: string;
}

export interface PlanSection { start: number; end: number; label: SectionLabel; energy: number; /** 0..1 after the act's ceiling. */ intensity: number; bars: number }

export interface ShowPlan {
  v: number;
  key: string;
  title: string;
  artist: string;
  duration: number;
  bpm: number;
  /** 1..10 */
  energy: number;
  /** 1..7: where in the night it sits. */
  act: number;
  treatment: Treatment;
  sections: PlanSection[];
  drops: { t: number; strength: number; concept: ConceptId | null }[];
  cues: Cue[];
  /** The moves this song has to itself. */
  steps: Steps;
  /** Where it comes in an album played as one show. null: it is just being played. */
  show: InShow | null;
}
export interface InShow { part: ShowPart; no: number; of: number }

/** Lanes where a cue is a state that lasts until the next one. On the others a cue is an event. */
export const STATE_LANES: ReadonlySet<Lane> = new Set<Lane>(["light", "laser", "screen", "sky", "camera", "dancers", "crowd", "mood"]);

/** Small deterministic random: same seed, same show. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
