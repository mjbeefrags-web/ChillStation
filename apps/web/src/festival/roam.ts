/** Where everybody on stage goes while they sing and dance: the performer all over it, the dancers in three crews that keep changing places. Pure, no three.js. */
import type { MoveId } from "../show/plan";
import { FIELD, MARK } from "./body";
import type { Section } from "./types";

export interface At { x: number; z: number }
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Is there stage under this? The deck between the table and the slab, the runway, the island. */
export const onFloor = (x: number, z: number): boolean =>
  (z >= -3.9 && z <= 7 && Math.abs(x) <= 11.2) || (z > 6.9 && z <= 41 && Math.abs(x) <= 3.3) || Math.hypot(x, z - FIELD.islandZ) <= 6.1;

// ------------------------------------------------------------------ the performer

const STOP = {
  farL: { x: -9.6, z: 4.4 }, left: { x: -5.4, z: 5.3 }, front: { x: 0.6, z: 5.7 }, right: { x: 5.4, z: 5.3 }, farR: { x: 9.6, z: 4.4 }, backL: { x: -4.4, z: 0.6 }, backR: { x: 4.6, z: 0.4 }, mark: { x: MARK.x, z: MARK.z },
  way1: { x: -0.7, z: 13 }, way2: { x: 1, z: 21 }, way3: { x: -1, z: 30 }, way4: { x: 0.8, z: 37 }, isleL: { x: -3.4, z: 47.6 }, isleR: { x: 3.2, z: 44.4 }, isle: { x: 0.4, z: 49.6 },
} as const;
type Stop = keyof typeof STOP;
/** Two or three ways round for every part of a song. */
const ROUTES: Record<Section, Stop[][]> = {
  intro: [["mark", "left", "front", "right"], ["front", "farR", "mark", "farL"]],
  verse: [["left", "farL", "front", "farR", "right", "backL", "way1", "farL"], ["right", "farR", "front", "farL", "backL", "right", "way1", "left"], ["front", "farL", "right", "way1", "left", "farR", "backR", "farL"]],
  chorus: [["front", "way1", "way3", "isleL", "isleR", "way2", "front", "farR"], ["way1", "way2", "left", "farR", "way1", "way4", "isle", "way2"], ["farL", "farR", "way2", "way4", "isleR", "isleL", "way3", "way1"]],
  build: [["left", "backR", "farL", "mark"], ["farR", "backL", "right", "mark"]],
  drop: [["front", "farR", "farL", "right", "backL", "way1", "front", "left"], ["front", "farL", "right", "way1", "way3", "way1", "farR", "left"], ["front", "way1", "way2", "front", "farL", "farR", "backL", "right"]],
  break: [["front", "left", "way1", "right"], ["left", "front", "farR", "way1"]],
  outro: [["way1", "front", "left", "mark"], ["front", "right", "way1", "farL"]],
};
/** Where the performer is heading, `beat` beats into this part: somewhere new every four bars, every two when it's going off. */
export function roam(section: Section, beat: number, seed: number): At {
  const ways = ROUTES[section], list = ways[mod(seed, ways.length)], k = Math.floor(beat / (section === "drop" || section === "build" ? 8 : 16) + 1e-6);
  return STOP[list[mod(k, list.length)]];
}

/** The next step of the way there: the deck and the runway only meet in the middle. */
export function way(from: At, to: At): At {
  const out = from.z <= 6.7 && to.z > 7, back = from.z > 6.7 && to.z <= 6.7;
  if (out && Math.abs(from.x) > 2.6) return { x: clamp(from.x, -2.2, 2.2), z: 6.1 };
  if (back && Math.abs(to.x) > 2.6) return { x: clamp(to.x, -2.2, 2.2), z: 6.1 };
  return { x: to.x, z: to.z };
}

// ------------------------------------------------------------------ the crews

export const CREWS = 3;
/** Beats between one crew leaving and the next. */
export const TURN = 8;
/** Four places and three crews: somebody can always go to the empty one. */
const PLACES = ["left", "right", "back", "runway"] as const;
type Place = (typeof PLACES)[number];
/** For each turn of twelve: where each crew was, and where it is going. Only the crew whose turn it is moves, and started like this everybody goes round the same way: runway, right, back, left. */
const TABLE: { from: Place; to: Place }[][] = (() => {
  const at: Place[] = ["runway", "left", "back"], rows: { from: Place; to: Place }[][] = [];
  for (let t = 0; t < 12; t++) {
    const free = PLACES.find((p) => !at.includes(p))!, row = at.map((p) => ({ from: p, to: p })); row[t % CREWS].to = free; at[t % CREWS] = free; rows.push(row);
  }
  return rows;
})();

/** One of up to six people, in the shape their crew makes there. */
function stand(p: Place, m: number, size: number, shape: number): At {
  const s = m % 2 ? 1 : -1, k = Math.floor(m / 2), cols = Math.ceil(size / 2);
  if (p === "runway") return { x: s * 2.5, z: 10.2 + k * 2.1 };
  if (p === "back") return { x: (m - (size - 1) / 2) * 1.75, z: -1.7 + (m % 2 ? 0.55 : -0.55) };
  const cx = p === "left" ? -7 : 7, side = p === "left" ? 1 : -1;
  if (shape === 0) { const r = Math.ceil(m / 2); return { x: cx + s * r * 1.1, z: 4.5 - r * 1.2 }; }                                          // an arrowhead
  if (shape === 1) { const a = (m / size) * Math.PI * 2; return { x: cx + Math.sin(a) * 2.2, z: 2.4 + Math.cos(a) * 2.1 }; }                 // a ring
  return { x: cx + ((Math.floor(m / 2) - (cols - 1) / 2) * 1.9 + s * 0.35) * side, z: 2.4 + s * 1.1 };                                      // two rows
}
/** The corners to go round between two places, everybody in one file: the runway is reached over the middle of the lip, the back round the performer's platform. */
function corners(a: Place, b: Place): At[] {
  const s = a === "left" || b === "left" ? -1 : 1;
  if (a === "runway" || b === "runway") { const out = [{ x: s * 3.4, z: 5.7 }, { x: s * 0.5, z: 6.6 }]; return a === "runway" ? out.reverse() : out; }
  return a === "back" || b === "back" ? [{ x: s * 4.9, z: 0.2 }] : [];
}
const dist = (p: At, q: At) => Math.hypot(p.x - q.x, p.z - q.z);
/** How far apart they march, in metres. */
const GAP = 0.85;

interface Trip { pts: At[]; /** Metres they let the ones in front go first. */ wait: number; length: number }
/** The whole crew's way from where they stand to the next place. Nearest the corner goes first, and furthest in, so nobody has to squeeze past anybody. */
function march(from: Place, to: Place, at: At[], shape: number): Trip[] {
  const c = corners(from, to), end = c[c.length - 1], size = at.length, slots = at.map((_, m) => stand(to, m, size, shape)).sort((p, q) => dist(q, end) - dist(p, end)), trips: Trip[] = []; let last = -9;
  at.map((a, m) => ({ a, m })).sort((p, q) => dist(p.a, c[0]) - dist(q.a, c[0]) || p.m - q.m).forEach(({ a, m }, k) => {
    const near = dist(a, c[0]), when = Math.max(near, last + GAP), pts = [a, ...c, slots[k]]; last = when;
    trips[m] = { pts, wait: when - near, length: pts.slice(1).reduce((s, p, j) => s + dist(p, pts[j]), 0) };
  });
  return trips;
}
/** Every trip a crew of this size has made, in order: where you stand depends on where you stood. */
const known = new Map<string, Trip[][]>();
function trip(c: number, size: number, k: number): Trip[] {
  const key = `${c}/${size}`; let all = known.get(key); if (!all) known.set(key, (all = []));
  for (let j = all.length; j <= k; j++) {
    const row = TABLE[mod(j * CREWS + c, 12)][c], at = j ? all[j - 1].map((t) => t.pts[t.pts.length - 1]) : Array.from({ length: size }, (_, m) => stand(row.from, m, size, c));
    all.push(march(row.from, row.to, at, mod(j + c + 1, 3)));
  }
  return all[k];
}

export interface CrewSpot extends At { face: number; /** On the way somewhere. */ going: boolean }
/** Where dancer `i` of `n` is on this beat. */
export function crewAt(i: number, n: number, beat: number): CrewSpot {
  const b = Math.max(0, beat), c = i % CREWS, m = Math.floor(i / CREWS), size = Math.ceil((n - c) / CREWS), turn = Math.floor(b / TURN), k = Math.floor((turn - c) / CREWS), row = TABLE[mod(turn, 12)][c];
  if (k < 0) { const p = trip(c, size, 0)[m].pts[0]; return { ...p, face: face(row.from, p), going: false }; }
  const all = trip(c, size, k), { pts, wait, length } = all[m], end = pts[pts.length - 1], home = { ...end, face: face(row.to, end), going: false };
  if (turn % CREWS !== c) return home;
  let d = (b - turn * TURN) * Math.max(2.2, Math.max(...all.map((t) => t.wait + t.length)) / (TURN - 0.4)) - wait;
  if (d <= 0) return { ...pts[0], face: face(row.from, pts[0]), going: false };
  if (d >= length) return home;
  let j = 0; while (j < pts.length - 2 && d > dist(pts[j], pts[j + 1])) { d -= dist(pts[j], pts[j + 1]); j++; }
  const w = Math.min(1, d / Math.max(0.01, dist(pts[j], pts[j + 1])));
  return { x: pts[j].x + (pts[j + 1].x - pts[j].x) * w, z: pts[j].z + (pts[j + 1].z - pts[j].z) * w, face: home.face, going: true };
}
const face = (p: Place, at: At): number => (p === "runway" ? Math.sign(at.x) * 0.55 : -at.x * 0.035);

const LOUD: MoveId[][] = [["stomp", "march", "headbang", "jump"], ["push", "bounce", "robot", "push"], ["jump", "circle", "march", "wave"]];
const SOFT: MoveId[][] = [["wave", "float", "reach"], ["robot", "bounce", "wave"], ["circle", "reach", "float"]];
/** What each crew dances. One of them does what the show asked for; the other two answer it. */
export function crewMove(base: MoveId, crew: number, turn: number, split?: { hard: MoveId; soft: MoveId } | null): MoveId {
  if (base === "still" || base === "kneel") return base;
  const lead = mod(Math.floor(turn / 2), CREWS); if (crew === lead) return base;
  if (split && split.hard !== base && split.soft !== base) return crew === mod(lead + 1, CREWS) ? split.hard : split.soft; // rage and euphoria at once
  const lists = base === "float" || base === "wave" || base === "reach" ? SOFT : LOUD, taken: MoveId[] = [base];
  for (let c = 0; c < CREWS; c++) {
    if (c === lead) continue;
    const list = lists[c], from = mod(Math.floor((turn + c) / 3), list.length), pick = [...list.slice(from), ...list, ...lists.flat()].find((x) => !taken.includes(x))!;
    if (c === crew) return pick; taken.push(pick);
  }
  return base;
}

/** Give somebody `room` metres without being pushed off the edge. */
export function stepAside(p: At, from: At, room: number): At {
  const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz); if (d >= room) return p;
  const try_ = (ax: number, az: number) => ({ x: from.x + ax * room, z: from.z + az * room }), a = d < 0.02 ? { x: 1, z: 0 } : { x: dx / d, z: dz / d };
  for (const t of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, Math.PI]) { const q = try_(a.x * Math.cos(t) - a.z * Math.sin(t), a.x * Math.sin(t) + a.z * Math.cos(t)); if (onFloor(q.x, q.z)) return q; }
  return p;
}
