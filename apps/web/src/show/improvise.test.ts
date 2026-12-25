import { describe, expect, it } from "vitest";
import { autoTreatment } from "./treatment";
import { song } from "./fixture";
import { improvise } from "./improvise";
import { FORMATIONS, LIGHTS, MOVES, SCREENS, SKIES } from "./plan";

const T = autoTreatment("a|b", song());
const at = (o: Partial<Parameters<typeof improvise>[1]>) => improvise(T, { section: "verse", sectionBar: 0, sectionBars: 8, beat: 0, start: false, drops: 0, ...o });

describe("a show with no plan", () => {
  it("always knows what every state lane should do", () => {
    for (const section of ["intro", "verse", "chorus", "build", "drop", "break", "outro"] as const) for (let b = 0; b < 16; b++) {
      const s = at({ section, sectionBar: b }).state;
      expect(LIGHTS).toContain(s.light!.kind); expect(SCREENS).toContain(s.screen!.kind); expect(SKIES).toContain(s.sky!.kind);
      const [f, m] = s.dancers!.kind.split(":"); expect(FORMATIONS).toContain(f); expect(MOVES).toContain(m);
      expect(s.crowd).toBeTruthy(); expect(s.laser).toBeTruthy(); expect(s.camera).toBeTruthy();
    }
  });
  it("goes dark on the last two beats of a build", () => {
    expect(at({ section: "build", sectionBar: 7, beat: 30 }).state.light!.kind).toBe("dark");
    expect(at({ section: "build", sectionBar: 7, beat: 29 }).state.light!.kind).not.toBe("dark");
  });
  it("uses the song's big ideas in turn, once as each drop starts", () => {
    const first = at({ section: "drop", start: true, drops: 0 }), second = at({ section: "drop", start: true, drops: 1 });
    expect(first.fired.find((c) => c.lane === "stage")!.kind).toBe(T.concepts[0]);
    expect(second.fired.find((c) => c.lane === "stage")!.kind).toBe(T.concepts[1 % T.concepts.length]);
    expect(at({ section: "drop", sectionBar: 2, drops: 1 }).fired).toEqual([]);
    expect(at({ section: "drop", sectionBar: 2, drops: 1 }).active.map((a) => a.cue.lane)).toContain("stage");
  });
});
