import { describe, expect, it } from "vitest";
import { OPEN, swallow } from "./hole";

describe("the black hole", () => {
  const run = (fall: number) => Array.from({ length: 400 }, (_, i) => ({ t: (i / 399) * (fall + OPEN), ...swallow((i / 399) * (fall + OPEN), fall) }));
  it("pulls harder and harder, and has eaten everything exactly when the drop lands", () => {
    for (const fall of [2, 4]) {
      const before = run(fall).filter((s) => s.t <= fall); let pull = -1, size = -1;
      for (const s of before) { expect(s.pull).toBeGreaterThanOrEqual(pull); expect(s.size).toBeGreaterThanOrEqual(size); pull = s.pull; size = s.size; }
      expect(swallow(0, fall).pull).toBe(0);
      expect(swallow(fall * 0.5, fall).pull).toBeLessThan(0.5);
      expect(swallow(fall - 0.001, fall).size).toBeGreaterThan(0.99);
    }
  });
  it("lets the new world out as a ring that crosses the whole picture, once", () => {
    const after = run(3).filter((s) => s.t > 3); let out = 0;
    for (const s of after) { expect(s.out).toBeGreaterThanOrEqual(out); out = s.out; }
    expect(swallow(3 + OPEN, 3)).toEqual({ pull: 0, size: 0, out: 1, on: false });
  });
  it("is nothing at all when it isn't there", () => {
    expect(swallow(-1, 3).on).toBe(false);
    expect(swallow(99, 3).on).toBe(false);
    expect(swallow(1, 0).on).toBe(false);
  });
});
