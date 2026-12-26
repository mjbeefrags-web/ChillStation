import { describe, expect, it } from "vitest";
import { albumNight, albumShow } from "./album";

const e = (...x: number[]) => x.map((energy) => ({ energy }));
describe("an album as one show", () => {
  it("keeps the album's own order and gives every song an act", () => { const s = albumShow(e(5, 8, 7, 3, 9, 6, 8, 4, 7)); expect(s).toHaveLength(9); for (const x of s) { expect(x.act).toBeGreaterThanOrEqual(1); expect(x.act).toBeLessThanOrEqual(7); } });
  it("opens with the first song and closes with the last", () => { const s = albumShow(e(5, 8, 7, 3, 9, 6, 8, 4, 7)); expect(s.map((x) => x.part)).toEqual(["open", null, null, null, null, null, null, null, "close"]); expect(s[0].act).toBe(1); expect(s.at(-1)!.act).toBe(7); });
  it("saves everything for the hardest song in the second half", () => expect(albumShow(e(5, 9.5, 7, 3, 9, 6, 8, 4, 7))[4].act).toBe(5));
  it("lets the soft songs be soft", () => { const s = albumShow(e(6, 8, 7, 2.5, 9, 6, 8, 3, 7)); expect(s[3].act).toBe(4); expect(s[7].act).toBe(6); });
  it("finds the softest songs even on a loud album, so the night has somewhere to come down to", () => { const s = albumShow(e(6.5, 8, 7.5, 5.8, 9, 7, 8.2, 6, 7.4, 8, 7.7, 6.9)).map((x) => x.act); expect(s.filter((a) => a === 4 || a === 6).length).toBeGreaterThanOrEqual(2); expect(s.filter((a) => a === 4 || a === 6).length).toBeLessThanOrEqual(4); });
  it("copes with one song, two, and none", () => { expect(albumShow([])).toEqual([]); expect(albumShow(e(5))).toEqual([{ act: 5, part: "close" }]); expect(albumShow(e(5, 6)).map((x) => x.part)).toEqual(["open", "close"]); });
});

describe("the running order while it is still being listened to", () => {
  const songs = [5, 7, 9, 6, 9.6, 5].map((energy, i) => ({ id: 10 + i, energy: energy as number | null }));
  it("numbers the songs", () => { const n = albumNight("/album/1?show=1", "A", songs); expect(n.songs[12]).toMatchObject({ no: 3, of: 6, part: null }); expect(n.songs[10].part).toBe("open"); expect(n.songs[15].part).toBe("close"); });
  it("can start before anything has been heard", () => { const n = albumNight("u", "A", songs.map((s) => ({ ...s, energy: null }))); expect(n.songs[10].act).toBe(1); expect(n.songs[15].act).toBe(7); });
  it("never changes the act of a song that has begun", () => {
    const blind = albumNight("u", "A", songs.map((s) => ({ ...s, energy: null }))), heard = albumNight("u", "A", songs, 4, blind);
    for (const id of [10, 11, 12, 13]) expect(heard.songs[id]).toEqual(blind.songs[id]); expect(heard.songs[14].act).toBe(5);
  });
});
