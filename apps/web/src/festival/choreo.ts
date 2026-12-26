/** Who does which move, when, and where they stand while they do it. Pure, no three.js. */
import { deckAt, FIELD, type Guest, MARK } from "./body";
import { flight, JUMPS, WAYS } from "./jumps";
import { crewAt } from "./roam";
import type { Feeling } from "../show/feeling";
import type { FormationId } from "../show/plan";
import { SIGNATURES, type Steps } from "../show/steps";
import type { Section } from "./types";

const TAU = Math.PI * 2;
const noise = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

// ------------------------------------------------------------------ who does what (the moves themselves are animated in Blender: art/festival/moves.py)

/** What is in somebody's right hand during a move. The numbers are the materials in art/festival/people.py. */
export const HOLD: Record<string, number> = {
  "a.stand": 7, "a.rage": 7, "a.stomp": 7, "a.bang": 7, "a.jump": 7, "a.preach": 7, "a.lean": 7, "a.spread": 7, "a.conduct": 7, "a.low": 7, "a.walk": 7, "a.run": 7, "a.scream": 7,
  "a.march": 7, "a.fold": 7, "a.fling": 7, "a.strut": 7, "a.skip": 7, "a.sky": 7, "a.edge": 7, "a.singwalk": 7, "a.fly": 7, "a.surf": 7,
  ...Object.fromEntries(SIGNATURES.map((m) => [`a.${m}`, 7])),
  "c.flare": 19, "c.foam": 20, "c.hammer": 21, "c.flag": 22,
  "x.smoke": 9, "x.drink": 10, "x.line": 12, "x.needle": 13, "c.phone": 16,
};

/** What people in the crowd brought with them, and what they do with it. */
export const TOYS = ["c.flare", "c.foam", "c.hammer", "c.flag"] as const;
/** How many of the ones who brought something have it up in the air, by mood. */
export const TOYS_UP: Record<string, number> = { wait: 0.12, bounce: 0.45, hands: 0.75, rise: 0.65, jump: 1, pit: 0.85, lights: 0.2, reach: 0.5, bliss: 0.7, both: 1, down: 0 };

/** The crowd's moods. In each, eight kinds of people from the shyest to the keenest. */
export const CROWD_MOVES: Record<string, string[]> = {
  wait: ["c.idle", "c.idle", "c.nod", "c.idle", "c.phone", "c.nod", "c.idle", "c.nod"],
  bounce: ["c.idle", "c.nod", "c.nod", "c.bounce", "c.nod", "c.bounce", "c.fist", "c.bounce"],
  hands: ["c.nod", "c.phone", "c.clap", "c.sway", "c.chop", "c.fist", "c.cheer", "c.chop"],
  rise: ["c.nod", "c.clap", "c.bounce", "c.clap", "c.fist", "c.cheer", "c.clap", "c.fist"],
  jump: ["c.bounce", "c.chop", "c.jump2", "c.jump", "c.jump", "c.bang", "c.jump2", "c.jump"],
  pit: ["c.bounce", "c.fist", "c.jump", "c.jump2", "c.bang", "c.jump", "c.mosh", "c.jump2"],
  lights: ["c.idle", "c.phone", "c.sway", "c.phone", "c.sway", "c.phone", "c.phone", "c.sway"],
  reach: ["c.phone", "c.reach", "c.fist", "c.reach", "c.cheer", "c.reach", "c.reach", "c.cheer"],
  bliss: ["c.sway", "c.cheer", "c.sway", "c.cheer", "c.phone", "c.sway", "c.cheer", "c.sway"],
  both: ["c.sway", "c.cheer", "c.bang", "c.sway", "c.jump", "c.cheer", "c.mosh", "c.jump2"],
  down: ["c.low", "c.low", "c.low", "c.low", "c.low", "c.low", "c.low", "c.low"],
};

const LEAD: Record<Section, string[]> = {
  intro: ["a.stand", "a.spread", "a.stand", "a.low"],
  verse: ["a.preach", "a.strut", "a.lean", "a.preach", "a.fling", "a.strut", "a.preach", "a.low"],
  chorus: ["a.sky", "a.rage", "a.skip", "a.spread", "a.fling", "a.jump", "a.sky", "a.lean"],
  build: ["a.conduct", "a.conduct"],
  drop: ["a.march", "a.jump", "a.fold", "a.fists", "a.skip", "a.rage", "a.march", "a.scream", "a.stomp", "a.fold"],
  break: ["a.low", "a.stand", "a.spread", "a.stand"],
  outro: ["a.spread", "a.stand"],
};
/** What the performer does, eight beats at a time. Past a certain point in the night they stop being careful with themself. */
export function lead(section: Section, beat: number, rage: number, seed: number): string {
  const list = LEAD[section], k = Math.floor(beat / 8 + 1e-6), m = list[(((k + (section === "drop" ? 0 : seed)) % list.length) + list.length) % list.length];
  return m === "a.fists" && rage < 0.55 ? "a.lean" : m;
}

/** The same, for a song with moves of its own: its signature keeps coming back, hard when it is rage, and it softens when it opens. */
export function performs(section: Section, beat: number, rage: number, seed: number, s: Steps, feeling: Feeling): string {
  const k = Math.floor(beat / 8 + 1e-6), mine = `a.${s.signature}`, gentle = SIGNATURES.some((m) => m === s.soft) ? `a.${s.soft}` : "a.sky", at = (l: string[]) => l[k % l.length];
  if (feeling === "euphoria") return at(["a.sky", gentle, "a.spread", gentle]);
  if (feeling === "both") return at([mine, "a.sky", "a.march", gentle, mine, "a.scream"]);
  if (section === "drop") return at([mine, "a.march", mine, rage < 0.55 ? "a.fold" : "a.fists", mine, "a.jump", "a.fold"]);
  if (section === "chorus") return at([mine, "a.sky", mine, "a.skip"]);
  if (section === "verse" && k % 4 === 2) return mine;
  return lead(section, beat, rage, seed);
}

/** 18+ (Settings, off unless somebody turns it on): what goes on backstage, on stage. Where the performer does it, and for how many beats. */
export const VICE = [
  { move: "x.smoke", x: 0, z: 3, face: 0.2, beats: 16 }, { move: "x.drink", x: 0, z: 3, face: -0.2, beats: 16 },
  { move: "x.line", x: 12.1, z: -0.72, face: 0, beats: 8 }, { move: "x.needle", x: 1.5, z: 4.4, face: 0.5, beats: 8 },
] as const;
/** The lip of the stage, right over the front row. side: 1 or -1. */
export const edge = (side: number) => ({ x: side * 5.4, z: 6.3, face: side * 0.12 });
/** The slab at the side of the stage, and where you stand to put your head through it. */
export const SLAB = { x: -13.42, z: 1.2, face: -Math.PI / 2 } as const;

// ------------------------------------------------------------------ people who weren't on the running order

const smooth = (u: number) => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k); };
const toward = (dx: number, dz: number) => Math.atan2(dx, dz);
/** Seconds a stage invasion lasts, first over the edge to last set down. */
export const INVASION = 26;
const PARTY = ["c.jump", "c.mosh", "c.bang", "c.jump2", "c.fist", "c.cheer"];

/** One of the crowd: up onto the subs, over the lip, loses it next to the performer, then runs and jumps back in. */
export function invader(i: number, seed: number, t: number): Guest | null {
  const r = (k: number) => noise(seed * 13.7 + i * 7.31 + k), side = i % 2 ? 1 : -1, x0 = side * (7 + r(1) * 7), out = side * (4.9 + r(5) * 6);
  const spot = { x: side * (3.4 + r(3) * 5), z: -1.2 + r(4) * 5.2 }, pace = 4.6;
  const climb = 1.2, over = 0.45, run = Math.hypot(spot.x - x0, spot.z - 6.9) / pace, stay = 8.5 + r(6) * 4, back = Math.hypot(out - spot.x, 6.3 - spot.z) / pace, j = JUMPS[(i + seed) % JUMPS.length], fly = WAYS[j].air, ride = 4.2, over_ = [side * 0.1, 0.995] as [number, number], ledge = { x: out, y: 2.2, z: 6.3 };
  let a = t - r(2) * 2.4;
  const g = (o: Partial<Guest>): Guest => ({ x: x0, y: 2.2, z: 6.9, face: 0, tip: 0, clip: "run", u: 0, size: 1, ...o });
  if (a < 0) return null;
  if (a < climb) { const u = smooth(a / climb); return g({ y: 0.95 + 1.1 * u, z: 9.5 - 1 * u, face: Math.PI, clip: "i.climb", u: a / climb }); }
  a -= climb; if (a < over) { const u = a / over; return g({ y: 2.05 + 0.15 * u, z: 8.5 - 1.6 * u, face: Math.PI }); }
  a -= over; if (a < run) { const u = a / run; return g({ x: x0 + (spot.x - x0) * u, z: 6.9 + (spot.z - 6.9) * u, face: toward(spot.x - x0, spot.z - 6.9) }); }
  a -= run; if (a < stay) return g({ ...spot, face: (r(7) - 0.5) * 1.6, clip: PARTY[(i + Math.floor(a / 5)) % PARTY.length] });
  a -= stay; if (a < back) { const u = a / back; return g({ x: spot.x + (out - spot.x) * u, z: spot.z + (6.3 - spot.z) * u, face: toward(out - spot.x, 6.3 - spot.z) }); }
  a -= back; if (a < fly) return flight(j, ledge, over_, a / fly, 1.02);
  a -= fly; if (a < ride) { const u = a / ride, land = flight(j, ledge, over_, 1, 1.02); return { ...land, x: land.x + side * u * 2.5, y: 1.95, z: land.z + u * 5, tip: WAYS[j].lands, clip: "c.surf", u: 0, face: land.face + side * 0.4 * smooth(u), size: smooth((1 - u) * 5) }; }
  return null;
}

/** Over the top of the crowd toward the stage. w: 0..1 of the way. */
export function surfer(seed: number, w: number): Guest | null {
  if (w < 0 || w >= 1) return null;
  const s = seed % 2 ? 1 : -1;
  return { x: s * (13 - w * 3) + Math.sin(w * 9) * 1.2, y: 2, z: 44 - w * 31, face: 0.3 + Math.sin(w * 7) * 0.7, tip: 1, clip: "c.surf", u: 0, size: smooth(w * 20) * smooth((1 - w) * 20) };
}

// ------------------------------------------------------------------ where the dancers stand

export interface Spot { x: number; z: number; /** 0 = facing the crowd. */ face: number }
export { deckAt, MARK, type Guest };

export function place(f: FormationId, i: number, n: number, beat: number): Spot {
  const side = i % 2 ? 1 : -1, k = Math.floor(i / 2), per = Math.ceil(n / 2);
  switch (f) {
    case "off": return { x: side * (11 + (k % 3)), z: -7.5, face: 0 };
    case "line": return { x: side * (2.1 + k * Math.min(1.5, 11.5 / per)), z: 4.9, face: 0 };
    case "wedge": return { x: side * (1.7 + k * 1.35), z: 4.9 - k * 1.05, face: side * -0.1 };
    case "columns": return { x: side * (2.6 + (k % 4) * 2.4), z: 5 - Math.floor(k / 4) * 2.3, face: 0 };
    case "ring": { const a = (i / n) * TAU + (beat / 32) * TAU; return { x: Math.sin(a) * 5.1, z: FIELD.islandZ + Math.cos(a) * 5.1, face: a + Math.PI / 2 }; }
    case "scatter": { const col = k % 4, row = Math.floor(k / 4); return { x: side * (2.4 + col * 2.7 + noise(i) * 1.1), z: 5.2 - row * 2.9 - noise(i + 9) * 1.2 - (col % 2) * 0.6, face: (noise(i + 5) - 0.5) * 0.9 }; }
    case "runway": return { x: side * 2.6, z: 12 + k * Math.min(3.4, 28 / per), face: side * -0.5 };
    case "crews": return crewAt(i, n, beat);
    case "altar": { const a = -1.25 + (i / Math.max(1, n - 1)) * 2.5; return { x: Math.sin(a) * 9.5, z: MARK.z + 1.5 - Math.cos(a) * 6.5, face: -a * 0.75 }; }
  }
}

/** What the crowd does in a mood. When it's loud, a quarter of them do the gesture that belongs to this song. */
export function crowdMoves(mood: string, gesture: string | null): readonly string[] {
  const all = CROWD_MOVES[mood] ?? CROWD_MOVES.bounce;
  return gesture && (mood === "jump" || mood === "hands" || mood === "both") ? all.map((m, i) => (i === 2 || i === 6 ? gesture : m)) : all;
}
