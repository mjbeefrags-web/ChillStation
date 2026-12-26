/**
 * How one camera becomes the next. Most of the time it just does. When the song is quiet the old shot melts into the
 * new one; when it is loud the camera sometimes whips round, or the smoke comes up and somebody else is there when it clears.
 * Pure, no three.js: psyche.ts draws it.
 */
import type { Section } from "./types";

export type CutStyle = "cut" | "ghost" | "whip" | "smoke";
export interface CutAsk { section: Section; /** The first shot of this part of the song. */ first: boolean; energy: number; seed: number; /** Reduced motion. */ gentle: boolean }

const roll = (n: number) => { const x = Math.sin(n * 91.7 + 4.1) * 24634.6345; return x - Math.floor(x); };

export function cutStyle(a: CutAsk): CutStyle {
  if (a.section === "drop" && a.first) return "cut";
  if (a.section === "intro" || a.section === "break" || a.section === "outro") return "ghost";
  const r = roll(a.seed);
  if (a.section === "verse") return r < 0.3 ? "ghost" : r < 0.42 && !a.gentle ? "smoke" : "cut";
  if (a.gentle || a.section === "build") return "cut";
  return r < 0.12 + a.energy * 0.12 ? "whip" : r > 0.88 ? "smoke" : "cut";
}

/** Seconds before the new shot is on air, and seconds until the join is over. */
const TIMES: Record<CutStyle, [number, number]> = { cut: [0, 0], ghost: [0.001, 0.9], whip: [0.15, 0.45], smoke: [0.42, 1.25] };

export interface Join<T> { /** What to look through now. */ shot: T; /** Keep this frame: it is the last of the old shot. */ keep: boolean; /** 0..1 how much of the old picture is left. */ ghost: number; /** 0..1 smoke across the lens. */ veil: number; /** 0..1 sideways blur. */ blur: number; /** Radians the camera is turned away from its shot. */ swing: number }

export class Cutter<T extends string> {
  private from: T | null = null; private to: T | null = null; private style: CutStyle = "cut"; private t = 0; private way = 1;
  /** `want`: the shot the show is asking for. `style`: how to get there, read when it changes. */
  step(want: T, style: CutStyle, dt: number): Join<T> {
    if (want !== this.to) { this.style = this.to === null ? "cut" : style; this.from = this.to; this.to = want; this.t = 0; this.way = -this.way; } else this.t += dt;
    const [on, end] = TIMES[this.style], t = this.t, old = t < on && this.from !== null, j: Join<T> = { shot: old ? this.from! : want, keep: false, ghost: 0, veil: 0, blur: 0, swing: 0 };
    if (t >= end) return j;
    const u = (t - on) / (end - on);
    if (this.style === "ghost") { j.keep = old; j.ghost = old ? 0 : 1 - u * u * (3 - 2 * u); }
    else if (this.style === "smoke") { const k = old ? t / on : 1 - u; j.veil = k * k * (3 - 2 * k); }
    else if (this.style === "whip") { const k = old ? (t / on) ** 2 : (1 - u) ** 3; j.blur = k; j.swing = (old ? 1 : -1) * this.way * k * 0.7; }
    return j;
  }
}

// ------------------------------------------------------------------ what the light does at the joins

const ease = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

/** The slow burn: `u` 0..1 from black to a stage on fire. level: everything. lamps: the two red ones. rest: the rest of the rig. ink: how red it all is. */
export const ember = (u: number) => ({ level: ease(0, 1, u), lamps: ease(0.04, 0.4, u), rest: ease(0.45, 1, u), ink: 1 - ease(0.8, 1, u) });

/** The first bars of a drop, `t` seconds in. white: blown out. ink: everything in one colour. Every other drop, or it stops being a surprise. */
export function landing(t: number, bar: number, drop: number): { white: number; ink: number } {
  if (drop % 2 === 0 || t < 0 || t >= bar * 2) return { white: 0, ink: 0 };
  return { white: 0.9 * Math.max(0, 1 - t / 0.5) ** 2, ink: 0.85 * (1 - ease(bar * 1.5, bar * 2, t)) };
}

/** The whole field lit for one beat and dark for the next: far under three flashes a second at any tempo. */
export const fieldPulse = (beat: number): number => { const p = (((beat - 0.06) % 2) + 2) % 2; return 1 - 0.75 * (ease(0.8, 1, p) - ease(1.8, 2, p)); };
