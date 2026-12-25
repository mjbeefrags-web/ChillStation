import { describe, expect, it } from "vitest";
import { FORMATIONS, LIGHTS, MOVES, SHOTS } from "../show/plan";
import { place, pose } from "./choreo";
import { type CamCtx, view } from "./cameras";
import { lamp, feltKick, realTime } from "./rig";

const ctx = { beat: 12, phase: 0.3, kick: 0.6, energy: 0.8, progress: 0.4, bar: 3 };

describe("lamps", () => {
  it("know every light state and stay in range", () => {
    for (const s of LIGHTS) for (let i = 0; i < 22; i++) {
      const l = lamp(s, i, 22, ctx);
      expect(Number.isFinite(l.pan + l.tilt + l.inten), s).toBe(true);
      expect(l.inten).toBeGreaterThanOrEqual(0);
      expect(l.inten).toBeLessThanOrEqual(1.6);
    }
  });
  const lit = (s: (typeof LIGHTS)[number]) => Array.from({ length: 22 }, (_, i) => lamp(s, i, 22, ctx)).filter((l) => l.inten > 0.15);
  it("go completely off for a blackout", () => expect(lit("dark")).toEqual([]));
  it("leave one light on for a single, aimed at the performer", () => { const l = lit("single"); expect(l.length).toBe(1); expect(l[0].aim).toBe("hero"); });
  it("send two out to search the crowd", () => expect(lit("search").map((l) => l.aim)).toEqual(["crowd", "crowd"]));
  it("follow the song's beat, not the clock on the wall", () => expect(lamp("sweep", 3, 22, ctx)).toEqual(lamp("sweep", 3, 22, { ...ctx })));
});

describe("cameras", () => {
  const at = (since: number, hero = { x: 0, y: 2.2, z: 3 }): CamCtx => ({ since, beat: since * 2, phase: 0.5, energy: 0.8, hero, seed: 5, gentle: false, tall: false });
  it("have a real place to stand for every angle, above the ground and pointed at something", () => {
    for (const s of SHOTS) for (const hero of [{ x: 0, y: 2.2, z: 3 }, { x: 0, y: 1.45, z: 46 }, { x: 0, y: 8, z: 3 }]) for (const t of [0, 3, 9, 20]) {
      const v = view(s, at(t, hero));
      expect(v.pos[1], `${s} height`).toBeGreaterThan(0.25);
      expect(Math.hypot(v.pos[0] - v.look[0], v.pos[1] - v.look[1], v.pos[2] - v.look[2]), s).toBeGreaterThan(0.8);
      expect(v.fov).toBeGreaterThan(5);
      expect(v.fov).toBeLessThan(125);
    }
  });
  it("look over the heads round the island unless the shot is meant to be from the crowd", () => {
    for (const s of SHOTS) { const v = view(s, at(2, { x: 0, y: 1.45, z: 46 })); if (!v.among && Math.hypot(v.pos[0], v.pos[2] - 46) > 7) expect(v.pos[1], s).toBeGreaterThan(2.3); }
  });
  it("move smoothly inside a shot", () => {
    for (const s of SHOTS) for (let t = 0; t < 16; t += 1 / 30) {
      const a = view(s, at(t)).pos, b = view(s, at(t + 1 / 30)).pos;
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `${s} at ${t}`).toBeLessThan(0.75);
    }
  });
  it("hold still for people who asked for less motion", () => {
    for (const s of SHOTS) { const c = { ...at(4), gentle: true }; expect(view(s, c).shake, s).toBe(0); expect(view(s, c).roll).toBe(0); }
  });
  it("are all different places", () => {
    const spots = SHOTS.map((s) => view(s, at(2)).pos.map((v) => Math.round(v)).join());
    expect(new Set(spots).size).toBe(SHOTS.length);
  });
});

describe("dancers", () => {
  it("have a body position for every move, on every beat", () => {
    for (const m of MOVES) for (let b = 0; b < 8; b += 0.13) {
      const p = pose(m, b, 3, 0.8);
      for (const v of [p.y, p.crouch, p.pitch, p.twist, p.head, ...p.la, ...p.ra, p.lh, p.rh]) expect(Number.isFinite(v), m).toBe(true);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.crouch).toBeGreaterThanOrEqual(0);
      expect(p.crouch).toBeLessThanOrEqual(1);
    }
  });
  it("land on the beat when they jump", () => { expect(pose("jump", 4, 0, 1).y).toBeCloseTo(0); expect(pose("jump", 4.5, 0, 1).y).toBeGreaterThan(0.3); });
  it("stand on the stage or the runway, never inside each other", () => {
    for (const f of FORMATIONS.filter((x) => x !== "off")) {
      const spots = Array.from({ length: 16 }, (_, i) => place(f, i, 16, 7));
      spots.forEach((a, i) => {
        const deck = a.z <= 7 && a.z >= -9 && Math.abs(a.x) <= 14, run = Math.abs(a.x) <= 3.6 && a.z <= 46, island = Math.hypot(a.x, a.z - 46) <= 6.5;
        expect(deck || run || island, `${f} ${i} ${a.x},${a.z}`).toBe(true);
        spots.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z), f).toBeGreaterThan(0.9));
      });
    }
  });
  it("leave the middle for the performer", () => {
    for (const f of ["line", "wedge", "columns", "altar", "scatter"] as const) for (let i = 0; i < 16; i++) { const p = place(f, i, 16, 0); expect(Math.hypot(p.x, p.z - 3), f).toBeGreaterThan(1.2); }
  });
});

describe("the kick the rig follows", () => {
  it("is every kick at a normal tempo", () => { expect([0, 1, 2, 3].map((b) => feltKick(1, b, 140))).toEqual([1, 1, 1, 1]); });
  it("is every second one when the song is counted at double speed", () => { const k = [0, 1, 2, 3].map((b) => feltKick(1, b, 190)); expect(k[0]).toBe(1); expect(k[2]).toBe(1); expect(k[1]).toBeLessThan(0.3); expect(k[3]).toBeLessThan(0.3); });
});
describe("things that must take the same time on any screen", () => {
  it("a slow screen's capped frame is stretched back to the time that really passed", () => { expect(realTime(0.1, 900)).toBeCloseTo(0.9); });
  it("a normal frame is left alone", () => { expect(realTime(1 / 60, 16)).toBeCloseTo(1 / 60); });
  it("coming back to a sleeping tab doesn't skip everything", () => { expect(realTime(0.1, 60_000)).toBe(2); });
});
