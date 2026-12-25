import { describe, expect, it } from "vitest";
import { headline } from "./headline";

const song = (id: number, title: string, energy: number, o: { bpm?: number; lufs?: number; is8d?: boolean } = {}) => ({ id, title, artist: "Someone", energy, bpm: 120, lufs: -9, is8d: false, ...o });

describe("the headline set", () => {
  it("plays each song once and keeps the ordinary mix over an 8D copy", () => {
    const ids = headline([song(1, "One (8D)", 7, { is8d: true }), song(2, "One", 7), song(3, "Two", 5)]).map((s) => s.song.id);
    expect([...ids].sort()).toEqual([2, 3]);
  });
  it("leaves out recordings with nothing on them", () => expect(headline([song(1, "One", 1, { lufs: -48 }), song(2, "Two", 5)]).map((s) => s.song.id)).toEqual([2]));
  it("takes the strongest spread when there are more songs than fit, not just the first ones", () => {
    const set = headline(Array.from({ length: 60 }, (_, i) => song(i, `S${i}`, 1 + (i % 10))), 21);
    expect(set.length).toBe(21);
    expect(new Set(set.map((s) => s.act)).size).toBe(7);
    const e = set.map((s) => s.song.energy);
    expect(Math.min(...e)).toBeLessThan(5);
    expect(Math.max(...e)).toBe(10);
  });
});
