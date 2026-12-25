/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOVES } from "../show/plan";
import { CROWD_MOVES, dive, HOLD, invader, INVASION, lead, surfer, VICE } from "./choreo";
import { readPeople, readStage, rowAt, unpack } from "./assets";

const load = async (f: string) => { const b = readFileSync(new URL(`./assets/${f}`, import.meta.url)); return unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const people = readPeople(await load("people.pack")), SECTIONS = ["intro", "verse", "chorus", "build", "drop", "break", "outro"] as const;

const stage = readStage(await load("stage.pack"));

describe("the people made in Blender", () => {
  it("have every move anybody can be asked for", () => {
    const asked = new Set<string>([...MOVES, ...Object.values(CROWD_MOVES).flat(), ...VICE.map((v) => v.move), ...Object.keys(HOLD), "run", "a.walk", "a.run", "i.climb", "i.leap", "c.surf", "a.wall"]);
    for (const s of SECTIONS) for (let b = 0; b < 96; b += 8) for (const r of [0.4, 1]) asked.add(lead(s, b, r, 3));
    expect([...asked].filter((m) => !people.moves[m])).toEqual([]);
  });
  it("loop without a jolt: the last pose of a loop is the first", () => {
    for (const [name, m] of Object.entries(people.moves)) {
      if (m.once) continue;
      const a = people.bone(m.row, "head").at, b = people.bone(m.row + m.frames, "head").at;
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), name).toBeLessThan(0.002);
    }
  });
  it("land on the beat and are in the air between", () => {
    for (const n of ["jump", "a.jump", "c.jump"]) { const m = people.moves[n], y = (beat: number) => people.point(rowAt(m, beat), "foot.L", [0.1, 0.05, 0])[1]; expect(y(4), n).toBeLessThan(0.12); expect(y(4.68), n).toBeGreaterThan(0.25); }
  });
  it("never put a foot through the floor", () => {
    for (const [name, m] of Object.entries(people.moves)) for (let r = m.row; r < m.row + m.frames; r++) for (const s of ["L", "R"]) expect(people.point(r, `foot.${s}`, [s === "L" ? 0.092 : -0.092, 0.085, -0.012])[1], `${name} ${r - m.row}`).toBeGreaterThan(0.05);
  });
  it("do not slide when they run: a foot on the ground moves back exactly as fast as the ground goes by", () => {
    for (const n of ["a.walk", "a.run", "run"]) {
      const m = people.moves[n], per = m.travel / m.frames, z = (r: number) => people.point(r, "foot.L", [0.092, 0.085, -0.012]);
      for (let r = 1; r < m.frames * 0.22; r++) expect(z(m.row + r)[2] - z(m.row + r + 1)[2], `${n} ${r}`).toBeCloseTo(per, 1);
    }
  });
  it("hold the microphone at the mouth", () => {
    for (const n of ["a.rage", "a.jump", "a.preach", "a.lean"]) for (let b = 0; b < 8; b += 0.5) {
      const r = Math.round(rowAt(people.moves[n], b)), mic = people.point(r, "hand.R", [-0.62, 1.005, 0.128]), mouth = people.point(r, "head", [0, 1.62, 0.12]);
      expect(Math.hypot(mic[0] - mouth[0], mic[1] - mouth[1], mic[2] - mouth[2]), `${n} ${b}`).toBeLessThan(0.16);
    }
  });
  it("come in three sizes, each lighter than the last", () => {
    for (let k = 1; k <= 6; k++) { const n = [0, 1, 2].map((l) => people.meshes[`fan${k}.${l}`].index.length / 3); expect(n[0]).toBeGreaterThan(n[1] * 2); expect(n[1]).toBeGreaterThan(n[2] * 2); expect(n[2]).toBeLessThan(260); }
  });
});

describe("the stage made in Blender", () => {
  it("keeps clear of the deck floor, the runway screen and the cameras", () => {
    const p = stage.position, s = stage.scale;
    let high = 0; for (let i = 0; i < p.length; i += 4) { const x = p[i] * s, y = p[i + 1] * s, z = p[i + 2] * s; high = Math.max(high, y); if (Math.abs(x) < 3.2 && z > 10 && z < 45) expect(y).toBeLessThan(1.46); if (Math.abs(x) < 4 && z > -3 && z < 7) expect(y < 2.21 || y > 12, `${x},${y},${z}`).toBe(true); }
    expect(high).toBeGreaterThan(30);
  });
});

describe("the files", () => {
  it("can be read whether or not the server already unzipped them", async () => { const raw = await load("stage.pack"); expect((await unpack(raw)).byteLength).toBe(raw.byteLength); });
});

describe("the performer", () => {
  it("does something else every eight beats of a drop", () => { const m = Array.from({ length: 6 }, (_, i) => lead("drop", i * 8, 1, 1)); m.slice(1).forEach((x, i) => expect(x).not.toBe(m[i])); expect(new Set(m).size).toBeGreaterThan(3); });
  it("only hurts themself once the show has got going", () => { for (let b = 0; b < 200; b += 8) expect(lead("drop", b, 0.4, 2)).not.toBe("a.fists"); });
  it("gives the same show twice", () => expect(lead("verse", 40, 0.6, 9)).toBe(lead("verse", 40, 0.6, 9)));
});

describe("a stage invasion", () => {
  const at = (i: number, t: number) => invader(i, 7, t);
  it("starts on the ground, ends up on stage, and leaves by jumping", () => {
    for (let i = 0; i < 20; i++) {
      const life = Array.from({ length: INVASION * 10 }, (_, k) => at(i, k / 10)).filter((g) => g !== null);
      expect(life[0]!.y).toBeLessThan(1.4); expect(life.some((g) => g!.y === 2.2 && g!.z < 5)).toBe(true); expect(life.some((g) => g!.clip === "i.leap" && g!.y > 2.8)).toBe(true); expect(life[life.length - 1]!.z).toBeGreaterThan(14); expect(at(i, INVASION)).toBeNull();
    }
  });
  it("moves like people: no teleporting", () => {
    for (let i = 0; i < 20; i++) for (let t = 0; t < INVASION; t += 1 / 30) { const a = at(i, t), b = at(i, t + 1 / 30); if (a && b) expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), `${i} ${t} ${a.clip} ${b.clip}`).toBeLessThan(0.5); }
  });
  it("leaves the performer room, and never stands where their platform comes up", () => { for (let night = 0; night < 25; night++) for (let i = 0; i < 20; i++) for (let t = 0; t < INVASION; t += 0.5) { const g = invader(i, night, t); if (g && g.z < 5.3 && g.z > 0.7) expect(Math.abs(g.x), `${i} ${t}`).toBeGreaterThan(2.7); } });
  it("gives them space", () => { for (let i = 0; i < 20; i++) for (let t = 0; t < INVASION; t += 0.1) { const g = at(i, t); if (g && g.z < 7) expect(Math.hypot(g.x, g.z - 3)).toBeGreaterThan(1); } });
  it("surfers and divers are carried, then set down", () => { expect(surfer(3, 0.5)!.y).toBeGreaterThan(1.7); expect(surfer(3, 1)).toBeNull(); expect(dive(0.2)!.clip).toBe("run"); expect(dive(0.68)!.y).toBeGreaterThan(2); expect(dive(1)).toBeNull(); });
});
