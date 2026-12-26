/** Thirty places to shoot a live show from. Each is a function of how long the shot has been up, so a cut is just a name. Pure. */
import type { ShotId } from "../show/plan";
import { PIT } from "./body";
import { EDGE, heading, jumpAt, type JumpId, landsAt, type Leap, plunge, plungeLands, WAYS } from "./jumps";

export interface CamCtx { since: number; beat: number; phase: number; energy: number; hero: { x: number; y: number; z: number; face?: number }; seed: number; gentle: boolean; /** Phone held upright. */ tall: boolean; /** Where one of the crews is dancing. */ crew?: { x: number; z: number } }
type V3 = [number, number, number];
export interface View { pos: V3; look: V3; fov: number; roll: number; /** Metres of handheld wobble. */ shake: number; /** 0..1 barrel bend, for wide glass. */ fish: number; /** Stands among the crowd, so they make room. */ among: boolean }

const ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** The same angle is never quite the same twice: a few degrees round, a little nearer or further. */
export function view(shot: ShotId, c: CamCtx): View {
  const v = angle(shot, c); if (v.among) return v;
  const r = (k: number) => { const x = Math.sin(c.seed * 12.9898 + k * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
  const a = r(1) * 0.14, far = 1 + r(2) * 0.1, dx = v.pos[0] - v.look[0], dz = v.pos[2] - v.look[2], C = Math.cos(a) * far, S = Math.sin(a) * far;
  return { ...v, pos: [v.look[0] + dx * C + dz * S, v.pos[1], v.look[2] - dx * S + dz * C] };
}

function angle(shot: ShotId, c: CamCtx): View {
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
    case "faces": return v([(7.5 - Math.min(t, 10) * 0.12 * s) * flip, 2.4, 9.9], [(6 - Math.min(t, 10) * 0.12 * s) * flip, 1.5, 15.5], 46, { shake: 0.04 });
    case "close": { const a = (h.face ?? 0) + 0.5 * flip + Math.sin(t * 0.5) * 0.12 * s; return v([h.x + Math.sin(a) * 1.75, h.y + 1.85, h.z + Math.cos(a) * 1.75], [eye[0], eye[1] + 0.1, eye[2]], 42, { shake: 0.035, roll: 0.05 * flip }); }
    case "truss": return v([-12.5 * flip, 20.2, 5.4], [h.x + 2 * flip, h.y, h.z + 5], 52, { roll: 0.12 * flip });
    // --- up with the performer: slow, close, a little below them, so they fly
    case "soar": { const u = ease(t / 11), a = (0.55 - t * 0.045 * s) * flip, r = 9.5 - 4 * u * s; return v([h.x + Math.sin(a) * r, Math.max(2.5, h.y + 0.5 + 1.5 * u), h.z + Math.cos(a) * r], [eye[0], eye[1] + 0.15 - 0.2 * u, eye[2]], 46, { shake: 0.008, roll: 0.03 * flip * (1 - u) }); }
    // --- drones
    case "flyover": { const u = Math.min(t, 11), z = 72 - u * 4.7 * s; return v([(9 - u * 0.7 * s) * flip, 5.6 + ease((t - 5) / 6) * 7 * s, z], [0, 5 + ease(t / 9) * 4, z - 34], 64, { roll: Math.sin(t * 0.5) * 0.06 }); }
    case "reveal": { const u = ease(t / 12) * s, z0 = Math.max(10, h.z + 6); return v([3.5 * flip * (1 - u), 4 + u * 21, z0 + u * 46], [eye[0] * (1 - u), eye[1] + u * 5, eye[2] * (1 - u)], 52); }
    case "skim": { const x = (-23 + Math.min(t, 11) * 3.9 * s) * flip; return v([x, 3.15 + Math.sin(t * 0.7) * 0.25, 21 + Math.sin(t * 0.35) * 2.5 * s], [x * 0.35, 5, 0], 70, { roll: -0.07 * flip }); }
    case "swoop": { const u = ease(t / 5.5), to: V3 = [h.x + 3.2 * flip, h.y + 1.7, h.z + 5.4]; return v([15 * flip + (to[0] - 15 * flip) * u, 19 + (to[1] - 19) * u, h.z + 21 + (to[2] - h.z - 21) * u], eye, 58, { roll: 0.16 * flip * (1 - u) }); }
    // --- the crowd
    case "mosh": { const a = t * 0.22 * s * flip + c.seed; return v([PIT.x + Math.cos(a) * 4.4, 2.75 + Math.sin(t * 0.9) * 0.15, PIT.z - 5 + Math.sin(a) * 4.4], [PIT.x - Math.cos(a) * 1.5, 1.15, PIT.z - 5 - Math.sin(a) * 1.5], 74, { shake: 0.07, roll: Math.sin(t * 0.8) * 0.06 }); }
    case "flares": return v([(15.5 - Math.min(t, 12) * 0.22 * s) * flip, 3.1, 35], [3.5 * flip, 3, 13], 36, { shake: 0.03 });
    case "toys": return v([(9.5 - Math.min(t, 12) * 0.25 * s) * flip, 3, 10.4], [(8.5 - Math.min(t, 12) * 0.25 * s) * flip, 1.95, 20], 54, { shake: 0.035 });
    case "surfcam": return v([(13 + Math.sin(t * 0.6) * 1.2 * s) * flip, 2.5 + Math.sin(t * 1.7) * 0.1, 42 - Math.min(t, 11) * 2.1 * s], [0, 9, 0], 82, { shake: 0.06, roll: Math.sin(t * 0.8) * 0.13 });
    // --- one of the crews, near enough to see what they are doing that the others aren't
    case "crew": { const q = c.crew ?? { x: -7, z: 2.4 }, o = q.x > 3 ? -1 : q.x < -3 ? 1 : flip, a = (0.26 + t * 0.03 * s) * o; return v([q.x + Math.sin(a) * 7, 3.8, q.z + Math.cos(a) * 7], [q.x, 3.35, q.z], 50, { shake: 0.035 }); }
  }
}

/** Things worth dropping the running order for. */
export interface Moment { /** What the performer has stopped to do. */ acting: string | null; /** Seconds into a stage invasion, or -1. */ invasion: number; /** Somebody on their way off the stage, and how many seconds in. */ leap: { who: Leap; t: number } | null; /** The performer is: how, which side, how many seconds in. */ plunge: { way: JumpId; side: number; t: number } | null; hero: { x: number; y: number; z: number; face: number }; gentle: boolean }

/** Where the camera goes for something nobody planned. null: leave it to the show. */
export function moment(m: Moment): (View & { /** Changes when the picture cuts. */ id: string }) | null {
  const v = (id: string, pos: V3, look: V3, fov: number, shake = 0.02) => ({ id, pos, look, fov, roll: 0, shake: m.gentle ? 0 : shake, fish: 0, among: false }), h = m.hero;
  if (m.plunge) { // out in front of them for the jump, then over them while they are carried; the way back is the show's again
    const { way, side, t } = m.plunge, down = plungeLands(way), g = plunge(t, way, side);
    if (g && t < down + 0.9) return v("plunge", [side * 10.4, 2.8, 14.6], [g.x, g.y + (g.tip ? 0.1 : 1.2), g.z], 46, 0.03);
    if (g && t < down + 6.2) { const a = (t - down) * 0.16 * (m.gentle ? 0 : 1) * side; return v("carried", [h.x - Math.sin(a + 0.4) * 5.2 * side, 5.4, h.z + Math.cos(a + 0.4) * 5.2], [h.x, h.y + 0.2, h.z], 40, 0.03); }
  }
  if (m.acting === "a.edge") { const o = h.x < 0 ? 1 : -1; return v("a.edge", [h.x + o * 5.6, 2.9, h.z + 2.9], [h.x - o * 0.6, 2.2, h.z + 2.1], 50, 0.04); } // side on: them on one side, every hand in the front row on the other
  if (m.acting === "a.wall") return v("a.wall", [-9.7, 4.5, 4.6], [-13.9, 3.85, 1.25], 44, 0.04);
  if (m.acting) { // a couple of steps in front of them, a little to one side
    const a = h.face + 0.42, r = m.acting === "a.fists" ? 4.2 : 3.1, low = m.acting === "x.needle";
    return v(m.acting, [h.x + Math.sin(a) * r, h.y + (low ? 1.5 : 1.95), h.z + Math.cos(a) * r], [h.x, h.y + (low ? 1.05 : 1.6), h.z], 46, 0.03);
  }
  if (m.leap) { // the end of the run, the whole flight and the catch, from out over the crowd where they are coming down
    const { who, t } = m.leap, g = jumpAt(who, t), land = landsAt(who), e = EDGE[who.from], d = heading(who.from), o = who.from === "sideL" || who.from === "lipL" ? -1 : 1, far = WAYS[who.way].far - 0.6;
    if (g && t > land - WAYS[who.way].air - 1.5 && t < land + 2) return v("leap", [e.x + d[0] * far + d[1] * o * 5, 2.75, e.z + d[1] * far - d[0] * o * 5], [g.x, g.y + (g.tip ? 0.1 : 1.05), g.z], 42, 0.03);
  }
  if (m.invasion >= 0.6 && m.invasion < 6.5) return v("over the barrier", [1.2, 4.3, 14.2], [9.5, 2.3, 6.6], 60, 0.04);
  if (m.invasion >= 13.5 && m.invasion < 18) return v("back in", [-1.4, 3.9, 18.5], [-7.6, 3, 8.5], 58, 0.04);
  return null;
}
