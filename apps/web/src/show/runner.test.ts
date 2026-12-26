import { describe, expect, it } from "vitest";
import type { Cue, ShowPlan } from "./plan";
import { ShowRunner } from "./runner";

const cue = (id: string, lane: Cue["lane"], t: number, dur: number, kind = id, level = 1): Cue => ({ id, lane, t, dur, kind, level, why: "because it is a test" });
const plan = { cues: [cue("a", "light", 0, 10, "low"), cue("p", "pyro", 5, 1, "flames"), cue("s", "stage", 5, 8, "portal"), cue("b", "light", 10, 10, "fan"), cue("q", "pyro", 12, 1, "co2")] } as ShowPlan;
const run = () => new ShowRunner(plan);
const ids = (c: Cue[]) => c.map((x) => x.id);

describe("playing a show file", () => {
  it("fires each cue once, on the frame its moment passes", () => {
    const r = run(), seen: string[] = [];
    for (let t = 0; t < 14; t += 1 / 60) seen.push(...ids(r.update(t).fired));
    expect(seen).toEqual(["a", "p", "s", "b", "q"]);
  });

  it("knows the state at any moment without having played up to it", () => {
    const s = run().update(11);
    expect(s.state.light?.id).toBe("b");
    expect(s.active.map((a) => a.cue.id)).toEqual(["s"]);
    expect(s.active[0].u).toBeCloseTo(6 / 8);
  });

  it("does not set off everything it skipped when you seek", () => {
    const r = run();
    r.update(1);
    expect(ids(r.update(13).fired)).toEqual([]);
    expect(ids(r.update(4).fired)).toEqual([]);
    expect(ids(r.update(4.1).fired)).toEqual([]);
  });

  it("still puts the title up when you walk in a moment late, for as long as it had left, once", () => {
    const p = { cues: [cue("n", "wild", 0.2, 8, "title"), cue("w", "wild", 0.5, 8, "dive")] } as ShowPlan;
    const late = new ShowRunner(p);
    const [up, ...rest] = late.update(3.2).fired;
    expect([up.kind, rest.length]).toEqual(["title", 0]);
    expect(up.dur).toBeCloseTo(5);
    expect(late.update(3.22).fired).toEqual([]);
    expect(new ShowRunner(p).update(30).fired).toEqual([]);
    const stalled = new ShowRunner(p);
    expect(stalled.update(0).fired).toEqual([]);
    expect(stalled.update(1.4).fired.map((c) => c.kind)).toEqual(["title"]); // the first second was swallowed by loading
    expect(stalled.update(1.42).fired).toEqual([]);
  });

  it("keeps still while the song is paused", () => {
    const r = run();
    r.update(4.99);
    expect(ids(r.update(5.01).fired)).toEqual(["p", "s"]);
    expect(ids(r.update(5.01).fired)).toEqual([]);
  });

  it("lets a person hold a lane, and gives it back", () => {
    const r = run();
    r.hold("light", "cage");
    expect(r.update(1).state.light?.kind).toBe("cage");
    expect(r.update(11).state.light?.kind).toBe("cage");
    r.release("light");
    expect(r.update(11.1).state.light?.kind).toBe("fan");
  });

  it("skips a cue or a whole lane that has been switched off", () => {
    const r = run();
    r.setCue("p", false);
    r.update(4.99);
    expect(ids(r.update(5.01).fired)).toEqual(["s"]);
    r.setLane("stage", false);
    expect(r.update(6).active).toEqual([]);
    r.setLane("pyro", false);
    r.update(11.99);
    expect(ids(r.update(12.01).fired)).toEqual([]);
  });

  it("scales everything by the master", () => {
    const r = run();
    r.master = 0.5;
    expect(r.update(1).state.light?.level).toBe(0.5);
    r.update(4.99);
    expect(r.update(5.01).fired[0].level).toBe(0.5);
  });

  it("says what is coming next", () => {
    const r = run();
    r.update(6);
    expect(r.next(2).map((c) => c.id)).toEqual(["b", "q"]);
  });
});

describe("setting something off by hand", () => {
  const empty = () => new ShowRunner({ cues: [] as Cue[] } as ShowPlan);
  it("happens on the next frame, once, and lasts as long as it was asked to", () => {
    const r = empty();
    r.update(10); r.fire("stage", "portal", 4);
    const f = r.update(10.02);
    expect(f.fired.map((c) => c.kind)).toEqual(["portal"]);
    expect(f.active[0].cue.kind).toBe("portal");
    const g = r.update(10.04);
    expect(g.fired).toEqual([]);
    expect(g.active.length).toBe(1);
    let last = r.update(10.5); for (let t = 11; t < 15; t += 0.5) last = r.update(t);
    expect(last.active).toEqual([]);
  });
  it("works on a lane that is switched off: the hand wins", () => { const r = empty(); r.setLane("pyro", false); r.update(1); r.fire("pyro", "flames", 1); expect(r.update(1.02).fired.length).toBe(1); });
  it("is forgotten when the song is moved somewhere else", () => { const r = empty(); r.update(10); r.fire("stage", "void", 20); r.update(10.02); expect(r.update(90).active).toEqual([]); });
});
