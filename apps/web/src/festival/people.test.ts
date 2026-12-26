/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOVES } from "../show/plan";
import { CROWD_MOVES, crowdMoves, HOLD, invader, INVASION, lead, surfer, TOYS, VICE } from "./choreo";
import { SIGNATURES } from "../show/steps";
import { readPeople, readStage, rowAt, unpack } from "./assets";

const load = async (f: string) => { const b = readFileSync(new URL(`./assets/${f}`, import.meta.url)); return unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const people = readPeople(await load("people.pack")), SECTIONS = ["intro", "verse", "chorus", "build", "drop", "break", "outro"] as const;

const stage = readStage(await load("stage.pack"));

describe("the people made in Blender", () => {
  it("have every move anybody can be asked for", () => {
    const asked = new Set<string>([...MOVES, ...Object.values(CROWD_MOVES).flat(), ...VICE.map((v) => v.move), ...Object.keys(HOLD), "a.edge", "run", "a.walk", "a.run", "i.climb", "i.leap", "c.surf", "a.wall", "a.singwalk", "a.fly", "walk", ...TOYS]);
    for (const s of SECTIONS) for (let b = 0; b < 96; b += 8) for (const r of [0.4, 1]) asked.add(lead(s, b, r, 3));
    expect([...asked].filter((m) => !people.moves[m])).toEqual([]);
  });
  it("loop without a jolt: the last pose of a loop is the first", () => {
    for (const [name, m] of Object.entries(people.moves)) {
      if (m.once) continue;
      const a = people.point(m.row, "head", [0, 1.6, 0.1]), b = people.point(m.row + m.frames, "head", [0, 1.6, 0.1]);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), name).toBeLessThan(0.002);
    }
  });
  it("never snap a knee where a loop starts again", () => {
    for (const n of SIGNATURES) for (const name of [n, `a.${n}`]) for (const s of ["L", "R"]) {
      const m = people.moves[name], knee = (r: number) => people.point(m.row + r, `shin.${s}`, [s === "L" ? 0.095 : -0.095, 0.5, 0.02]);
      const step = (r: number) => { const a = knee(r), b = knee(r + 1); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }, f = m.frames;
      expect(step(f - 1), `${name} ${s}`).toBeLessThan(0.06 + 1.6 * Math.max(step(f - 2), step(0)));
    }
  });
  it("land on the beat and are in the air between", () => {
    for (const n of ["jump", "a.jump", "c.jump"]) { const m = people.moves[n], y = (beat: number) => people.point(rowAt(m, beat), "foot.L", [0.1, 0.05, 0])[1]; expect(y(4), n).toBeLessThan(0.12); expect(y(4.68), n).toBeGreaterThan(0.25); }
  });
  it("never put a foot through the floor", () => {
    for (const [name, m] of Object.entries(people.moves)) if (!name.startsWith("i.") || name === "i.climb") for (let r = m.row; r < m.row + m.frames; r++) for (const s of ["L", "R"]) expect(people.point(r, `foot.${s}`, [s === "L" ? 0.092 : -0.092, 0.085, -0.012])[1], `${name} ${r - m.row}`).toBeGreaterThan(0.05);
  });
  it("do not slide when they run: a foot on the ground moves back exactly as fast as the ground goes by", () => {
    for (const n of ["a.walk", "a.run", "run", "walk", "a.singwalk"]) {
      const m = people.moves[n], per = m.travel / m.frames, z = (r: number) => people.point(r, "foot.L", [0.092, 0.085, -0.012]);
      const stride = n === "a.singwalk" ? 24 : m.frames; // eight beats of singing over four strides
      for (let r = 1; r < stride * 0.22; r++) expect(z(m.row + r)[2] - z(m.row + r + 1)[2], `${n} ${r}`).toBeCloseTo(per, 1);
    }
  });
  it("hold the microphone at the mouth", () => {
    for (const n of ["a.rage", "a.jump", "a.preach", "a.lean", "a.singwalk"]) for (let b = 0; b < 8; b += 0.5) {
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

describe("what people hold", () => {
  // the shader parks everything that isn't in use off screen: a triangle that is half a thing and half a hand is dragged across the picture with it
  const thing = (m: number) => m === 7 || (m > 8.5 && m < 13.5) || m === 16 || m > 18.5;
  it("is never joined to the hand holding it", () => {
    for (const [name, s] of Object.entries(people.meshes)) {
      let torn = 0; for (let i = 0; i < s.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => s.paint[s.index[i + k] * 4]); if ((thing(a) || thing(b) || thing(c)) && (a !== b || b !== c)) torn++; }
      expect(torn, name).toBe(0);
    }
  });
});

describe("what the crowd brought", () => {
  it("is in every one of them's hands, near or far: a flare, a foam hand, a hammer, a flag", () => { for (const [name, s] of Object.entries(people.meshes)) if (name.startsWith("fan")) { const has = new Set<number>(); for (let i = 0; i < s.paint.length; i += 4) has.add(s.paint[i]); for (const m of TOYS) expect(has.has(HOLD[m]), `${name} ${m}`).toBe(true); } });
  it("goes up in the air", () => { for (const m of TOYS) { const y = Array.from({ length: people.moves[m].beats * 4 }, (_, i) => people.point(rowAt(people.moves[m], i / 4), "hand.R", [-0.66, 0.99, 0])[1]); expect(Math.max(...y), m).toBeGreaterThan(1.7); } });
});

describe("the moves taken from watching real rage shows", () => {
  const m = (n: string) => people.moves[n], at = (n: string, beat: number, bone: string, p: [number, number, number]) => people.point(rowAt(m(n), beat), bone, p);
  const HEAD: [number, number, number] = [0, 1.7, 0], KNEE_L: [number, number, number] = [0.1, 0.5, 0.05], KNEE_R: [number, number, number] = [-0.1, 0.5, 0.05], HAND_L: [number, number, number] = [0.66, 0.99, 0];
  const over = (n: string, f: (b: number) => number) => Array.from({ length: m(n).beats * 8 }, (_, i) => f(i / 8));
  it("marches with the knees up to the hips, one then the other, and stamps on the beat", () => {
    expect(Math.max(...over("a.march", (b) => at("a.march", b, "shin.L", KNEE_L)[1]))).toBeGreaterThan(0.82);
    expect(Math.max(...over("a.march", (b) => at("a.march", b, "shin.R", KNEE_R)[1]))).toBeGreaterThan(0.82);
    for (const b of [1, 2, 3, 4]) for (const s of ["L", "R"]) expect(at("a.march", b, `foot.${s}`, [s === "L" ? 0.092 : -0.092, 0.085, -0.012])[1], `${b} ${s}`).toBeLessThan(0.14);
  });
  it("ends the march bent double, then comes back up", () => { const head = over("a.march", (b) => at("a.march", b, "head", HEAD)[1]); expect(Math.min(...head)).toBeLessThan(1.25); expect(head[0]).toBeGreaterThan(1.45); });
  it("folds until the head is down by the waist", () => expect(Math.min(...over("a.fold", (b) => at("a.fold", b, "head", HEAD)[1]))).toBeLessThan(1.1));
  it("points at the sky", () => { for (const y of over("a.sky", (b) => at("a.sky", b, "hand.L", HAND_L)[1])) expect(y).toBeGreaterThan(1.75); });
  it("reaches down off the stage to the front row's hands", () => { const y = over("a.edge", (b) => at("a.edge", b, "hand.L", HAND_L)[1]); expect(Math.min(...y)).toBeLessThan(0.45); });
  it("skips off the ground between beats, one knee up", () => { expect(at("a.skip", 1.65, "foot.L", [0.092, 0.085, -0.012])[1]).toBeGreaterThan(0.2); expect(at("a.skip", 2, "foot.L", [0.092, 0.085, -0.012])[1]).toBeLessThan(0.14); });
  it("chops the air on every beat: hands high between, down on it", () => { for (const b of [1, 2, 3]) expect(at("c.chop", b - 0.4, "hand.R", [-0.66, 0.99, 0])[1]).toBeGreaterThan(at("c.chop", b + 0.12, "hand.R", [-0.66, 0.99, 0])[1] + 0.2); });
  it("keeps the microphone at the mouth through the march and the fold", () => {
    for (const n of ["a.march", "a.fold", "a.fling", "a.strut", "a.sky"]) for (let b = 0; b < 8; b += 0.5) { const mic = at(n, b, "hand.R", [-0.62, 1.005, 0.128]), mouth = at(n, b, "head", [0, 1.62, 0.12]); expect(Math.hypot(mic[0] - mouth[0], mic[1] - mouth[1], mic[2] - mouth[2]), `${n} ${b}`).toBeLessThan(0.17); }
  });
  it("opens every drop with the march", () => expect(lead("drop", 0, 1, 4)).toBe("a.march"));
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
      expect(life[0]!.y).toBeLessThan(1.4); expect(life.some((g) => g!.y === 2.2 && g!.z < 5)).toBe(true); expect(life.some((g) => g!.clip.startsWith("i.") && g!.clip !== "i.climb" && g!.y > 2.3)).toBe(true); expect(life[life.length - 1]!.z).toBeGreaterThan(14); expect(at(i, INVASION)).toBeNull();
    }
  });
  it("moves like people: no teleporting", () => {
    const hip = (g: { y: number; tip: number; size: number }) => g.y + (g.tip ? 0 : 0.95 * 1.02); // lying down they are placed by the hips, standing by the feet
    for (let i = 0; i < 20; i++) for (let t = 0; t < INVASION; t += 1 / 30) { const a = at(i, t), b = at(i, t + 1 / 30); if (a && b) expect(Math.hypot(a.x - b.x, hip(a) - hip(b), a.z - b.z), `${i} ${t} ${a.clip} ${b.clip}`).toBeLessThan(0.5); }
  });
  it("leaves the performer room, and never stands where their platform comes up", () => { for (let night = 0; night < 25; night++) for (let i = 0; i < 20; i++) for (let t = 0; t < INVASION; t += 0.5) { const g = invader(i, night, t); if (g && g.z < 5.3 && g.z > 0.7) expect(Math.abs(g.x), `${i} ${t}`).toBeGreaterThan(2.7); } });
  it("gives them space", () => { for (let i = 0; i < 20; i++) for (let t = 0; t < INVASION; t += 0.1) { const g = at(i, t); if (g && g.z < 7) expect(Math.hypot(g.x, g.z - 3)).toBeGreaterThan(1); } });
  it("surfers and divers are carried, then set down", () => { expect(surfer(3, 0.5)!.y).toBeGreaterThan(1.7); expect(surfer(3, 1)).toBeNull(); });
  it("do this song's gesture in the loud moods, and nothing else changes", () => {
    for (const mood of ["jump", "hands", "both"]) { const m = crowdMoves(mood, "c.chop"); expect(m).toHaveLength(8); expect(m.filter((x) => x === "c.chop").length, mood).toBeGreaterThanOrEqual(2); }
    expect(crowdMoves("lights", "c.chop")).toEqual(CROWD_MOVES.lights); expect(crowdMoves("jump", null)).toEqual(CROWD_MOVES.jump);
  });
});
