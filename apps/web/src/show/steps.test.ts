import { describe, expect, it } from "vitest";
import { MOVES } from "./plan";
import { SIGNATURES, slotsOf, stepsFor } from "./steps";

const album = (id: number, n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ id: id * 100 + i, album_id: id, track_number: from + i }));

describe("moves that belong to one song", () => {
  it("only names moves that exist", () => { for (let i = 0; i < 40; i++) { const s = stepsFor(i); for (const m of [s.signature, s.second, s.soft]) expect(MOVES).toContain(m); } });
  it("gives every song on a seventeen song album a signature nobody else on it has", () => {
    for (let id = 1; id < 30; id++) { const m = slotsOf(album(id, 17)), sig = [...m.values()].map((v) => stepsFor(v).signature); expect(new Set(sig).size, `${id}`).toBe(17); }
  });
  it("still tells songs apart on an album with more songs than moves", () => { const m = slotsOf(album(4, 32)), all = [...m.values()].map((v) => { const s = stepsFor(v); return `${s.signature}+${s.second}`; }); expect(new Set(all).size).toBe(32); });
  it("goes by the order on the record, whatever order the library is in", () => { const a = album(3, 9), b = [...a].reverse(); expect([...slotsOf(b)].sort()).toEqual([...slotsOf(a)].sort()); });
  it("does not start every album with the same move", () => { const first = new Set(Array.from({ length: 12 }, (_, i) => stepsFor(slotsOf(album(i + 1, 5)).get((i + 1) * 100)!).signature)); expect(first.size).toBeGreaterThan(5); });
  it("never has the second move be the signature", () => { for (let i = 0; i < 400; i++) { const s = stepsFor(i); expect(s.second).not.toBe(s.signature); expect(s.soft).not.toBe(s.signature); } });
  it("has more signatures than Astroworld has songs", () => expect(new Set(SIGNATURES).size).toBeGreaterThanOrEqual(17));
});
