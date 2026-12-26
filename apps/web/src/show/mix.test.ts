import { describe, expect, it } from "vitest";
import { song } from "./fixture";
import { musicEnds, planMix } from "./mix";

const quietEnd = () => { const s = song(); s.env.energy = s.env.energy.map((v, i) => (i / 16 > s.duration - 5 ? 0 : v)); return s; };

describe("how the sound goes from one song to the next", () => {
  it("hears where the music really ends, not where the file does", () => {
    const s = quietEnd();
    expect(musicEnds(s)).toBeGreaterThan(s.duration - 6);
    expect(musicEnds(s)).toBeLessThan(s.duration - 4);
  });
  it("lands the new song's first bar on a bar of the old one when the tempos agree", () => {
    const a = song({ bpm: 140 }), b = song({ bpm: 142 });
    b.downbeats = b.downbeats.map((t) => t + 0.4);
    const m = planMix(a, b, "beatmatch");
    const lands = m.leave! + b.downbeats[0] / m.rate;
    expect(Math.min(...a.downbeats.map((d) => Math.abs(d - lands)))).toBeLessThan(0.001);
    expect(m.leave! + m.tail).toBeLessThanOrEqual(musicEnds(a) + 0.001);
    expect(m.rate).toBeCloseTo(140 / 142, 3);
  });
  it("counts half and double time as the same tempo", () => expect(planMix(song({ bpm: 140 }), song({ bpm: 71 }), "beatmatch").rate).toBeCloseTo(70 / 71, 3));
  it("never bends a song far enough to hear it", () => expect(Math.abs(planMix(song({ bpm: 140 }), song({ bpm: 100 }), "beatmatch").rate - 1)).toBeLessThanOrEqual(0.05));
  it("leaves a real gap for silence and a blackout, and none for the others", () => {
    for (const k of ["silence", "blackout", "ember"] as const) { const m = planMix(song(), song(), k); expect(m.gap).toBeGreaterThan(0.5); expect(m.tail).toBe(0); }
    for (const k of ["beatmatch", "afterglow", "tunnel"] as const) { const m = planMix(song(), song(), k); expect(m.gap).toBe(0); expect(m.tail).toBeGreaterThan(3); }
  });
  it("plays out a song too short to mix", () => expect(planMix(song({ parts: [["verse", 8, 0.5]] }), song(), "tunnel").leave).toBeNull());
  it("still works when the next song hasn't been analysed", () => { const m = planMix(song(), null, "tunnel"); expect(m.rate).toBe(1); expect(m.leave).toBeGreaterThan(0); });
});
