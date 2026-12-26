/**
 * Plays a show file against the song's clock. Same time in, same show out: seek anywhere and the state is
 * right, without setting off everything in between. A person can hold a lane, switch cues off or turn the
 * whole thing down at any moment. Pure.
 */
import { STATE_LANES, type Cue, type Lane, type ShowPlan } from "./plan";

/** A jump longer than this between frames is a seek, not playback. */
const SEEK = 0.6;

export interface Frame {
  /** Cues whose moment passed since the last frame. */
  fired: Cue[];
  /** On each state lane, what holds right now. */
  state: Partial<Record<Lane, Cue>>;
  /** Event cues still running, with how far through they are (0..1). */
  active: { cue: Cue; u: number }[];
}

export class ShowRunner {
  /** 0..1 over everything. */
  master = 1;
  private last = -1;
  private started = false;
  private named = false; // the title has been up
  private off = new Set<string>();
  private lanesOff = new Set<Lane>();
  private held = new Map<Lane, Cue>();
  private byHand: { cue: Cue; fresh: boolean }[] = [];

  constructor(readonly plan: ShowPlan) {}

  hold(lane: Lane, kind: string, level = 1): void { this.held.set(lane, { id: `hand-${lane}`, lane, kind, level, t: Math.max(0, this.last), dur: Infinity, why: "Held by hand." }); }
  /** Set something off now, whatever the plan or the lane switches say. */
  fire(lane: Lane, kind: string, dur: number, level = 1): void { this.byHand.push({ cue: { id: `hand-${lane}-${kind}-${this.byHand.length}`, lane, kind, level, t: Math.max(0, this.last), dur, why: "Set off by hand." }, fresh: true }); }
  release(lane: Lane): void { this.held.delete(lane); }
  heldKind(lane: Lane): string | null { return this.held.get(lane)?.kind ?? null; }
  setCue(id: string, on: boolean): void { if (on) this.off.delete(id); else this.off.add(id); }
  cueOn(id: string): boolean { return !this.off.has(id); }
  setLane(lane: Lane, on: boolean): void { if (on) this.lanesOff.delete(lane); else this.lanesOff.add(lane); }
  laneOn(lane: Lane): boolean { return !this.lanesOff.has(lane); }
  /** Carry a person's choices over to the next song's show. */
  adopt(from: ShowRunner): void { this.master = from.master; this.lanesOff = new Set(from.lanesOff); this.held = new Map(from.held); }

  private live(c: Cue): boolean { return !this.off.has(c.id) && !this.lanesOff.has(c.lane); }
  private scale(c: Cue): Cue { return this.master === 1 ? c : { ...c, level: c.level * this.master }; }

  update(t: number): Frame {
    const fired: Cue[] = [], active: Frame["active"] = [], state: Frame["state"] = {};
    if (this.started && Math.abs(t - this.last) >= SEEK) this.byHand = this.byHand.filter((h) => h.fresh);
    const played = this.started ? t > this.last && t - this.last < SEEK : t < SEEK;
    const from = this.started ? this.last : -1;
    for (const c of this.plan.cues) {
      if (c.t > t) break;
      if (!this.live(c)) continue;
      const title = c.kind === "title";
      if (played && c.t > from) { fired.push(this.scale(c)); if (title) this.named = true; }
      else if (title && !this.named && t < c.t + c.dur) { fired.push(this.scale({ ...c, t, dur: c.t + c.dur - t })); this.named = true; } // walked in late: the name is still up
      if (STATE_LANES.has(c.lane)) state[c.lane] = c;
      else if (t < c.t + c.dur) active.push({ cue: this.scale(c), u: (t - c.t) / c.dur });
    }
    this.byHand = this.byHand.filter((h) => h.fresh || t < h.cue.t + h.cue.dur);
    for (const h of this.byHand) {
      if (h.fresh) { h.fresh = false; h.cue = { ...h.cue, t }; fired.push(this.scale(h.cue)); }
      active.push({ cue: this.scale(h.cue), u: (t - h.cue.t) / h.cue.dur });
    }
    for (const [lane, c] of this.held) if (!this.lanesOff.has(lane)) state[lane] = c;
    for (const lane of Object.keys(state) as Lane[]) state[lane] = this.scale(state[lane]!);
    this.last = t;
    this.started = true;
    return { fired, state, active };
  }

  /** The next cues that will actually happen. */
  next(n: number): Cue[] { return this.plan.cues.filter((c) => c.t > this.last && this.live(c)).slice(0, n); }
}
