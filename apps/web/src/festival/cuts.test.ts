import { describe, expect, it } from "vitest";
import { Cutter, cutStyle, ember, fieldPulse, landing, type CutAsk } from "./cuts";

const ask = (o: Partial<CutAsk> = {}): CutAsk => ({ section: "verse", first: false, energy: 0.6, seed: 1, gentle: false, ...o });
const many = (o: Partial<CutAsk>) => Array.from({ length: 80 }, (_, seed) => cutStyle(ask({ ...o, seed })));

describe("how one camera becomes the next", () => {
  it("lands a drop with a hard cut: nothing may soften the first beat", () => expect(new Set(many({ section: "drop", first: true }))).toEqual(new Set(["cut"])));
  it("melts between shots when the song is quiet", () => { for (const section of ["intro", "break", "outro"] as const) expect(new Set(many({ section }))).toEqual(new Set(["ghost"])); });
  it("whips and disappears into smoke when it's loud, but mostly just cuts", () => {
    const all = many({ section: "drop", energy: 0.9 }), n = (s: string) => all.filter((x) => x === s).length;
    expect(n("whip")).toBeGreaterThan(5); expect(n("smoke")).toBeGreaterThan(3); expect(n("cut")).toBeGreaterThan(all.length / 2);
  });
  it("never whips anybody who asked for less motion", () => { for (const section of ["verse", "chorus", "build", "drop", "break"] as const) expect(many({ section, gentle: true }).some((x) => x === "whip" || x === "smoke")).toBe(false); });
  it("gives the same show twice", () => expect(many({ section: "drop" })).toEqual(many({ section: "drop" })));
});

describe("the cutter", () => {
  const run = (style: "cut" | "ghost" | "whip" | "smoke", seconds = 1.5) => { const c = new Cutter<string>(); c.step("a", "cut", 1 / 60); return Array.from({ length: seconds * 60 }, () => ({ ...c.step("b", style, 1 / 60) })); };
  it("cuts at once when it's a cut, including the very first shot", () => { const c = new Cutter<string>(); expect(c.step("a", "smoke", 1 / 60).shot).toBe("a"); expect(run("cut")[0].shot).toBe("b"); });
  it("changes shot behind the smoke, when nothing can be seen", () => { const f = run("smoke"), k = f.findIndex((x) => x.shot === "b"); expect(k).toBeGreaterThan(10); expect(f[k].veil).toBeGreaterThan(0.9); expect(f[0].veil).toBeLessThan(0.2); expect(f.at(-1)!.veil).toBe(0); });
  it("changes shot in the fastest part of a whip, and settles straight", () => { const f = run("whip"), k = f.findIndex((x) => x.shot === "b"); expect(k).toBeGreaterThan(3); expect(k).toBeLessThan(16); expect(f[k].blur).toBeGreaterThan(0.8); expect(f.at(-1)!.swing).toBe(0); expect(f.at(-1)!.blur).toBe(0); });
  it("swings the same way out of the old shot as into the new one", () => { const f = run("whip"), k = f.findIndex((x) => x.shot === "b"); expect(Math.sign(f[k - 1].swing)).toBe(-Math.sign(f[k].swing)); });
  it("keeps one picture of the old shot and lets it fade", () => { const f = run("ghost"); expect(f.filter((x) => x.keep).length).toBe(1); const k = f.findIndex((x) => x.shot === "b"); expect(k).toBe(1); expect(f[k].ghost).toBeGreaterThan(0.9); expect(f.at(-1)!.ghost).toBe(0); });
  it("doesn't lose its place when another cut comes in the middle", () => { const c = new Cutter<string>(); c.step("a", "cut", 1 / 60); c.step("b", "smoke", 1 / 60); let s = c.step("c", "cut", 1 / 60); expect(s.shot).toBe("c"); s = c.step("c", "cut", 1 / 60); expect(s.veil).toBe(0); });
});

describe("the slow burn out of black", () => {
  it("starts from nothing at all, and ends with the show's own light", () => { expect(ember(0)).toEqual({ level: 0, lamps: 0, rest: 0, ink: 1 }); expect(ember(1)).toEqual({ level: 1, lamps: 1, rest: 1, ink: 0 }); });
  it("lights two lamps long before the rest of the rig", () => { const e = ember(0.3); expect(e.lamps).toBeGreaterThan(0.6); expect(e.rest).toBe(0); });
  it("only ever gets brighter", () => { for (let u = 0; u < 1; u += 0.02) expect(ember(u + 0.02).level).toBeGreaterThanOrEqual(ember(u).level); });
});

describe("the first bars of a drop", () => {
  it("blows out once and falls into one deep colour", () => { expect(landing(0, 2, 1).white).toBeGreaterThan(0.8); expect(landing(0.6, 2, 1).white).toBeLessThan(0.05); expect(landing(0.6, 2, 1).ink).toBeGreaterThan(0.7); });
  it("gives the colours back after two bars", () => expect(landing(4.1, 2, 1)).toEqual({ white: 0, ink: 0 }));
  it("does it on every other drop, so it stays a surprise", () => expect(landing(0, 2, 2)).toEqual({ white: 0, ink: 0 }));
  it("never brightens again after the hit", () => { for (let t = 0; t < 4; t += 0.02) expect(landing(t + 0.02, 2, 1).white).toBeLessThanOrEqual(landing(t, 2, 1).white); });
});

describe("the field going on and off", () => {
  it("is lit for a beat and dark for a beat, slowly enough to be safe at any tempo", () => { expect(fieldPulse(0.5)).toBe(1); expect(fieldPulse(1.5)).toBeLessThan(0.4); expect(220 / 60 / 2).toBeLessThan(3); });
  it("doesn't jump at the join", () => { for (let b = 0; b < 4; b += 0.01) expect(Math.abs(fieldPulse(b + 0.01) - fieldPulse(b))).toBeLessThan(0.12); });
});
