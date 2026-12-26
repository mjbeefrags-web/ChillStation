import { describe, expect, it } from "vitest";
import { blocked, deckAt, type Guest } from "./body";
import { type Ledge, JUMPS, jumpAt, jumpFor, jumpers, LEDGES, plunge, plungeFor, WAYS } from "./jumps";

const every = (f: (j: (typeof JUMPS)[number], l: Ledge) => void) => { for (const j of JUMPS) for (const l of LEDGES) f(j, l); };
const track = (j: (typeof JUMPS)[number], l: Ledge) => { const out = []; for (let t = 0; t < jumpFor(j, l); t += 1 / 60) out.push(jumpAt({ way: j, from: l, wait: 0, lane: 0 }, t)!); return out; };

describe("jumping off the stage", () => {
  it("can be done in at least seven ways, each an animation of its own", () => { expect(JUMPS.length).toBeGreaterThanOrEqual(7); expect(new Set(JUMPS.map((j) => WAYS[j].clip)).size).toBe(JUMPS.length); });
  it("happens from more than one place", () => expect(LEDGES.length).toBeGreaterThanOrEqual(5));
  it("starts on the stage and lands on the crowd, not on the runway or in the gap in front", () => every((j, l) => {
    const p = track(j, l), first = p[0], land = p.find((g) => g.tip !== 0)!;
    expect(first.y, `${j} ${l}`).toBeCloseTo(deckAt(first.z), 1);
    expect(blocked(land.x, land.z), `${j} ${l} ${land.x} ${land.z}`).toBe(false);
  }));
  it("goes up before it comes down", () => every((j, l) => { const p = track(j, l), air = p.filter((g) => g.clip === WAYS[j].clip); expect(Math.max(...air.map((g) => g.y)), `${j} ${l}`).toBeGreaterThan(air[0].y + (j === "back" ? 0.15 : 0.7)); }));
  it("never jerks: the hips move smoothly from the run into the air and on to the hands", () => every((j, l) => {
    const p = track(j, l), hips = p.map((g) => ({ x: g.x, y: g.y + (g.tip ? 0 : 0.95 * g.size * 1.1), z: g.z }));
    for (let i = 1; i < p.length - 30; i++) expect(Math.hypot(hips[i].x - hips[i - 1].x, hips[i].y - hips[i - 1].y, hips[i].z - hips[i - 1].z), `${j} ${l} ${i} ${p[i].clip}`).toBeLessThan(0.34);
  }));
  it("sends one, two or three at a time, and never the same way twice in one go", () => {
    const sizes = new Set<number>();
    for (let s = 0; s < 60; s++) { const g = jumpers(s, JUMPS[s % 7]); sizes.add(g.length); expect(g[0].way).toBe(JUMPS[s % 7]); expect(new Set(g.map((x) => x.way)).size).toBe(g.length); }
    expect([...sizes].sort()).toEqual([1, 2, 3]);
  });
  it("uses every way and every ledge over a night", () => { const w = new Set(), l = new Set(); for (let s = 0; s < 80; s++) for (const g of jumpers(s, JUMPS[s % 7])) { w.add(g.way); l.add(g.from); } expect(w.size).toBe(JUMPS.length); expect(l.size).toBe(LEDGES.length); });
});

describe("when the performer goes in", () => {
  for (const side of [-1, 1]) for (const j of JUMPS) it(`${j} ${side}: over the crowd, carried, and back on the stage at the end`, () => {
    const p: Guest[] = []; for (let t = 0; t < plungeFor(j); t += 1 / 60) p.push(plunge(t, j, side)!);
    expect(p[0].z).toBeLessThan(6.8); expect(p.at(-1)!.z).toBeLessThan(7); expect(p.at(-1)!.y).toBeCloseTo(2.2, 1);
    const ride = p.filter((g) => g.tip !== 0); expect(ride.length / 60).toBeGreaterThan(6); expect(Math.max(...ride.map((g) => g.z))).toBeGreaterThan(18);
    for (const g of ride) expect(blocked(g.x, g.z), `${g.x} ${g.z}`).toBe(false);
    const hip = (g: (typeof p)[number]) => g.y + (g.tip ? 0 : 0.95 * 1.26);
    for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z, hip(p[i]) - hip(p[i - 1])), `${i} ${p[i].clip}`).toBeLessThan(0.34);
  });
  it("is over at the end", () => expect(plunge(999, "flip", 1)).toBeNull());
});
