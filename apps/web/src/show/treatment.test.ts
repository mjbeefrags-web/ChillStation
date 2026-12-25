import { describe, expect, it } from "vitest";
import { song } from "./fixture";
import { cueSheet } from "./cuesheet";
import { compileShow } from "./compile";
import { CONCEPTS, FX, SCREENS, SKIES } from "./plan";
import { autoTreatment, matchTreatment, readPack, songKey } from "./treatment";

describe("a world for a song nobody has written one for", () => {
  it("is always the same for the same song", () => expect(autoTreatment("Song|Artist", song())).toEqual(autoTreatment("Song|Artist", song())));
  it("only asks for things the festival has", () => {
    for (let i = 0; i < 60; i++) {
      const t = autoTreatment(`Song ${i}|A`, song());
      expect(SKIES).toContain(t.sky);
      t.screens.forEach((x) => expect(SCREENS).toContain(x));
      expect(FX).toContain(t.fx);
      expect(t.concepts.length).toBeGreaterThan(0);
      expect(t.concepts.length).toBeLessThanOrEqual(3);
      t.concepts.forEach((c) => expect(CONCEPTS).toContain(c));
      expect(new Set(t.concepts).size).toBe(t.concepts.length);
    }
  });
  it("differs from song to song", () => {
    const looks = new Set(Array.from({ length: 60 }, (_, i) => { const t = autoTreatment(`Song ${i}|A`, song()); return [t.sky, ...t.screens, t.light, t.concepts].join(); }));
    expect(looks.size).toBeGreaterThan(55);
  });
});

describe("hand-written worlds", () => {
  const T = autoTreatment("x|y", song());
  it("finds a song however its title was tagged", () => {
    expect(songKey("Goose Bumps (feat. Somebody) [Official Audio]", "The Artist & Friend")).toBe(songKey("goose bumps", "the artist"));
    const pack = { [songKey("Goose Bumps", "The Artist")]: T };
    expect(matchTreatment(pack, "goose bumps (8D)", "The Artist")).toBe(T);
    expect(matchTreatment(pack, "another", "The Artist")).toBeNull();
  });
  it("reads a pack back, and leaves out anything it does not understand", () => {
    const good = { ...T, universe: "Good" };
    const { songs, skipped } = readPack(JSON.stringify({ festi: "shows", v: 1, songs: { a: good, b: { ...T, sky: "cheese" }, c: 4 } }));
    expect(Object.keys(songs)).toEqual(["a"]);
    expect(skipped).toEqual(["b", "c"]);
    expect(() => readPack("{}")).toThrow();
    expect(() => readPack("nonsense")).toThrow();
  });
  it("refuses colours that are not colours", () => {
    expect(readPack(JSON.stringify({ festi: "shows", v: 1, songs: { a: { ...T, palette: ["red;}", "#fff", "#fff"] } } })).skipped).toEqual(["a"]);
  });
});

describe("the cue sheet", () => {
  it("prints every section and the time of each drop", () => {
    const s = song(), p = compileShow({ key: "k", title: "A | song", artist: "B" }, s, autoTreatment("k", s), { act: 3, night: 0 });
    const md = cueSheet(p);
    expect(md).toContain("A \\| song");
    expect(md).toContain("1:01"); // the first drop: 36 bars at 140
    for (const h of ["Identity", "Visual direction", "Lighting", "Audio", "Stage and effects", "Timeline"]) expect(md).toContain(h);
  });
});
