import { JUMPS, landsAt, LEDGES, plunge } from "./jumps";
import { describe, expect, it } from "vitest";
import { FORMATIONS, LIGHTS, SHOTS } from "../show/plan";
import { place } from "./choreo";
import { type CamCtx, moment, view } from "./cameras";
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

describe("the camera for what nobody planned", () => {
  const hero = { x: 0, y: 2.2, z: 3, face: 0.2 }, idle = { acting: null, invasion: -1, leap: null, plunge: null, hero, gentle: false };
  it("leaves the show's own cameras alone when nothing is going on", () => expect(moment(idle)).toBeNull());
  it("goes to the slab when the performer does, and can see them and the wall", () => {
    const v = moment({ ...idle, acting: "a.wall", hero: { x: -13.42, y: 2.2, z: 1.2, face: -1.57 } })!;
    expect(Math.hypot(v.pos[0] + 13.42, v.pos[2] - 1.2)).toBeLessThan(7); expect(v.pos[0]).toBeGreaterThan(-13.42); expect(v.look[0]).toBeLessThan(-13);
  });
  it("gets in front of the performer's face, whichever way they're turned", () => {
    for (const face of [0, 1.5, -2]) { const v = moment({ ...idle, acting: "x.smoke", hero: { ...hero, face } })!; expect((v.pos[0] - hero.x) * Math.sin(face) + (v.pos[2] - hero.z) * Math.cos(face)).toBeGreaterThan(1.5); }
  });
  it("watches the stage fill up, gives the show back in the middle, and is there for the jump off it", () => { expect(moment({ ...idle, invasion: 3 })).not.toBeNull(); expect(moment({ ...idle, invasion: 10 })).toBeNull(); expect(moment({ ...idle, invasion: 15 })).not.toBeNull(); });
  it("stands still and turns to follow somebody jumping, over people's heads, from every ledge", () => {
    for (const way of JUMPS) for (const from of LEDGES) {
      const who = { way, from, wait: 0, lane: 0 }, at = landsAt(who), a = moment({ ...idle, leap: { who, t: at - 1.2 } })!, b = moment({ ...idle, leap: { who, t: at + 1 } })!;
      expect(a.pos).toEqual(b.pos); expect(a.pos[1]).toBeGreaterThan(2.6); expect(a.look).not.toEqual(b.look); expect(Math.hypot(b.pos[0] - b.look[0], b.pos[2] - b.look[2])).toBeGreaterThan(2);
    }
  });
  it("goes with the performer when they jump in", () => {
    const at = (t: number) => { const g = plunge(t, "flip", 1)!; return moment({ ...idle, hero: { x: g.x, y: g.y, z: g.z, face: g.face }, plunge: { way: "flip", side: 1, t } }); };
    expect(at(0.5)!.id).toBe("plunge"); expect(at(5)!.id).toBe("carried"); expect(at(5)!.pos[1]).toBeGreaterThan(4); expect(at(11.5)).toBeNull();
  });
  it("holds still for people who asked for less motion", () => { for (const acting of ["a.wall", "x.line", "a.fists"]) expect(moment({ ...idle, acting, gentle: true })!.shake).toBe(0); });
});

describe("dancers", () => {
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
