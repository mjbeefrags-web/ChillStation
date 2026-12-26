/** You, in the crowd: walking, jumping, pushing, being thrown about, falling and being lifted. Pure, no three.js. */

/** The field, in metres. The stage is at z = 0 and looks toward +z; a runway comes out into the crowd. */
export const FIELD = { stageZ: 10.5, runway: 3.6, islandZ: 46, islandR: 6.5, halfWidth: 30, endZ: 72 } as const;
/** Where the performer stands on the main stage, and where their platform comes up. */
export const MARK = { x: 0, z: 3 } as const;
/** How high the floor is under somebody on the stage or the runway. */
export const deckAt = (z: number): number => (z <= 7 ? 2.2 : 1.45);
/** Somebody who isn't standing in a formation: where, how, and doing what. */
export interface Guest { x: number; y: number; z: number; face: number; /** Lying down: 1 on their back, -1 on their front. */ tip: number; clip: string; /** 0..1 through a move that plays once. */ u: number; size: number }
/** Where you come in: right of the runway, a few rows back. */
export const PIT = { x: 11, z: 25 } as const;
const SHOULDER = 0.45;

export function blocked(x: number, z: number): boolean {
  if (z < FIELD.stageZ || z > FIELD.endZ || Math.abs(x) > FIELD.halfWidth) return true;
  if (z < FIELD.islandZ && Math.abs(x) < FIELD.runway + SHOULDER) return true;
  return Math.hypot(x, z - FIELD.islandZ) < FIELD.islandR + SHOULDER;
}

export interface Input { fwd: number; strafe: number; jump: boolean; push: boolean }
export const NO_INPUT: Input = { fwd: 0, strafe: 0, jump: false, push: false };

export interface Scene {
  energy: number; kick: number; beatPhase: number; onBeat: boolean;
  /** A drop is on: the pit is open for business. */
  wild: boolean;
  /** Reduced motion: nobody touches you and the camera stays level. */
  gentle: boolean;
}

export interface StepEvents { landed: boolean; pushed: boolean; hit: boolean; fell: boolean; onBeatJump: boolean }

/** Did a jump land on the beat? Half a sixteenth late or early still counts. */
export const jumpGrade = (beatPhase: number): boolean => beatPhase < 0.2 || beatPhase > 0.84;

const WALK = 3.1, JUMP = 3.0, GRAVITY = 9.8;

export class Body {
  x: number = PIT.x; z: number = PIT.z; y = 0;
  vx = 0; vz = 0; vy = 0;
  /** 0 = facing the stage; positive looks left. */
  yaw = 0.32; pitch = 0.2; roll = 0;
  /** 0 standing, 1 on the floor. */
  down = 0;
  /** Jumps in a row that landed on the beat. */
  streak = 0;
  private downFor = 0;
  private pushWait = 0;
  private rollV = 0;
  private sinceFall = 99;

  constructor(private random: () => number = Math.random) {}

  step(dt: number, input: Input, s: Scene): StepEvents {
    const ev: StepEvents = { landed: false, pushed: false, hit: false, fell: false, onBeatJump: false };
    const up = 1 - this.down;
    this.sinceFall += dt;

    // Walk where you look; the crowd is thick, so you wade.
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const len = Math.max(1, Math.hypot(input.fwd, input.strafe));
    const f = (input.fwd / len) * WALK * up, r = (input.strafe / len) * WALK * up;
    const k = 1 - Math.exp(-dt / 0.14);
    this.vx += (-sin * f + cos * r - this.vx) * k;
    this.vz += (-cos * f - sin * r - this.vz) * k;

    this.pushWait = Math.max(0, this.pushWait - dt);
    if (input.push && this.pushWait === 0 && this.down < 0.2) {
      this.pushWait = 0.55;
      ev.pushed = true;
      if (!s.gentle) { this.vx -= sin * 6; this.vz -= cos * 6; }
    }

    // On a drop, every beat somebody hits you.
    if (s.wild && s.onBeat && !s.gentle && this.random() < 0.35 + s.energy * 0.5) {
      const a = this.random() * Math.PI * 2, p = 2.5 + 4 * this.random() * s.energy;
      this.vx += Math.cos(a) * p;
      this.vz += Math.sin(a) * p;
      this.rollV += (this.random() - 0.5) * 2.4;
      ev.hit = true;
      if (p > 5.6 && this.sinceFall > 25 && this.random() > 0.8) { this.fall(); ev.fell = true; }
    }

    this.move(this.vx * dt, this.vz * dt);

    if (input.jump && this.y === 0 && this.down < 0.2) {
      this.vy = JUMP + (s.wild ? 0.5 : 0);
      ev.onBeatJump = jumpGrade(s.beatPhase);
      this.streak = ev.onBeatJump ? this.streak + 1 : 0;
    }
    if (this.vy !== 0 || this.y > 0) {
      this.y += this.vy * dt;
      this.vy -= GRAVITY * dt;
      if (this.y <= 0) { this.y = 0; this.vy = 0; ev.landed = true; }
    }

    // Down for a second, then hands under your arms.
    this.downFor = Math.max(0, this.downFor - dt);
    this.down += ((this.downFor > 0 ? 1 : 0) - this.down) * (1 - Math.exp(-dt / (this.downFor > 0 ? 0.18 : 0.32)));
    if (this.down < 0.005) this.down = 0;

    if (s.gentle) { this.roll = 0; this.rollV = 0; } else {
      this.rollV += (-this.roll * 60 - this.rollV * 9) * dt;
      this.roll += this.rollV * dt;
    }
    return ev;
  }

  fall(): void { this.downFor = 1.1; this.sinceFall = 0; this.streak = 0; }

  look(dYaw: number, dPitch: number): void {
    this.yaw += dYaw;
    this.pitch = Math.max(-0.9, Math.min(1.35, this.pitch + dPitch));
  }

  /** Move, sliding along whatever is in the way. */
  private move(dx: number, dz: number): void {
    if (!blocked(this.x + dx, this.z + dz)) { this.x += dx; this.z += dz; return; }
    if (!blocked(this.x + dx, this.z)) { this.x += dx; this.vz *= 0.5; return; }
    if (!blocked(this.x, this.z + dz)) { this.z += dz; this.vx *= 0.5; return; }
    this.vx = this.vz = 0;
  }
}

/** The way you're carried: down one side of the runway, round the island, up the other side, and back again. */
export function carryPoint(u: number): { x: number; z: number } {
  const R = FIELD.islandR + 3, z0 = FIELD.stageZ + 4, side = FIELD.islandZ - z0, arc = Math.PI * R;
  const d = (0.5 - 0.5 * Math.cos(u * Math.PI * 2)) * (side * 2 + arc);
  if (d < side) return { x: R, z: z0 + d };
  if (d < side + arc) {
    const a = (d - side) / R;
    return { x: Math.cos(a) * R, z: FIELD.islandZ + Math.sin(a) * R };
  }
  return { x: -R, z: FIELD.islandZ - (d - side - arc) };
}
