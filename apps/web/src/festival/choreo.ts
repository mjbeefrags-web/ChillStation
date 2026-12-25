/** The dancers' steps: a body position for each move at any beat, and where each of them stands. Pure, no three.js. */
import { FIELD } from "./body";
import type { FormationId, MoveId } from "../show/plan";

/** Angles in radians. Arms: [forward and up from hanging (0) to overhead (3.1), out to the side, elbow bend]. */
export interface Pose { y: number; crouch: number; pitch: number; roll: number; twist: number; head: number; la: [number, number, number]; ra: [number, number, number]; /** Extra lift of each thigh. */ lh: number; rh: number }

const TAU = Math.PI * 2;
/** Hard on the beat, then settles: what makes a move read as a hit. */
const hit = (p: number, k = 5) => Math.exp(-p * k);
const noise = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export function pose(move: MoveId, beat: number, i: number, energy: number): Pose {
  const b = Math.floor(beat + 1e-6), p = Math.max(0, beat - b), odd = b % 2 ? 1 : -1, E = 0.55 + energy * 0.45, h = hit(p) * E;
  const base: Pose = { y: 0, crouch: 0.06, pitch: 0, roll: 0, twist: 0, head: 0, la: [0.12, 0.14, 0.25], ra: [0.12, 0.14, 0.25], lh: 0, rh: 0 };
  switch (move) {
    case "still": return { ...base, head: 0.12, twist: Math.sin(beat * 0.2 + i) * 0.04, crouch: 0.04 + 0.01 * Math.sin(beat * 0.8) };
    case "bounce": return { ...base, crouch: 0.12 + h * 0.24, twist: odd * 0.22 * E, head: h * 0.3, pitch: 0.12, la: [0.5 + (odd > 0 ? h * 0.9 : 0), 0.3, 1.5], ra: [0.5 + (odd < 0 ? h * 0.9 : 0), 0.3, 1.5] };
    case "stomp": { const up = Math.sin(Math.min(1, p * 1.6) * Math.PI) * E; return { ...base, crouch: 0.14 + h * 0.2, pitch: 0.18 + h * 0.15, lh: odd > 0 ? up * 1.1 : 0, rh: odd < 0 ? up * 1.1 : 0, la: [odd < 0 ? 2.2 - h * 1.6 : 0.5, 0.35, 1.2], ra: [odd > 0 ? 2.2 - h * 1.6 : 0.5, 0.35, 1.2], roll: odd * 0.08 }; }
    case "headbang": return { ...base, crouch: 0.25 + h * 0.12, pitch: 0.3 + h * 0.55, head: h * 0.7, la: [-0.5 - h * 0.3, 0.5, 0.7], ra: [-0.5 - h * 0.3, 0.5, 0.7], twist: odd * 0.1 };
    case "wave": { const a = (beat / 4) * TAU - i * 0.45, u = 0.5 + 0.5 * Math.sin(a); return { ...base, crouch: 0.1 + h * 0.08, roll: Math.sin(a) * 0.18, twist: Math.cos(a) * 0.25, la: [0.4 + (1 - u) * 1.7, 0.7, 0.4], ra: [0.4 + u * 2.4, 0.5, 0.3 + (1 - u) * 0.8] }; }
    case "reach": return { ...base, crouch: 0.08 + h * 0.1, pitch: -0.12, head: -0.35, la: [2.5 + Math.sin(beat * 0.8 + i) * 0.25, 0.3, 0.25], ra: [2.7 + Math.sin(beat * 0.7 + i * 2) * 0.25, 0.3, 0.2] };
    case "robot": { const q = Math.floor(beat * 2 + 1e-6), a = (k: number) => noise(q * 3.7 + k + (i % 2) * 40); return { ...base, crouch: 0.1 + (q % 2) * 0.12, twist: (a(1) - 0.5) * 0.9, head: (a(2) - 0.5) * 0.5, la: [a(3) * 2.6, 0.15 + a(4) * 0.9, a(5) > 0.5 ? 1.57 : 0], ra: [a(6) * 2.6, 0.15 + a(7) * 0.9, a(8) > 0.5 ? 1.57 : 0] }; }
    case "circle": { const st = Math.sin(p * Math.PI) * E; return { ...base, crouch: 0.22 + h * 0.15, pitch: 0.32, roll: 0.16, head: 0.2, lh: odd > 0 ? st * 0.9 : 0, rh: odd < 0 ? st * 0.9 : 0, la: [1.2 + Math.sin(beat * 0.8 + i) * 0.6, 0.9, 0.5], ra: [0.5, 1.1, 0.6] }; }
    case "jump": return { ...base, y: 4 * p * (1 - p) * 0.55 * E, crouch: 0.3 * Math.max(0, 1 - p * 4) + 0.3 * Math.max(0, p * 4 - 3), head: -0.1, la: [2.6 - h * 0.5, 0.25, 0.3], ra: [2.6 - h * 0.5, 0.25, 0.3], lh: Math.sin(p * Math.PI) * 0.4, rh: Math.sin(p * Math.PI) * 0.25 };
    case "float": { const s = beat * 0.22 + i * 1.7; return { ...base, y: 0.9 + Math.sin(s) * 0.45 + noise(i) * 1.1, crouch: 0.12, pitch: -0.25 + Math.sin(s * 0.8) * 0.2, roll: Math.sin(s * 0.6) * 0.25, head: -0.4, la: [0.8 + Math.sin(s) * 0.3, 1.2, 0.25], ra: [0.8 + Math.cos(s) * 0.3, 1.2, 0.25], lh: -0.15, rh: 0.35 }; }
    case "kneel": return { ...base, crouch: 0.95, pitch: 0.35 + 0.1 * Math.sin((beat / 4) * TAU), head: 0.55, la: [0.7, 0.2, 1.1], ra: [0.7, 0.2, 1.1] };
  }
}

export interface Spot { x: number; z: number; /** 0 = facing the crowd. */ face: number }
/** Where the performer stands on the main stage. */
export const MARK = { x: 0, z: 3 } as const;
export const deckAt = (z: number): number => (z <= 7 ? 2.2 : 1.45);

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
    case "altar": { const a = -1.25 + (i / Math.max(1, n - 1)) * 2.5; return { x: Math.sin(a) * 9.5, z: MARK.z + 1.5 - Math.cos(a) * 6.5, face: -a * 0.75 }; }
  }
}
