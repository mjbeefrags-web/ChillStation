import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { readStage, unpack } from "./assets";
import { setFor, signFor } from "./sets";

describe("which stage a song gets", () => {
  it("builds the mountain for its own album, however the album is written", () => {
    for (const a of ["ASTROWORLD", "Astroworld", " astroworld ", "ASTROWORLD (8D)", "Astroworld [Deluxe]", "Astroworld - Instrumentals"]) expect(setFor(a, "auto"), a).toBe("summit");
  });
  it("leaves every other album on the Ribcage", () => {
    for (const a of ["Rodeo", "", null, undefined, "Astro", "Astroworldwide", "Tribute to Astroworld"]) expect(setFor(a, "auto"), String(a)).toBe("ribcage");
  });
  it("does what it's told over any album", () => {
    expect(setFor("Rodeo", "summit")).toBe("summit");
    expect(setFor("ASTROWORLD", "ribcage")).toBe("ribcage");
  });
});

describe("the sign over the stage", () => {
  it("is the album's name, without what's in brackets", () => {
    expect(signFor("Astroworld (8D)")).toBe("ASTROWORLD");
    expect(signFor("Rodeo [Expanded Edition]")).toBe("RODEO");
  });
  it("keeps to what fits, whole words only, and never comes up empty", () => {
    expect(signFor("Birds in the Trap Sing McKnight").length).toBeLessThanOrEqual(16);
    expect(signFor("Birds in the Trap Sing McKnight")).toBe("BIRDS IN THE");
    expect(signFor("")).toBe("FESTI");
    expect(signFor("(Untitled)")).toBe("FESTI");
    expect(signFor("Supercalifragilisticexpialidocious")).toHaveLength(16);
  });
});

describe("the mountain, as it came out of Blender", () => {
  it("has a head, a jaw and two hands that move, and keeps the middle of the stage clear", async () => {
    const b = readFileSync(new URL("./assets/summit.pack", import.meta.url)), s = readStage(await unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));
    const parts = new Set<number>(); let inTheWay = 0; const n = s.position.length / 4;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [0, 1, 2].map((k) => (s.position[i * 4 + k] / 32767) * s.scale); parts.add(s.paint[i * 4 + 2]);
      if (s.paint[i * 4 + 2] === 0 && Math.abs(x) < 11 && z > -3.9 && z < 6 && y > 3 && y < 14) inTheWay++;
    }
    expect([...parts].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(inTheWay).toBe(0);
  });
});
