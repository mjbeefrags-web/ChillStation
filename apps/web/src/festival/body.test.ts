import { describe, expect, test } from "vitest";
import { Body, blocked, carryPoint, FIELD, jumpGrade, NO_INPUT, type Scene } from "./body";

const calm: Scene = { energy: 0, kick: 0, beatPhase: 0.5, onBeat: false, wild: false, gentle: false };
const wild: Scene = { energy: 1, kick: 1, beatPhase: 0, onBeat: true, wild: true, gentle: false };
const run = (b: Body, secs: number, input = NO_INPUT, scene = calm, dt = 1 / 60) => {
  for (let t = 0; t < secs; t += dt) b.step(dt, input, scene);
};

describe("walking", () => {
  test("forward goes where you look", () => {
    const b = new Body();
    const z = b.z;
    b.yaw = 0; // facing the stage
    run(b, 1, { ...NO_INPUT, fwd: 1 });
    expect(b.z).toBeLessThan(z - 1);
  });
  test("you can't walk through the runway, the stage or out of the field", () => {
    for (const [fwd, strafe] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, -1], [1, 1]]) {
      const b = new Body();
      run(b, 60, { ...NO_INPUT, fwd, strafe });
      expect(blocked(b.x, b.z)).toBe(false);
    }
  });
  test("sliding along the runway still moves you", () => {
    const b = new Body();
    run(b, 20, { ...NO_INPUT, strafe: -1 });
    const z = b.z;
    run(b, 1.5, { ...NO_INPUT, strafe: -1, fwd: 1 });
    expect(b.z).toBeLessThan(z - 0.5);
  });
});

describe("jumping", () => {
  test("leaves the ground and lands", () => {
    const b = new Body();
    b.step(1 / 60, { ...NO_INPUT, jump: true }, calm);
    let top = 0;
    for (let i = 0; i < 90; i++) { b.step(1 / 60, NO_INPUT, calm); top = Math.max(top, b.y); }
    expect(top).toBeGreaterThan(0.25);
    expect(b.y).toBe(0);
  });
  test("on the beat counts, off the beat doesn't", () => {
    expect(jumpGrade(0.02)).toBe(true);
    expect(jumpGrade(0.95)).toBe(true);
    expect(jumpGrade(0.5)).toBe(false);
  });
  test("a run of beats builds, a miss ends it", () => {
    const b = new Body();
    for (let i = 0; i < 4; i++) { b.step(1 / 60, { ...NO_INPUT, jump: true }, { ...calm, beatPhase: 0.02 }); run(b, 1.2); }
    expect(b.streak).toBe(4);
    b.step(1 / 60, { ...NO_INPUT, jump: true }, { ...calm, beatPhase: 0.5 });
    expect(b.streak).toBe(0);
  });
});

describe("the crowd", () => {
  test("moves you when it goes wild", () => {
    const b = new Body(() => 0.3); // hits land
    const [x, z] = [b.x, b.z];
    for (let i = 0; i < 240; i++) b.step(1 / 60, NO_INPUT, { ...wild, onBeat: i % 28 === 0 });
    expect(Math.hypot(b.x - x, b.z - z)).toBeGreaterThan(0.3);
  });
  test("leaves you alone in gentle mode", () => {
    const b = new Body(() => 0.3);
    const [x, z] = [b.x, b.z];
    for (let i = 0; i < 240; i++) b.step(1 / 60, NO_INPUT, { ...wild, gentle: true, onBeat: i % 28 === 0 });
    expect(Math.hypot(b.x - x, b.z - z)).toBeLessThan(0.01);
    expect(b.roll).toBe(0);
    expect(b.down).toBe(0);
  });
  test("if you go down, you're lifted back up", () => {
    const b = new Body();
    b.fall();
    run(b, 0.6);
    expect(b.down).toBeGreaterThan(0.5);
    run(b, 3);
    expect(b.down).toBeLessThan(0.02);
  });
  test("a push throws you forward and can't be held down", () => {
    const b = new Body();
    expect(b.step(1 / 60, { ...NO_INPUT, push: true }, calm).pushed).toBe(true);
    expect(b.step(1 / 60, { ...NO_INPUT, push: true }, calm).pushed).toBe(false);
  });
});

describe("carryPoint", () => {
  test("goes round over the crowd, never over the runway or stage", () => {
    for (let u = 0; u < 1; u += 0.002) {
      const p = carryPoint(u);
      expect(blocked(p.x, p.z)).toBe(false);
    }
  });
  test("is one smooth loop", () => {
    for (let u = 0; u < 1; u += 0.002) {
      const a = carryPoint(u), b = carryPoint((u + 0.002) % 1);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1);
    }
    expect(FIELD.endZ).toBeGreaterThan(FIELD.stageZ);
  });
});
