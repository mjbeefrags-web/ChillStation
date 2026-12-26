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

  it("goes round in a drop: all of it, the people in it, the performer, right up close", () => {
    for (let night = 0; night < 12; night++) {
      const p = plan({ act: 6, night }), d = p.sections.find((x) => x.label === "drop" && x.bars >= 8)!, shots = on(p, "camera").filter((c) => c.t >= d.start - 0.01 && c.t < d.end - 0.01).map((c) => c.kind).slice(1);
      const wide = ["foh", "wide", "cable", "heli", "drone", "flyover", "reveal", "skim"], people = ["faces", "pit", "phone", "mosh", "flares", "toys", "surfcam", "crowd"];
      expect(shots.length).toBeGreaterThan(2);
      shots.slice(1).forEach((x, i) => { expect(wide.includes(x) && wide.includes(shots[i]), `${shots}`).toBe(false); expect(people.includes(x) && people.includes(shots[i]), `${shots}`).toBe(false); });
    }
  });
  it("doesn't go back to an angle until at least four others have had a turn", () => {
    for (let night = 0; night < 12; night++) { const k = on(plan({ act: 6, night }), "camera").map((c) => c.kind); k.forEach((x, i) => expect(k.slice(Math.max(0, i - 4), i), `${night} ${i} ${k}`).not.toContain(x)); }
  });
  it("uses most of what it has, and spends a good part of the big moments on the crowd", () => {
    const seen = new Set<string>(); let crowd = 0, all = 0; const people = ["faces", "pit", "phone", "mosh", "flares", "toys", "surfcam", "crowd"];
    for (let night = 0; night < 10; night++) { const p = plan({ act: 6, night }); for (const c of on(p, "camera")) { seen.add(c.kind); const s = p.sections.find((x) => c.t >= x.start - 0.01 && c.t < x.end - 0.01); if (s?.label === "drop") { all++; if (people.includes(c.kind)) crowd++; } } }
    expect(seen.size).toBeGreaterThan(24); expect(crowd / all).toBeGreaterThan(0.25); expect(crowd / all).toBeLessThan(0.5);
  });
  it("lifts the performer in the big parts, and has the camera go up with them", () => {
    const p = plan({ act: 6 }, { concepts: ["portal", "rebirth"] }, song({ parts: [["intro", 4, 0.2], ["verse", 8, 0.5], ["chorus", 8, 0.8], ["build", 8, 0.5], ["drop", 16, 0.95], ["verse", 8, 0.5], ["build", 8, 0.5], ["drop", 8, 1], ["outro", 4, 0.2]] }));
    const up = on(p, "stage").filter((c) => c.kind === "lift"), soar = on(p, "camera").filter((c) => c.kind === "soar"); expect(up.length).toBeGreaterThan(1);
    for (const c of up) { expect(c.dur).toBeGreaterThan(6); expect(soar.some((x) => Math.abs(x.t - c.t) < 0.05), `${c.t}`).toBe(true); }
  });
  it("has the dancers in crews for the loud parts", () => { const p = plan(); expect(on(p, "dancers").filter((c) => c.kind.startsWith("crews:")).length).toBeGreaterThan(1); });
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

  it("opens a black hole over the stage before the drops that deserve it, and it lets go on the beat they land", () => {
    const p = plan(), holes = p.cues.filter((c) => c.lane === "wild" && c.kind === "blackhole");
    expect(holes.length).toBeGreaterThan(0);
    expect(holes.length).toBeLessThanOrEqual(Math.ceil(p.drops.length / 2) + 1);
    for (const h of holes) { expect(p.drops.some((d) => Math.abs(d.t - (h.t + h.dur)) < 0.05), `${h.t}+${h.dur}`).toBe(true); expect(h.dur).toBeGreaterThan(1.5); }
  });
});

describe("rage and euphoria in one song", () => {
  const moods = (p: ReturnType<typeof plan>) => on(p, "mood");
  const long = song({ parts: [["intro", 4, 0.2], ["verse", 8, 0.6], ["build", 8, 0.4], ["drop", 24, 0.95], ["break", 8, 0.2], ["build", 8, 0.4], ["drop", 16, 1], ["outro", 4, 0.1]] });
  it("turns a hard drop from one into the other, and then has both", () => {
    const p = plan({ act: 5 }, { concepts: ["portal", "earthquake"] }, long), d = p.sections.find((s) => s.label === "drop")!, k = moods(p).filter((c) => c.t >= d.start - 0.01 && c.t < d.end - 0.01).map((c) => c.kind);
    expect(k).toEqual(["rage", "euphoria", "both"]);
  });
  it("sends the performer up exactly where it opens", () => { const p = plan({ act: 5 }, { concepts: ["portal", "earthquake"] }, long), t = moods(p).find((c) => c.kind === "euphoria")!.t; expect(on(p, "stage").some((c) => c.kind === "lift" && Math.abs(c.t - t) < 0.01)).toBe(true); });
  it("changes the light, the crowd and the sky with it", () => { const p = plan({ act: 5 }, { concepts: ["portal", "earthquake"] }, long), t = moods(p).find((c) => c.kind === "euphoria")!.t; for (const l of ["light", "crowd", "sky"]) expect(on(p, l).some((c) => Math.abs(c.t - t) < 0.01), l).toBe(true); });
  it("switches more often for Travis Scott", () => { const n = (artist: string) => compileShow({ ...meta, artist }, long, T, { act: 5, night: 0 }).cues.filter((c) => c.lane === "mood").length; expect(n("Travis Scott")).toBeGreaterThan(n("Someone")); });
  it("leaves the song calm at the start and at the end", () => { const p = plan({ act: 5 }, {}, long); expect(moods(p)[0].kind).toBe("calm"); expect(moods(p).at(-1)!.kind).toBe("calm"); });
});

describe("a song's own moves", () => {
  const dancing = (slot: number) => on(plan({ slot }), "dancers").map((c) => c.kind.split(":")[1]);
  it("are danced in its big parts, and by no other song on the album", () => { for (let a = 0; a < 17; a++) { const s = plan({ slot: a }).steps.signature; expect(dancing(a), s).toContain(s); for (let b = a + 1; b < 17; b++) expect(plan({ slot: b }).steps.signature).not.toBe(s); } });
  it("are the same every time the song is played", () => expect(plan().steps).toEqual(plan().steps));
});

describe("the performer going in", () => {
  it("happens once at most, on the ground, and never while they are up in the air or about to be", () => {
    let n = 0;
    for (let slot = 0; slot < 18; slot++) for (const act of [3, 5, 7]) {
      const p = plan({ slot, act }), dives = p.cues.filter((c) => c.lane === "wild" && c.kind === "plunge"); expect(dives.length).toBeLessThanOrEqual(1); n += dives.length;
      for (const d of dives) for (const l of on(p, "stage").filter((c) => c.kind === "lift" || c.kind === "ascension" || c.kind === "void")) expect(d.t + d.dur < l.t || d.t > l.t + l.dur, `${slot} ${act}`).toBe(true);
    }
    expect(n).toBeGreaterThan(8);
  });
});

describe("a song inside an album show", () => {
  it("says its name first", () => { const p = plan({ show: { part: null, no: 3, of: 17 } }), c = p.cues.find((x) => x.lane === "wild" && x.kind === "title")!; expect(c.t).toBeLessThan(2); expect(p.show).toEqual({ part: null, no: 3, of: 17 }); });
  it("starts the night in the dark", () => { const p = plan({ show: { part: "open", no: 1, of: 9 } }); expect(p.cues.some((c) => c.lane === "wild" && c.kind === "open" && c.t < 0.5)).toBe(true); });
  it("ends it with everybody on the stage, taking a bow", () => {
    const p = plan({ act: 7, show: { part: "close", no: 9, of: 9 } }), end = p.sections.at(-1)!;
    expect(p.cues.some((c) => c.lane === "wild" && c.kind === "invade")).toBe(true); expect(on(p, "dancers").at(-1)!.kind).toBe("line:bow"); const bow = p.cues.find((c) => c.kind === "bow")!, came = p.cues.filter((c) => c.kind === "invade").at(-1)!; expect(bow.t).toBeGreaterThanOrEqual(end.start - 0.01); expect(bow.t - came.t).toBeGreaterThan(12); // they are up there well before it
    expect(on(p, "mood").at(-1)!.kind).toBe("euphoria"); expect(on(p, "light").at(-1)!.kind).toBe("halo"); expect(on(p, "light").at(-1)!.level).toBeGreaterThan(0.8);
    expect(on(p, "pyro").filter((c) => c.kind === "fireworks" && c.t >= end.start - 0.01).length).toBeGreaterThan(0);
  });
  it("has none of that when the song is just being played", () => { const p = plan(); expect(p.cues.some((c) => ["title", "open", "bow"].includes(c.kind))).toBe(false); expect(p.show).toBeNull(); });
});
