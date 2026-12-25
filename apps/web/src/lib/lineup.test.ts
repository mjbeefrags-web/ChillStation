import { describe, expect, test } from "vitest";
import { type Act, lineup, rows } from "./lineup";

const songs = (...artists: string[]) => artists.map((artist, id) => ({ id, artist }));

describe("lineup", () => {
  test("bills the act with the most songs first", () => {
    const acts = lineup(songs("Air", "Bicep", "Bicep", "Air", "Bicep"));
    expect(acts.map((a) => [a.name, a.songs.length])).toEqual([["Bicep", 3], ["Air", 2]]);
  });
  test("a guest doesn't make a new act when the main artist is in the library", () => {
    const acts = lineup(songs("Drake", "Drake, 21 Savage", "Drake feat. Rihanna", "Drake & Future"));
    expect(acts.map((a) => a.name)).toEqual(["Drake"]);
  });
  test("a name with a comma in it stays whole", () => {
    const acts = lineup(songs("Tyler, The Creator", "Tyler, The Creator, Kali Uchis"));
    expect(acts.map((a) => a.name)).toEqual(["Tyler, The Creator"]);
  });
  test("a duo that only ever appears together keeps its name", () => {
    expect(lineup(songs("Simon & Garfunkel"))[0].name).toBe("Simon & Garfunkel");
  });
  test("ignores case and songs with no artist", () => {
    expect(lineup(songs("MGMT", "mgmt", "", "Unknown artist")).map((a) => a.name)).toEqual(["MGMT"]);
  });
});

describe("rows", () => {
  const acts = (n: number): Act<unknown>[] => Array.from({ length: n }, (_, i) => ({ name: `Act ${i}`, songs: [] }));
  test("one headliner, then more names to a line as the type gets smaller", () => {
    expect(rows(acts(12)).map((r) => r.length)).toEqual([1, 2, 3, 4, 2]);
  });
  test("loses nobody", () => {
    expect(rows(acts(31)).flat()).toHaveLength(31);
  });
  test("keeps long names from crowding a line", () => {
    const long = acts(4).map((a, i) => ({ ...a, name: `${"A very long artist name ".repeat(2)}${i}` }));
    expect(Math.max(...rows(long).map((r) => r.length))).toBe(1);
  });
});
