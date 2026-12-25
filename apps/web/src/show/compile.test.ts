import { describe, expect, it } from "vitest";
import { compileShow, measureEnergy } from "./compile";
import { song } from "./fixture";
import { CONCEPTS, LANES, SHOTS, type Treatment } from "./plan";

const T: Treatment = {
  universe: "Glass Fair", logline: "A fairground made of glass.", palette: ["#ff2f6d", "#ffb347", "#ffffff"], sky: "stars",
  screens: ["petals", "kaleido", "live"], live: "thermal", light: "hard", camera: "broadcast", dance: "rage", fx: "trails", concepts: ["portal", "earthquake"],
};
const meta = { key: "lib-1", title: "A song", artist: "Someone" };
const plan = (o: Partial<Parameters<typeof compileShow>[3]> = {}, t: Partial<Treatment> = {}, s = song()) => compileShow(meta, s, { ...T, ...t }, { act: 2, night: 0, ...o });
const on = (p: ReturnType<typeof plan>, lane: string) => p.cues.filter((c) => c.lane === lane);

describe("the picture effect", () => {
  it("waits for the drop's big idea to be seen when it would hide it, and lands on the hit when it wouldn't", () => {
    const gap = (fx: "kaleido" | "trails") => { const p = plan({}, { fx }), c = p.cues.find((x) => x.lane === "fx")!; return c.t - p.drops.filter((d) => d.t <= c.t + 0.01).at(-1)!.t; };
    expect(gap("kaleido")).toBeGreaterThan(3);
    expect(gap("trails")).toBeLessThan(0.01);
  });
});

describe("a show file", () => {
  it("is the same every time it is made", () => expect(plan()).toEqual(plan()));

  it("gives every cue a place in the song, a lane and a reason", () => {
    const p = plan();
    expect(p.cues.length).toBeGreaterThan(30);
    for (const c of p.cues) {
      expect(LANES).toContain(c.lane);
      expect(c.why.length, c.id).toBeGreaterThan(8);
      expect(c.t).toBeGreaterThanOrEqual(0);
      expect(c.t).toBeLessThan(p.duration);
      expect(c.level).toBeGreaterThan(0);
      expect(c.level).toBeLessThanOrEqual(1);
    }
    expect(new Set(p.cues.map((c) => c.id)).size).toBe(p.cues.length);
    expect(p.cues.map((c) => c.t)).toEqual(p.cues.map((c) => c.t).sort((a, b) => a - b));
  });

  it("lands each big idea exactly on its drop, in the treatment's order", () => {
    const s = song(), p = plan();
    expect(p.drops.map((d) => d.concept)).toEqual(["portal", "earthquake"]);
    for (const d of s.drops) expect(on(p, "stage").some((c) => Math.abs(c.t - d.t) < 0.001)).toBe(true);
  });

  it("never spends more than three big ideas, however many drops there are", () => {
    const many = song({ parts: Array.from({ length: 6 }, () => [["build", 8, 0.3], ["drop", 8, 0.9]] as ["build" | "drop", number, number][]).flat() });
    const p = plan({}, { concepts: [...CONCEPTS] }, many);
    expect(new Set(p.drops.map((d) => d.concept).filter(Boolean)).size).toBeLessThanOrEqual(3);
  });

  it("goes dark and quiet just before a drop, so the drop has somewhere to come from", () => {
    const s = song(), p = plan();
    for (const d of s.drops) {
      const dark = on(p, "light").filter((c) => c.kind === "dark" && c.t < d.t).at(-1)!;
      expect(d.t - dark.t).toBeLessThan(2);
    }
  });

  it("keeps confetti for the last drop and fire out of the quiet parts", () => {
    const p = plan(), last = p.drops.at(-1)!;
    const confetti = on(p, "pyro").filter((c) => c.kind === "confetti");
    expect(confetti.length).toBe(1);
    expect(confetti[0].t).toBeGreaterThanOrEqual(last.t);
    for (const q of p.sections.filter((x) => x.label === "break" || x.label === "intro"))
      expect(on(p, "pyro").filter((c) => c.t >= q.start && c.t < q.end - 0.01)).toEqual([]);
  });

  it("holds a quiet act below a peak act", () => {
    const top = (act: number) => Math.max(...plan({ act }).sections.map((s) => s.intensity));
    expect(top(4)).toBeLessThan(top(5));
    expect(on(plan({ act: 4 }), "pyro").length).toBeLessThan(on(plan({ act: 5 }), "pyro").length);
  });

  it("cuts cameras faster in a drop than in a verse, and never to the angle it is already on", () => {
    const p = plan(), cuts = on(p, "camera");
    const per = (label: string) => { const s = p.sections.find((x) => x.label === label)!; return cuts.filter((c) => c.t >= s.start && c.t < s.end).length / s.bars; };
    expect(per("drop")).toBeGreaterThan(per("verse"));
    cuts.forEach((c, i) => { expect(SHOTS).toContain(c.kind); if (i) expect(c.kind).not.toBe(cuts[i - 1].kind); });
    expect(new Set(cuts.map((c) => c.kind)).size).toBeGreaterThan(6);
  });

  it("keeps the drops where they are but changes the cameras and surprises on another night", () => {
    const a = plan({ night: 1 }), b = plan({ night: 2 });
    expect(on(a, "stage")).toEqual(on(b, "stage"));
    expect(on(a, "light")).toEqual(on(b, "light"));
    expect(on(a, "camera").map((c) => c.kind)).not.toEqual(on(b, "camera").map((c) => c.kind));
    expect(on(a, "wild")).not.toEqual(on(b, "wild"));
  });

  it("covers a song with no drops at all", () => {
    const p = plan({}, {}, song({ parts: [["intro", 4, 0.3], ["verse", 16, 0.5], ["chorus", 16, 0.8], ["outro", 8, 0.2]] }));
    expect(p.drops).toEqual([]);
    expect(on(p, "light").length).toBeGreaterThan(2);
    expect(on(p, "stage").length).toBeGreaterThan(0);
  });

  it("copes with a song it could find no beat in", () => {
    const p = plan({}, {}, { ...song(), beats: [], downbeats: [], sections: [], drops: [] });
    expect(p.cues.length).toBeGreaterThan(3);
  });
});

describe("energy", () => {
  it("puts a loud song with drops above a soft one without", () => {
    const loud = measureEnergy(song()), soft = measureEnergy({ ...song({ parts: [["verse", 40, 0.4]], level: 0.6 }), lufs: -19 });
    expect(loud).toBeGreaterThan(soft + 2);
    for (const v of [loud, soft]) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(10); }
  });
});

describe("a long run of verses", () => {
  it("keeps moving: something you can see changes at least every nine bars", () => {
    const s = song({ parts: [["intro", 4, 0.2], ["verse", 8, 0.6], ["verse", 8, 0.6], ["verse", 24, 0.5], ["verse", 8, 0.6], ["outro", 4, 0.1]] });
    const p = plan({}, {}, s), bar = (60 / s.bpm) * 4;
    const at = p.cues.filter((c) => ["light", "screen", "dancers"].includes(c.lane) && c.t >= bar * 4 - 0.01 && c.t <= bar * 52 + 0.01).map((c) => c.t).sort((a, b) => a - b);
    const gaps = at.slice(1).map((t, i) => (t - at[i]) / bar);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(9);
  });
  it("does the same for choruses, and counts in seconds when the song is slow", () => {
    const s = song({ bpm: 74, parts: [["intro", 4, 0.2], ["chorus", 4, 0.7], ["chorus", 16, 0.7], ["chorus", 8, 0.7], ["verse", 15, 0.5], ["outro", 4, 0.1]] });
    const bar = (60 / 74) * 4, p = plan({}, {}, s);
    const at = p.cues.filter((c) => ["light", "screen", "dancers"].includes(c.lane) && c.t >= bar * 4 - 0.01 && c.t <= bar * 47 + 0.01).map((c) => c.t).sort((a, b) => a - b);
    expect(Math.max(...at.slice(1).map((t, i) => t - at[i]))).toBeLessThan(28);
  });
});
