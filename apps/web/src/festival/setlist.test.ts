import { describe, expect, test } from "vitest";
import { Encore, DROP_KINDS, pickDrop, runBackPlan, wordTimes, type DropKind } from "./setlist";

const bars = Array.from({ length: 101 }, (_, i) => i * 2); // a bar every 2 s
const drops = [{ t: 40 }, { t: 120 }];

describe("pickDrop", () => {
  test("never gives the same drop twice in a row", () => {
    for (let seed = 0; seed < 40; seed++) {
      let prev: DropKind | null = null;
      for (let n = 0; n < 30; n++) {
        const kind = pickDrop(seed, n, prev, true);
        expect(kind).not.toBe(prev);
        prev = kind;
      }
    }
  });
  test("is the same show every time you play the song", () => {
    expect(pickDrop(7, 3, "slam", true)).toBe(pickDrop(7, 3, "slam", true));
  });
  test("uses every kind across a few songs", () => {
    const seen = new Set<DropKind>();
    for (let seed = 0; seed < 20; seed++) for (let n = 0; n < 5; n++) seen.add(pickDrop(seed, n, null, true));
    expect([...seen].sort()).toEqual([...DROP_KINDS].sort());
  });
  test("never swallows you into another world when worlds are off", () => {
    for (let seed = 0; seed < 60; seed++) for (let n = 0; n < 8; n++) expect(pickDrop(seed, n, null, false)).not.toBe("swallow");
  });
});

describe("runBackPlan", () => {
  test("is not offered before the first drop", () => {
    expect(runBackPlan(bars, drops, 39.9, 0)).toBeNull();
  });
  test("goes back to a bar line before the drop you just had", () => {
    const p = runBackPlan(bars, drops, 45, 0)!;
    expect(p.drop).toBe(40);
    expect(p.to).toBeLessThan(40);
    expect(bars).toContain(p.to);
  });
  test("waits for the next bar line, so the beat never trips", () => {
    expect(runBackPlan(bars, drops, 45, 0)!.at).toBe(46);
    // too close to jump cleanly: take the bar after
    expect(runBackPlan(bars, drops, 45.98, 0)!.at).toBe(48);
  });
  test("comes back quicker each time", () => {
    const len = [0, 1, 2, 3, 9].map((l) => 120 - runBackPlan(bars, drops, 125, l)!.to);
    for (let i = 1; i < len.length; i++) expect(len[i]).toBeLessThanOrEqual(len[i - 1]);
    expect(len[4]).toBeGreaterThanOrEqual(2);
    expect(len[0]).toBeGreaterThan(len[3]);
  });
  test("stops being offered once the drop is long gone", () => {
    expect(runBackPlan(bars, [{ t: 40 }], 140, 0)).toBeNull();
  });
  test("survives a drop in the opening bars and an empty song", () => {
    expect(runBackPlan(bars, [{ t: 2 }], 5, 0)!.to).toBe(0);
    expect(runBackPlan([], [], 5, 0)).toBeNull();
  });
});

describe("wordTimes", () => {
  test("covers the words in order without gaps going backwards", () => {
    const w = wordTimes("run it back one more time", 10, 13);
    expect(w.map((x) => x.word)).toEqual(["run", "it", "back", "one", "more", "time"]);
    expect(w[0].t0).toBe(10);
    for (let i = 1; i < w.length; i++) expect(w[i].t0).toBeCloseTo(w[i - 1].t1);
    expect(w[5].t1).toBeLessThanOrEqual(13);
  });
  test("longer words take longer", () => {
    const [a, b] = wordTimes("a constellation", 0, 2);
    expect(b.t1 - b.t0).toBeGreaterThan(a.t1 - a.t0);
  });
  test("doesn't stretch a short line across a long gap", () => {
    const w = wordTimes("hey you", 0, 20);
    expect(w[1].t1).toBeLessThan(2.5);
  });
  test("an empty line has no words", () => {
    expect(wordTimes("  ", 0, 4)).toEqual([]);
  });
});

describe("Encore", () => {
  const plan = (drop: number) => ({ at: drop + 4, to: drop - 8, drop });
  test("counts how often the same drop was run back", () => {
    const e = new Encore();
    expect(e.levelFor(plan(60))).toBe(0);
    e.took(plan(60));
    expect(e.levelFor(plan(60))).toBe(1);
    e.took(plan(60));
    expect(e.levelFor(plan(60))).toBe(2);
  });
  test("starts again on another drop, or another song", () => {
    const e = new Encore();
    e.took(plan(60));
    expect(e.levelFor(plan(120))).toBe(0);
    e.reset();
    expect(e.levelFor(plan(60))).toBe(0);
  });
});
