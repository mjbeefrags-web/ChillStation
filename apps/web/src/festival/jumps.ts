/**
 * Off the stage. Seven ways of doing it (animated in Blender: art/festival/moves.py), five places to do it
 * from, and what the crowd does with whoever lands on it. Pure, no three.js.
 */
import { deckAt, type Guest } from "./body";

export const JUMPS = ["belly", "flip", "back", "cannon", "cork", "walk", "wheel"] as const;
export type JumpId = (typeof JUMPS)[number];
/** The clip; how they land (1 on their back, -1 on their front); seconds in the air; metres up and metres out. */
export const WAYS: Record<JumpId, { clip: string; lands: 1 | -1; air: number; high: number; far: number }> = {
  belly: { clip: "i.leap", lands: -1, air: 1.15, high: 1.5, far: 8.6 },
  flip: { clip: "i.flip", lands: 1, air: 1.35, high: 2.3, far: 8.2 },
  back: { clip: "i.back", lands: 1, air: 1.05, high: 0.75, far: 7 },
  cannon: { clip: "i.cannon", lands: 1, air: 1.3, high: 2.2, far: 8 },
  cork: { clip: "i.cork", lands: -1, air: 1.25, high: 1.7, far: 8.8 },
  walk: { clip: "i.walk", lands: 1, air: 1.4, high: 2, far: 9 },
  wheel: { clip: "i.wheel", lands: -1, air: 1.35, high: 1.9, far: 8.6 },
};

/** Where from, and the run-up: across the deck and off the lip, off the side of the runway, or the whole length of it and off the end. */
export const EDGE = {
  lipL: { x0: -5.5, z0: -1.5, x: -6.5, z: 6.3 }, lipR: { x0: 5.5, z0: -1.5, x: 6.5, z: 6.3 },
  sideL: { x0: 1.2, z0: 21, x: -2.7, z: 25.5 }, sideR: { x0: -1.2, z0: 19, x: 2.7, z: 23.5 },
  end: { x0: -1.4, z0: 27, x: -1.4, z: 51.6 },
} as const;
export type Ledge = keyof typeof EDGE;
export const LEDGES = Object.keys(EDGE) as Ledge[];

const PACE = 6.4, HANDS = 1.95, RIDE = 4.4, HIP = 0.95, TURN = 0.95;
const clamp01 = (u: number) => Math.max(0, Math.min(1, u)), smooth = (u: number) => { const k = clamp01(u); return k * k * (3 - 2 * k); };
const noise = (n: number) => { const x = Math.sin(n * 91.7) * 24634.634; return x - Math.floor(x); };
/** Which way they leave the ledge. Off the side of the runway they go outwards, not on down it. */
export function heading(l: Ledge): [number, number] { return l === "sideL" ? [-0.94, 0.34] : l === "sideR" ? [0.94, 0.34] : l === "end" ? [0, 1] : [Math.sign(EDGE[l].x) * 0.12, 0.993]; }

/** One flight, from a pair of feet on a ledge to a pair of hips on everybody's hands. */
export function flight(j: JumpId, from: { x: number; y: number; z: number }, dir: [number, number], u: number, size: number): Guest {
  const w = WAYS[j], end = HANDS - HIP * size, face = Math.atan2(dir[0], dir[1]) + (j === "back" ? Math.PI : 0);
  return { x: from.x + dir[0] * w.far * u, y: from.y + (end - from.y) * u + 4 * w.high * u * (1 - u), z: from.z + dir[1] * w.far * u, face, tip: 0, clip: w.clip, u, size: 1 };
}
/** They give when somebody lands on them, and push back up. */
export const give = (t: number): number => -0.42 * Math.exp(-2.4 * t) * Math.sin(6.5 * t);

export interface Leap { way: JumpId; from: Ledge; /** Seconds after the first one. */ wait: number; /** Metres to one side of the others. */ lane: number }
const runUp = (l: Ledge) => { const e = EDGE[l]; return Math.hypot(e.x - e.x0, e.z - e.z0) / PACE; };
/** Seconds from the first step to being set down. */
export const jumpFor = (j: JumpId, l: Ledge): number => runUp(l) + (j === "back" ? TURN : 0) + WAYS[j].air + RIDE;
export const landsAt = (l: Leap): number => l.wait + runUp(l.from) + (l.way === "back" ? TURN : 0) + WAYS[l.way].air;

const SIZE = 1.1;
export function jumpAt(l: Leap, at: number): Guest | null {
  const e = EDGE[l.from], dir = heading(l.from), side: [number, number] = [dir[1], -dir[0]], run = runUp(l.from), x0 = e.x0 + side[0] * l.lane, z0 = e.z0 + side[1] * l.lane, x1 = e.x + side[0] * l.lane, z1 = e.z + side[1] * l.lane;
  let t = at - l.wait; if (t < 0) return null;
  const stand = { y: deckAt(z1), tip: 0, u: 0, size: 1 };
  if (t < run) { const u = t / run, z = z0 + (z1 - z0) * u; return { ...stand, x: x0 + (x1 - x0) * u, z, y: deckAt(z), face: Math.atan2(x1 - x0, z1 - z0), clip: "run" }; }
  t -= run;
  if (l.way === "back") { if (t < TURN) return { ...stand, x: x1, z: z1, face: Math.atan2(dir[0], dir[1]) + Math.PI, clip: "c.cheer" }; t -= TURN; } // turns round, arms up, lets them see who it is
  const w = WAYS[l.way]; if (t < w.air) return flight(l.way, { x: x1, y: stand.y, z: z1 }, dir, t / w.air, SIZE);
  t -= w.air; if (t >= RIDE) return null;
  const land = flight(l.way, { x: x1, y: stand.y, z: z1 }, dir, 1, SIZE), u = t / RIDE, down = smooth((u - 0.8) / 0.2);
  return { ...land, x: land.x + dir[0] * u * 2.6 + Math.sin(u * 5) * 0.35, z: land.z + dir[1] * u * 2.6, y: HANDS + give(t) - down * 1.1, tip: w.lands, clip: "c.surf", u: 0, face: land.face + Math.sin(u * 4) * 0.5, size: smooth((1 - u) * 9) };
}

/** Who goes next: the song's own way first, now and then with one or two others going their own ways beside them. */
export function jumpers(seed: number, first: JumpId): Leap[] {
  const n = 1 + Math.floor(noise(seed + 0.5) * 3), from = LEDGES[Math.floor(noise(seed * 1.7 + 3) * LEDGES.length)], start = JUMPS.indexOf(first), step = 1 + Math.floor(noise(seed + 8) * (JUMPS.length - 1));
  return Array.from({ length: n }, (_, i) => ({ way: JUMPS[(start + i * step) % JUMPS.length], from: from === "end" && i ? (i % 2 ? "sideR" : "sideL") : from, wait: i * 0.45, lane: i === 0 ? 0 : (i % 2 ? 1 : -1) * 2.2 }));
}

// ------------------------------------------------------------------ the performer goes in

/** Where they leave the stage. */
export const BRINK = { x: 4.4, z: 6.3 } as const;
const BIG = 1.26, ARMS = 0.8, CARRY = 9.5, CLIMB = 1.25, OVER = 0.5;
export const plungeFor = (j: JumpId): number => ARMS + WAYS[j].air + CARRY + CLIMB + OVER;
/** Seconds in: are they on the crowd's hands? */
export const plungeLands = (j: JumpId): number => ARMS + WAYS[j].air;

/** Arms out, off the lip, round over the crowd on their hands, still singing, and back up where they came from. */
export function plunge(t: number, j: JumpId, side: number): Guest | null {
  const w = WAYS[j], x = side * BRINK.x, dir: [number, number] = [side * 0.12, 0.993], from = { x, y: deckAt(BRINK.z), z: BRINK.z };
  if (t < 0) return null;
  if (t < ARMS) return { ...from, face: j === "back" ? Math.PI : 0, tip: 0, clip: "a.spread", u: 0, size: 1 };
  t -= ARMS; if (t < w.air) return flight(j, from, dir, t / w.air, BIG);
  const land = flight(j, from, dir, 1, BIG), back = { x: side * 8.6, z: 11.2 }; t -= w.air;
  if (t < CARRY) { // out over them, round, and home: one bend from where they came down to where they'll climb up
    const u = t / CARRY, k = u + Math.sin(u * Math.PI * 2) * -0.05, a = { x: side * 7, z: 33 }, b = { x: side * 20, z: 29 }, q = 1 - k;
    const p = (s: number, c1: number, c2: number, e: number) => q * q * q * s + 3 * q * q * k * c1 + 3 * q * k * k * c2 + k * k * k * e;
    return { x: p(land.x, a.x, b.x, back.x), z: p(land.z, a.z, b.z, back.z), y: HANDS + give(t) + Math.sin(t * 1.9) * 0.07 * smooth(t) * smooth((1 - u) * 6), face: land.face + smooth(u) * side * (j === "back" ? -2.2 : 2.2), tip: w.lands, clip: w.lands > 0 ? "a.surf" : "c.surf", u: 0, size: 1 };
  }
  t -= CARRY; const low = HANDS - HIP * BIG;
  if (t < CLIMB) { const u = smooth(t / CLIMB); return { x: back.x, z: back.z - 2.6 * u, y: low + (2.05 - low) * u, face: Math.PI, tip: 0, clip: "i.climb", u: t / CLIMB, size: 1 }; }
  t -= CLIMB; if (t < OVER) { const u = t / OVER; return { x: back.x, z: back.z - 2.6 - 2.3 * u, y: 2.05 + 0.15 * u, face: Math.PI, tip: 0, clip: "a.run", u: 0, size: 1 }; }
  return null;
}
