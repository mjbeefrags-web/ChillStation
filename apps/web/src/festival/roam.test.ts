import { describe, expect, it } from "vitest";
import { MARK } from "./choreo";
import { CREWS, crewAt, crewMove, onFloor, roam, stepAside, way } from "./roam";
import type { Section } from "./types";

const PARTS: Section[] = ["intro", "verse", "chorus", "build", "drop", "break", "outro"];

/** Walk (or run) the performer through a whole section and give back everywhere they were. */
function walk(section: Section, seed: number, beats: number, speed: number) {
  const at = { x: MARK.x as number, z: MARK.z as number }, path: { x: number; z: number; still: boolean }[] = [], dt = 1 / 30, bps = 2;
  for (let b = 0; b < beats; b += dt * bps) {
    const goal = roam(section, b, seed), to = way(at, goal), dx = to.x - at.x, dz = to.z - at.z, d = Math.hypot(dx, dz), go = Math.min(d, speed * dt);
    if (d > 1e-6) { at.x += (dx / d) * go; at.z += (dz / d) * go; }
    path.push({ ...at, still: go < 1e-6 });
  }
  return path;
}

describe("the performer goes everywhere", () => {
  it("never steps off the stage, the runway or the island, whichever way they cross", () => {
    for (const s of PARTS) for (let seed = 0; seed < 12; seed++) for (const speed of [1.9, 5.2]) for (const p of walk(s, seed, 128, speed)) expect(onFloor(p.x, p.z), `${s} ${seed} ${p.x.toFixed(2)},${p.z.toFixed(2)}`).toBe(true);
  });
  it("uses the width of the stage in a verse and still stops to deliver", () => {
    for (let seed = 0; seed < 12; seed++) { const p = walk("verse", seed, 96, 1.9), x = p.map((q) => q.x), still = p.filter((q) => q.still).length / p.length; expect(Math.max(...x) - Math.min(...x), `${seed}`).toBeGreaterThan(11); expect(still).toBeGreaterThan(0.15); expect(still).toBeLessThan(0.75); }
  });
  it("comes out into the crowd in a chorus", () => { for (let seed = 0; seed < 12; seed++) expect(Math.max(...walk("chorus", seed, 96, 3).map((q) => q.z))).toBeGreaterThan(18); });
  it("is never sent to the spot they are already on", () => { for (const s of PARTS) for (let seed = 0; seed < 6; seed++) for (let k = 0; k < 8; k++) { const n = s === "drop" || s === "build" ? 8 : 16, a = roam(s, k * n, seed), b = roam(s, (k + 1) * n, seed); expect(Math.hypot(a.x - b.x, a.z - b.z), `${s} ${seed} ${k}`).toBeGreaterThan(1.5); } });
});

describe("three crews", () => {
  const all = (beat: number, n = 18) => Array.from({ length: n }, (_, i) => crewAt(i, n, beat));
  it("stand in three separate places while they dance", () => {
    for (let b = 7.99; b < 200; b += 8) {
      const mid = [0, 1, 2].map((c) => { const m = all(b).filter((_, i) => i % CREWS === c); return { x: m.reduce((s, p) => s + p.x, 0) / m.length, z: m.reduce((s, p) => s + p.z, 0) / m.length }; });
      for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) expect(Math.hypot(mid[i].x - mid[j].x, mid[i].z - mid[j].z), `${b}`).toBeGreaterThan(5);
    }
  });
  it("each go somewhere new every twelve beats of eight, and never two at once", () => {
    for (let turn = 1; turn < 30; turn++) { const a = all(turn * 8 + 0.01), b = all(turn * 8 + 7.99), moved = [0, 1, 2].filter((c) => Math.hypot(a[c].x - b[c].x, a[c].z - b[c].z) > 3); expect(moved, `${turn}`).toEqual([turn % 3]); }
  });
  it("stay on the floor, out of each other, and off the performer's platform, on the way too", () => {
    for (const n of [8, 12, 16, 18]) for (let b = 0; b < 220; b += 0.25) {
      const p = all(b, n);
      p.forEach((q, i) => {
        expect(onFloor(q.x, q.z), `${n} ${b} ${i}: ${q.x.toFixed(2)},${q.z.toFixed(2)}`).toBe(true);
        expect(Math.abs(q.x - MARK.x) < 2.5 && Math.abs(q.z - MARK.z) < 2.1, `${n} ${b} ${i}: ${q.x.toFixed(2)},${q.z.toFixed(2)}`).toBe(false);
        p.slice(i + 1).forEach((r, j) => expect(Math.hypot(q.x - r.x, q.z - r.z), `${n} ${b} ${i}-${i + 1 + j}`).toBeGreaterThan(q.going || r.going ? 0.35 : 0.95));
      });
    }
  });
  it("travel at a pace a person can", () => { for (let i = 0; i < 18; i++) for (let b = 0; b < 200; b += 0.1) { const a = crewAt(i, 18, b), c = crewAt(i, 18, b + 0.1); expect(Math.hypot(a.x - c.x, a.z - c.z) / 0.1, `${i} ${b}`).toBeLessThan(3.4); } }); // metres a beat
  it("do three different things, and one of them is what the show asked for", () => {
    for (const base of ["stomp", "headbang", "bounce", "jump", "wave", "robot", "reach", "circle"] as const) for (let turn = 0; turn < 12; turn++) { const m = [0, 1, 2].map((c) => crewMove(base, c, turn)); expect(new Set(m).size, `${base} ${turn} ${m}`).toBe(3); expect(m).toContain(base); }
  });
  it("split when it is rage and euphoria at once: one keeps the song's move, one goes hard, one floats", () => {
    for (let turn = 0; turn < 12; turn++) expect([0, 1, 2].map((c) => crewMove("lasso", c, turn, { hard: "headbang", soft: "wings" })).sort()).toEqual(["headbang", "lasso", "wings"]);
  });
  it("hold still together when the show asks for stillness", () => { for (const base of ["still", "kneel"] as const) expect([0, 1, 2].map((c) => crewMove(base, c, 5))).toEqual([base, base, base]); });
  it("make room for the performer without being pushed off the edge", () => {
    const p = stepAside({ x: 2.9, z: 14 }, { x: 2.2, z: 14 }, 1.4); expect(onFloor(p.x, p.z)).toBe(true); expect(Math.hypot(p.x - 2.2, p.z - 14)).toBeGreaterThan(0.95);
    expect(stepAside({ x: 8, z: 2 }, { x: 0, z: 3 }, 1.4)).toEqual({ x: 8, z: 2 });
  });
});
