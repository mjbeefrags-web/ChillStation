/**
 * One additive point-sprite pool for every spark in the show: pyro flames, fireworks,
 * CO2 jets, glitter. Fixed size, no allocations per frame, one draw call.
 */
import * as THREE from "three";

const VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.5, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    if (a * vAlpha < 0.004) discard;
    gl_FragColor = vec4(vColor * (0.55 + 0.9 * a * a), a * vAlpha);
  }`;

export interface Spawn {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  r: number; g: number; b: number;
  life: number; size: number;
  gravity?: number; drag?: number; grow?: number; flicker?: boolean;
}

export class Particles {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private alpha: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private baseSize: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private grow: Float32Array;
  private flick: Uint8Array;
  private next = 0;
  private geo: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;

  constructor(readonly capacity: number) {
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.alpha = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.baseSize = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.flick = new Uint8Array(capacity);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 0), 400);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 300 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
  }

  setViewport(heightPx: number): void {
    this.material.uniforms.uScale.value = heightPx * 0.5;
  }

  spawn(p: Spawn): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    const i3 = i * 3;
    this.pos[i3] = p.x; this.pos[i3 + 1] = p.y; this.pos[i3 + 2] = p.z;
    this.vel[i3] = p.vx; this.vel[i3 + 1] = p.vy; this.vel[i3 + 2] = p.vz;
    this.col[i3] = p.r; this.col[i3 + 1] = p.g; this.col[i3 + 2] = p.b;
    this.life[i] = this.maxLife[i] = p.life;
    this.baseSize[i] = p.size;
    this.grav[i] = p.gravity ?? -9.8;
    this.drag[i] = p.drag ?? 0.5;
    this.grow[i] = p.grow ?? 0;
    this.flick[i] = p.flicker ? 1 : 0;
  }

  update(dt: number): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const i3 = i * 3;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= k; this.vel[i3 + 1] = this.vel[i3 + 1] * k + this.grav[i] * dt; this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const u = Math.max(0, this.life[i] / this.maxLife[i]); // 1 → 0
      let a = Math.min(1, u * 2.2);
      if (this.flick[i] && u < 0.5) a *= Math.random() < 0.5 ? 1 : 0.15;
      this.alpha[i] = a;
      this.size[i] = this.baseSize[i] * (1 + this.grow[i] * (1 - u));
    }
    for (const name of ["position", "aColor", "aAlpha", "aSize"]) (this.geo.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void { this.geo.dispose(); this.material.dispose(); }
}

// ------------------------------------------------------------------ effects built on the pool

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** A flame column shooting up from a stage pyro unit. */
export function pyro(p: Particles, x: number, y: number, z: number, power = 1): void {
  for (let i = 0; i < 55 * power; i++) {
    const heat = Math.random() * Math.random(); // mostly deep orange/red, a few yellow cores
    p.spawn({
      x: x + rand(-0.4, 0.4), y, z: z + rand(-0.4, 0.4),
      vx: rand(-1.2, 1.2), vy: rand(14, 24) * power, vz: rand(-1.2, 1.2),
      r: 0.9, g: 0.22 + heat * 0.5, b: 0.02 + heat * 0.1,
      life: rand(0.45, 0.9), size: rand(1.8, 3.4), gravity: -6, drag: 1.4, grow: 1.4,
    });
  }
}

/** A white CO2 jet (the "psssht" right before a drop). */
export function co2(p: Particles, x: number, y: number, z: number): void {
  for (let i = 0; i < 70; i++) p.spawn({
    x: x + rand(-0.2, 0.2), y, z,
    vx: rand(-1.5, 1.5), vy: rand(16, 26), vz: rand(-1.5, 1.5),
    r: 0.065, g: 0.075, b: 0.095, life: rand(0.6, 1.1), size: rand(2, 3.2), gravity: -2, drag: 2.2, grow: 2,
  });
}

/** Sparkler fountain (gerbs) along the stage lip. */
export function gerb(p: Particles, x: number, y: number, z: number): void {
  for (let i = 0; i < 14; i++) p.spawn({
    x, y, z, vx: rand(-2, 2), vy: rand(8, 14), vz: rand(-2, 2),
    r: 1, g: 0.85, b: 0.55, life: rand(0.6, 1.1), size: rand(0.5, 0.9), gravity: -12, drag: 0.3, flicker: true,
  });
}

interface Shell { x: number; y: number; z: number; vx: number; vy: number; vz: number; fuse: number; c: THREE.Color; kind: number }

/** Fireworks: shells rise with a trail, then burst (peony, ring, willow or crackle). */
export class Fireworks {
  private shells: Shell[] = [];
  constructor(private p: Particles) {}

  launch(x: number, z: number, color: THREE.Color, height = rand(34, 52)): void {
    const vy = Math.sqrt(2 * 9.8 * height);
    this.shells.push({ x, y: 2, z, vx: rand(-2, 2), vy, vz: rand(-2, 2), fuse: vy / 9.8 * rand(0.92, 1), c: color.clone(), kind: Math.floor(Math.random() * 4) });
  }

  update(dt: number): void {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.vy -= 9.8 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.fuse -= dt;
      this.p.spawn({ x: s.x, y: s.y, z: s.z, vx: rand(-.5, .5), vy: rand(-1, 0), vz: rand(-.5, .5), r: 1, g: .8, b: .5, life: .5, size: .7, gravity: -3, drag: 1 });
      if (s.fuse <= 0) { this.burst(s); this.shells.splice(i, 1); }
    }
  }

  private burst(s: Shell): void {
    const n = s.kind === 1 ? 140 : 220;
    const speed = rand(13, 19);
    const axis = new THREE.Vector3(rand(-1, 1), 1, rand(-1, 1)).normalize();
    const tmp = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      if (s.kind === 1) {
        // ring
        const a = (i / n) * Math.PI * 2;
        tmp.set(Math.cos(a), 0, Math.sin(a)).applyAxisAngle(axis, 1.1);
      } else {
        tmp.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
      }
      const sp = speed * (s.kind === 1 ? 1 : rand(0.75, 1));
      const willow = s.kind === 2;
      const c = i % 7 === 0 ? new THREE.Color(1, 1, 1) : s.c;
      this.p.spawn({
        x: s.x, y: s.y, z: s.z, vx: tmp.x * sp, vy: tmp.y * sp, vz: tmp.z * sp,
        r: c.r, g: c.g, b: c.b, life: willow ? rand(2.4, 3.2) : rand(1.3, 2), size: willow ? 0.9 : 1.3,
        gravity: willow ? -4 : -6, drag: willow ? 1.6 : 1.1, flicker: s.kind === 3,
      });
    }
    // flash at the centre
    this.p.spawn({ x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, r: 1, g: .95, b: .85, life: .25, size: 30, gravity: 0, drag: 0 });
  }
}
