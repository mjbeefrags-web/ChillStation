import { describe, expect, it } from "vitest";
import { ACTS, arrange, ceiling } from "./acts";
import { pickTransition } from "./transitions";

const songs = Array.from({ length: 21 }, (_, i) => ({ id: i, energy: 1 + (i % 10), bpm: 70 + ((i * 13) % 80) }));

describe("the night's running order", () => {
  it("uses every song once", () => expect(arrange(songs).map((x) => x.song.id).sort((a, b) => a - b)).toEqual(songs.map((s) => s.id)));
  it("runs the seven acts in order", () => {
    const acts = arrange(songs).map((x) => x.act);
    expect(acts).toEqual([...acts].sort((a, b) => a - b));
    expect(new Set(acts).size).toBe(7);
  });
  it("puts the hardest songs in the peaks and the softest in the intermission and release", () => {
    const by = arrange(songs), avg = (a: number) => { const x = by.filter((b) => b.act === a).map((b) => b.song.energy); return x.reduce((p, c) => p + c, 0) / x.length; };
    expect(avg(5)).toBeGreaterThan(avg(2));
    expect(avg(4)).toBeLessThan(avg(3));
    expect(avg(6)).toBeLessThan(avg(5));
    expect(avg(5)).toBeGreaterThan(avg(1));
  });
  it("still makes sense with only a few songs", () => {
    expect(arrange(songs.slice(0, 1)).length).toBe(1);
    expect(arrange([])).toEqual([]);
    const three = arrange(songs.slice(0, 3)).map((x) => x.act);
    expect(three).toEqual([...three].sort((a, b) => a - b));
  });
  it("is not flat out all night", () => {
    expect(ceiling(4)).toBeLessThan(ceiling(2));
    expect(ceiling(5)).toBe(1);
    expect(ACTS.length).toBe(7);
  });
});

describe("from one song to the next", () => {
  const s = (bpm: number, energy: number, act = 3) => ({ bpm, energy, act });
  it("rides the beat across when the tempos agree, counting half and double time", () => {
    expect(pickTransition(s(140, 8), s(141, 8)).kind).toBe("beatmatch");
    expect(pickTransition(s(70, 8), s(140, 8)).kind).toBe("beatmatch");
  });
  it("drops into silence before something much harder", () => expect(pickTransition(s(90, 4), s(140, 9)).kind).toBe("silence"));
  it("lets a hard song ring out into a soft one", () => expect(pickTransition(s(140, 9), s(82, 3)).kind).toBe("afterglow"));
  it("goes through the tunnel when nothing matches", () => expect(pickTransition(s(100, 7), s(133, 7)).kind).toBe("tunnel"));
  it("ends an act with a blackout", () => expect(pickTransition(s(100, 7, 3), s(133, 6, 4)).kind).toBe("blackout"));
  it("brings the next act in on fire when it's a hard one", () => { expect(pickTransition(s(100, 7, 3), s(133, 9, 4)).kind).toBe("ember"); expect(pickTransition(s(100, 7, 3), s(133, 5, 4)).kind).toBe("blackout"); });
  it("always says how long and why", () => { const x = pickTransition(s(100, 7), s(133, 7)); expect(x.seconds).toBeGreaterThan(0); expect(x.why.length).toBeGreaterThan(8); });
});
