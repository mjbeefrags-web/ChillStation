import { describe, expect, it } from "vitest";
import { feelings, turnBar, weaves } from "./feeling";
import { song } from "./fixture";

const kinds = (o: Partial<Parameters<typeof feelings>[0]>) => feelings({ label: "drop", bars: 16, turn: 8, flies: false, weave: false, loud: true, again: false, ...o });

describe("rage and euphoria", () => {
  it("starts a hard drop as rage, lets it open into euphoria, and ends with both at once", () => expect(kinds({ bars: 24 })).toEqual([{ bar: 0, kind: "rage" }, { bar: 8, kind: "euphoria" }, { bar: 16, kind: "both" }]));
  it("has a flying drop start euphoric and then go off", () => expect(kinds({ flies: true, bars: 16 })).toEqual([{ bar: 0, kind: "euphoria" }, { bar: 8, kind: "both" }]));
  it("still gets both into a short drop", () => expect(kinds({ bars: 8, turn: 4 }).map((x) => x.kind)).toEqual(["rage", "both"]));
  it("leaves a scrap of a drop alone", () => expect(kinds({ bars: 4, turn: 4 })).toEqual([{ bar: 0, kind: "rage" }]));
  it("goes back and forth more for the artists it suits", () => {
    expect(kinds({ weave: true, bars: 16 }).map((x) => x.kind)).toEqual(["rage", "euphoria", "both"]);
    expect(kinds({ weave: true, bars: 32 }).length).toBeGreaterThan(kinds({ bars: 32 }).length);
    expect(kinds({ weave: true, label: "chorus", bars: 8 }).at(-1)!.kind).toBe("both");
  });
  it("sings the chorus with hands up, and keeps quiet parts calm", () => { expect(kinds({ label: "chorus", bars: 8 })[0].kind).toBe("euphoria"); for (const l of ["intro", "break", "outro", "build"] as const) expect(kinds({ label: l, bars: 8 })[0].kind).toBe("calm"); });
  it("always starts on the first bar, moves forward, stays inside the part and never repeats itself", () => {
    for (const weave of [true, false]) for (const flies of [true, false]) for (const label of ["drop", "chorus", "verse", "build"] as const) for (let bars = 1; bars < 48; bars++) for (const turn of [4, 8, 12]) {
      const f = kinds({ weave, flies, label, bars, turn }); expect(f[0].bar).toBe(0);
      f.slice(1).forEach((x, i) => { expect(x.bar).toBeGreaterThan(f[i].bar); expect(x.bar).toBeLessThan(bars); expect(x.kind).not.toBe(f[i].kind); });
    }
  });
  it("knows who it is for, guests or not", () => { expect(weaves("Travis Scott")).toBe(true); expect(weaves("Travis Scott, Drake")).toBe(true); expect(weaves("Somebody Else")).toBe(false); });
});

describe("where the song itself turns", () => {
  const s = song(), bar = (60 / s.bpm) * 4, d = s.drops[0].t, at = (b: number) => d + b * bar;
  it("is half way when nothing in the song says otherwise", () => expect(turnBar(s, at, 16)).toBe(8));
  it("is where the voice and the highs take over from the bass", () => {
    const env = { ...s.env, vocal: s.env.vocal.map((_, i) => (i / s.env.fps >= at(4) ? 250 : 60)), bass: s.env.bass.map((_, i) => (i / s.env.fps >= at(4) ? 90 : 250)) };
    expect(turnBar({ ...s, env }, at, 16)).toBe(4);
  });
});
