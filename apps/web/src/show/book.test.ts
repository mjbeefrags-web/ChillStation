import { describe, expect, it } from "vitest";
import { actFor, buildShow, isEdit, matchPack } from "./book";
import { song } from "./fixture";
import { autoTreatment, songKey } from "./treatment";

const meta = { key: "lib-1", title: "A song", artist: "Someone" };

describe("the show book", () => {
  it("makes a show with nothing written for the song", () => {
    const p = buildShow(meta, song(), null, { night: 0 });
    expect(p.treatment.by).toBe("auto");
    expect(p.cues.length).toBeGreaterThan(20);
    expect(p.act).toBe(actFor(p.energy));
  });
  it("prefers what a person wrote, and the act they chose over the running order's", () => {
    const t = { ...autoTreatment("x", 8), universe: "My room" };
    expect(buildShow(meta, song(), { v: 1, treatment: t, act: 6 }, { night: 0, act: 3 })).toMatchObject({ act: 6, treatment: { universe: "My room" } });
    expect(buildShow(meta, song(), { v: 1, treatment: t }, { night: 0, act: 3 }).act).toBe(3);
  });
  it("sends quiet songs to the quiet acts and the hardest to the peak", () => { expect([4, 6]).toContain(actFor(3)); expect(actFor(9.6)).toBe(5); });
  it("takes nothing broken from the station", () => {
    expect(isEdit({ v: 1 })).toBe(true);
    expect(isEdit({ v: 1, act: 3, off: ["a"], treatment: autoTreatment("x", 8) })).toBe(true);
    for (const bad of [null, [], {}, { v: 2 }, { v: 1, act: 9 }, { v: 1, act: 1.5 }, { v: 1, off: [3] }, { v: 1, treatment: { universe: "x" } }]) expect(isEdit(bad), JSON.stringify(bad)).toBe(false);
  });
  it("finds the songs in a pack however the files were tagged", () => {
    const t = autoTreatment("x", 8), pack = { [songKey("Night Bus", "Someone")]: t };
    const songs = [{ id: 4, title: "Night Bus (Remastered)", artist: "Someone, Another" }, { id: 5, title: "Else", artist: "Someone" }, { id: 6, title: "NIGHT BUS", artist: "Someone" }];
    expect(matchPack(pack, songs).map((m) => m.song.id)).toEqual([4, 6]);
  });
});
