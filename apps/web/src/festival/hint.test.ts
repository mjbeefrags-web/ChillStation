import { describe, expect, it } from "vitest";
import { dropHint } from "./hint";

const drops = [{ t: 60 }, { t: 150 }];

describe("the festival button's hint", () => {
  it("is empty while the next drop is far away", () => {
    expect(dropHint(drops, 20)).toEqual({ charge: 0, hit: false });
  });
  it("fills up over the last 16 seconds before a drop", () => {
    expect(dropHint(drops, 52).charge).toBeCloseTo(0.5);
    expect(dropHint(drops, 59.9).charge).toBeGreaterThan(0.95);
  });
  it("bursts as the drop lands, then empties", () => {
    expect(dropHint(drops, 60)).toEqual({ charge: 0, hit: true });
    expect(dropHint(drops, 61)).toEqual({ charge: 0, hit: true });
    expect(dropHint(drops, 62)).toEqual({ charge: 0, hit: false });
  });
  it("charges for the next drop after the last one, whatever order they come in", () => {
    expect(dropHint([{ t: 150 }, { t: 60 }], 142).charge).toBeCloseTo(0.5);
  });
  it("still counts to a drop that follows close behind another", () => {
    expect(dropHint([{ t: 60 }, { t: 68 }], 60.5)).toEqual({ charge: expect.closeTo(0.53, 2), hit: true });
  });
  it("does nothing for a song with no drops", () => {
    expect(dropHint([], 30)).toEqual({ charge: 0, hit: false });
  });
});
