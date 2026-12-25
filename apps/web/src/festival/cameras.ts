/** Eighteen places to shoot a live show from. Each is a function of how long the shot has been up, so a cut is just a name. Pure. */
import type { ShotId } from "../show/plan";
import { dive } from "./choreo";

export interface CamCtx { since: number; beat: number; phase: number; energy: number; hero: { x: number; y: number; z: number }; seed: number; gentle: boolean; /** Phone held upright. */ tall: boolean }
type V3 = [number, number, number];
export interface View { pos: V3; look: V3; fov: number; roll: number; /** Metres of handheld wobble. */ shake: number; /** 0..1 barrel bend, for wide glass. */ fish: number; /** Stands among the crowd, so they make room. */ among: boolean }

const ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

export function view(shot: ShotId, c: CamCtx): View {
  const t = c.since, h = c.hero, s = c.gentle ? 0.35 : 1, flip = c.seed % 2 ? 1 : -1;
  const eye: V3 = [h.x, h.y + 1.7, h.z];
  const v = (pos: V3, look: V3, fov: number, o: Partial<View> = {}): View => ({ pos, look, fov: fov + (c.tall && fov > 30 ? 13 : 0), fish: 0, among: false, ...o, roll: c.gentle ? 0 : o.roll ?? 0, shake: c.gentle ? 0 : o.shake ?? 0 });
  switch (shot) {
    case "foh": return v([4 * flip, 9, 63 - Math.min(t, 20) * 0.5 * s], [0, 14, 0], 50);
    case "long": return v([9 * flip + Math.sin(t * 0.3) * 0.4, 7.5, 58], [eye[0], eye[1] - 0.3, eye[2]], h.z > 30 ? 26 : 8.5, { shake: 0.012 });
    case "pit": return v([11, 1.75, 24 - Math.min(t, 16) * 0.12 * s], [0, 10, 0], 72, { shake: 0.05, among: true });
    case "rail": if (h.z > 30) return v([7.5 * flip, 2.6, h.z + 4.4], [eye[0], eye[1] - 0.2, eye[2]], 56, { shake: 0.02, roll: -0.05 * flip }); // round the island the crowd is on every side: over their heads
      return v([5.4 * flip, 1.55 + Math.min(2.4, Math.max(0, h.y - 2.6)), Math.max(12, h.z + 5.5 + Math.max(0, h.y - 2.6) * 1.4)], [eye[0], eye[1] - 0.2, eye[2]], 52, { shake: 0.02, roll: -0.05 * flip, among: true });
    case "crowd": return v([14 * flip - t * 0.08 * s, 2.4, 33 - Math.min(t, 16) * 0.2 * s], [0, 12, 0], 60, { shake: 0.05, among: true });
    case "wide": return v([-12 * flip + t * 0.4 * s, 17, 96], [0, 15, 0], 46);
    case "side": return v([16.5 * flip, 5, 4.6 + Math.sin(t * 0.4) * 0.6 * s], [-7 * flip, 3.4, h.z > 20 ? 20 : 9], 62, { shake: 0.02 });
    case "stage": { const a = 0.55 * flip + Math.sin(t * 0.45) * 0.5 * s; return v([h.x + Math.sin(a) * 3.1, h.y + 1.35 + Math.sin(t * 0.8) * 0.15, h.z + Math.cos(a) * 3.1], [eye[0], eye[1] + 0.05, eye[2]], 62, { shake: 0.05, roll: Math.sin(t * 0.6) * 0.06 }); }
    case "behind": return v([h.x + 1.5 * flip, h.y + 2.7, h.z - 5.2 + Math.min(t, 8) * 0.1 * s], [0, 2.2, h.z + 32], 66, { shake: 0.02 });
    case "jib": { const u = ease(t / 7); return v([(-13 + 13 * u * s) * flip, 3.2 + 11 * u * s, 18 - u * 3], [eye[0], eye[1] + 1.5, eye[2]], 54, { roll: 0.05 * flip * (1 - u) }); }
    case "cable": return v([2.4 * flip, 15 - Math.min(t, 9) * 0.75 * s, 67 - Math.min(t, 9) * 4.6 * s], [0, 9, 0], 58);
    case "drone": { const a = (0.5 + t * 0.05 * s) * flip; return v([Math.sin(a) * 68, 27 + Math.sin(t * 0.2) * 3 * s, Math.cos(a) * 68 + 6], [0, 11, 14], 48); }
    case "heli": return v([Math.sin(t * 0.12) * 5 * s, 66 - Math.min(t, 10) * 0.8 * s, 31], [0, 0, 28], 50, { roll: (0.3 + t * 0.045) * flip });
    case "fisheye": return v([h.x + 0.9 * flip, h.y + 0.55, h.z + 1.9], [h.x, h.y + 1.9, h.z - 0.6], 104, { fish: 0.85, shake: 0.03, roll: 0.1 * flip });
    case "phone": return v([-9.5 * flip, 2.35 + Math.sin(t * 1.1) * 0.05, 31], [0, 8, 0], 44, { shake: 0.12, roll: Math.sin(t * 0.7) * 0.07, among: true });
    case "dancer": if (h.z > 30) return v([5.9 * flip, 2.9, h.z + 3.4 + Math.sin(t * 0.5) * 0.5 * s], [-2.5 * flip, 2.6, h.z - 2], 66, { shake: 0.05, roll: Math.sin(t * 0.7) * 0.04 });
      return v([5.6 * flip, 3.7, 1.2 + Math.sin(t * 0.5) * 0.5 * s], [-3 * flip, 3.3, 5.6], 72, { shake: 0.05, roll: Math.sin(t * 0.7) * 0.04 });
    case "orbit": { const a = t * 0.32 * s * flip + 0.8; return v([h.x + Math.sin(a) * 6.4, h.y + 2.5, h.z + Math.cos(a) * 6.4], [eye[0], eye[1] - 0.2, eye[2]], 54); }
    case "truss": return v([-12.5 * flip, 20.2, 5.4], [h.x + 2 * flip, h.y, h.z + 5], 52, { roll: 0.12 * flip });
  }
}

/** Things worth dropping the running order for. */
export interface Moment { /** What the performer has stopped to do. */ acting: string | null; /** Seconds into a stage invasion, or -1. */ invasion: number; /** 0..1 through somebody's dive off the runway, or -1. */ dive: number; hero: { x: number; y: number; z: number; face: number }; gentle: boolean }

/** Where the camera goes for something nobody planned. null: leave it to the show. */
export function moment(m: Moment): View | null {
  const v = (pos: V3, look: V3, fov: number, shake = 0.02): View => ({ pos, look, fov, roll: 0, shake: m.gentle ? 0 : shake, fish: 0, among: false }), h = m.hero;
  if (m.acting === "a.wall") return v([-9.7, 4.5, 4.6], [-13.9, 3.85, 1.25], 44, 0.04);
  if (m.acting) { // a couple of steps in front of them, a little to one side
    const a = h.face + 0.42, r = m.acting === "a.fists" ? 4.2 : 3.1, low = m.acting === "x.needle";
    return v([h.x + Math.sin(a) * r, h.y + (low ? 1.5 : 1.95), h.z + Math.cos(a) * r], [h.x, h.y + (low ? 1.05 : 1.6), h.z], 46, 0.03);
  }
  const g = m.dive >= 0 ? dive(m.dive) : null;
  if (g) return m.dive < 0.45 ? v([2.6, g.y + 2.5, g.z + 8], [g.x, g.y + 1.2, g.z], 44) : v([6.2, 4.6, 61.5], [g.x, g.y + 0.9, g.z], 46);
  if (m.invasion >= 0.6 && m.invasion < 6.5) return v([1.2, 4.3, 14.2], [9.5, 2.3, 6.6], 60, 0.04);
  if (m.invasion >= 13.5 && m.invasion < 18) return v([-1.4, 3.9, 18.5], [-7.6, 3, 8.5], 58, 0.04);
  return null;
}
