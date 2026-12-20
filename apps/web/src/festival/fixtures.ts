/** The physical festival: stage, screens, lights, lasers, crowd, confetti, sky. All procedural. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface Palette { a: THREE.Color; b: THREE.Color; c: THREE.Color }

// ------------------------------------------------------------------ stage structure

/** Truss arch, deck, speaker stacks, wing towers. Returns the group and useful anchor points. */
export function buildStage(): { group: THREE.Group; trussY: number; deckY: number; lipZ: number; width: number } {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1b1a22, metalness: 0.8, roughness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0a10, metalness: 0.2, roughness: 0.9 });
  const width = 44, trussY = 22, deckY = 2.2, lipZ = 6;
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    parts.push(b);
  };
  // towers + top truss (lattice look from a few bars)
  for (const sx of [-1, 1]) {
    for (const dx of [-0.6, 0.6]) for (const dz of [-0.6, 0.6]) box(0.18, trussY, 0.18, sx * width / 2 + dx, trussY / 2, dz);
    for (let y = 1; y < trussY; y += 1.6) box(1.4, 0.1, 0.1, sx * width / 2, y, 0.6);
  }
  for (const dy of [-0.6, 0.6]) for (const dz of [-0.6, 0.6]) box(width + 1.4, 0.18, 0.18, 0, trussY + dy, dz);
  for (let x = -width / 2; x < width / 2; x += 1.6) box(0.1, 1.3, 0.1, x, trussY, 0.6);
  // mid truss for lights
  for (const dz of [-0.4, 0.4]) box(width * 0.8, 0.14, 0.14, 0, trussY - 6, 3 + dz);
  g.add(new THREE.Mesh(mergeGeometries(parts), metal));
  // deck + speaker stacks + DJ booth
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width + 10, deckY, 16), dark);
  deck.position.set(0, deckY / 2, -1);
  g.add(deck);
  for (const sx of [-1, 1]) {
    const stack = new THREE.Mesh(new THREE.BoxGeometry(3.2, 9, 3), dark);
    stack.position.set(sx * (width / 2 + 4.5), deckY + 4.5, 4);
    g.add(stack);
  }
  const booth = new THREE.Mesh(new THREE.BoxGeometry(6, 1.4, 2), new THREE.MeshStandardMaterial({ color: 0x15141c, emissive: 0x111122 }));
  booth.position.set(0, deckY + 0.7, 2.5);
  g.add(booth);
  return { group: g, trussY, deckY, lipZ, width };
}

// ------------------------------------------------------------------ LED wall

const LED_FRAG = /* glsl */ `
  uniform float uTime, uEnergy, uKick, uBright, uMode, uBar;
  uniform vec3 uA, uB, uC;
  uniform vec2 uGrid;
  uniform sampler2D uArt;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  void main() {
    vec2 cell = floor(vUv * uGrid);
    vec2 uv = (cell + 0.5) / uGrid;            // sample per LED, so it looks like a real screen
    vec2 p = uv * 2.0 - 1.0; p.x *= uGrid.x / uGrid.y;
    float t = uTime;
    vec3 col;
    if (uMode < 0.5) {                          // tunnel rings pumping on the kick
      float r = length(p), a = atan(p.y, p.x);
      float rings = sin(10.0 / (r + 0.25) - t * 4.0 - uKick * 2.0);
      float spokes = sin(a * 8.0 + t);
      col = mix(uA, uB, 0.5 + 0.5 * rings) * (0.4 + 0.6 * smoothstep(-0.2, 1.0, rings * spokes));
      col += uC * pow(max(0.0, 1.0 - r), 3.0) * (0.5 + uKick);
    } else if (uMode < 1.5) {                   // equaliser bars
      float bars = floor(uv.x * 24.0);
      float h = 0.25 + 0.6 * uEnergy * (0.5 + 0.5 * sin(bars * 1.7 + t * 6.0)) + uKick * 0.2 * hash(vec2(bars, floor(t * 8.0)));
      float on = step(uv.y, h);
      col = mix(uB, uC, uv.y / max(h, 0.01)) * on + uA * 0.12;
    } else if (uMode < 2.5) {                   // plasma
      float v = sin(p.x * 3.0 + t) + sin(p.y * 4.0 - t * 1.3) + sin((p.x + p.y) * 3.0 + t * 0.7) + sin(length(p) * 5.0 - t * 2.0);
      col = mix(mix(uA, uB, 0.5 + 0.5 * sin(v)), uC, 0.5 + 0.5 * cos(v * 1.3));
    } else if (uMode < 3.5) {                   // big countdown blocks for the build
      float cols = 8.0;
      float lit = step(fract(uv.x * cols), 0.86) * step(uv.x * cols, uBar + 1.0);
      col = mix(uA * 0.2, uC, lit) * (0.6 + 0.4 * sin(t * 20.0) * uKick);
    } else {                                    // the album cover, as LED pixels, pumping on the kick
      vec2 c = (uv - 0.5) * vec2(uGrid.x / uGrid.y, 1.0) / (1.0 + uKick * 0.04) + 0.5;
      float inside = step(0.0, c.x) * step(c.x, 1.0);
      vec3 art = texture2D(uArt, clamp(c, 0.0, 1.0)).rgb;
      vec3 blur = texture2D(uArt, vec2(0.5 + (uv.x - 0.5) * 0.25, uv.y)).rgb * 0.35;
      col = mix(blur, art, inside);
    }
    vec2 f = fract(vUv * uGrid) - 0.5;
    float dot_ = smoothstep(0.5, 0.28, length(f));  // round LED pixels
    gl_FragColor = vec4(col * dot_ * uBright * (0.65 + uEnergy * 0.7 + uKick * 0.5), 1.0);
  }`;

export class LedWall {
  readonly mesh: THREE.Mesh;
  readonly side: THREE.Mesh[] = [];
  readonly mat: THREE.ShaderMaterial;
  constructor(stage: { trussY: number; deckY: number; width: number }, pal: Palette) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: LED_FRAG,
      uniforms: {
        uTime: { value: 0 }, uEnergy: { value: 0 }, uKick: { value: 0 }, uBright: { value: 1 }, uMode: { value: 0 }, uBar: { value: 0 },
        uA: { value: pal.a }, uB: { value: pal.b }, uC: { value: pal.c }, uGrid: { value: new THREE.Vector2(128, 56) }, uArt: { value: null },
      },
      toneMapped: false,
    });
    const w = stage.width * 0.62, h = stage.trussY - stage.deckY - 5;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mat);
    this.mesh.position.set(0, stage.deckY + h / 2 + 1, -6);
    for (const sx of [-1, 1]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(7, 12), this.mat);
      s.position.set(sx * (stage.width / 2 + 9), 13, 2);
      s.rotation.y = -sx * 0.25;
      this.side.push(s);
    }
  }
}

// ------------------------------------------------------------------ moving-head beams

const BEAM_VERT = /* glsl */ `
  varying float vAlong; varying float vEdge; varying float vNear; varying vec3 vW;
  void main() {
    vAlong = -position.y;                       // 0 at the lamp, 1 at the far end
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vec3 n = normalize(mat3(modelMatrix) * normal);
    vec3 v = normalize(cameraPosition - wp.xyz);
    vEdge = abs(dot(n, v));
    vNear = smoothstep(6.0, 26.0, distance(cameraPosition, wp.xyz)); // fade near the lens so the camera is never inside a beam
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uIntensity, uTime;
  varying float vAlong; varying float vEdge; varying float vNear; varying vec3 vW;
  float h3(vec3 p) { return fract(sin(dot(p, vec3(17.1, 113.7, 59.3))) * 43758.5); }
  float n3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    // haze drifting through the light: the beam reads as a solid shaft in smoke
    vec3 q = vW * 0.18 + vec3(uTime * 0.12, uTime * 0.05, -uTime * 0.08);
    float smoke = 0.45 + 0.75 * (0.6 * n3(q) + 0.4 * n3(q * 2.3));
    float core = pow(vEdge, 2.6);
    float fall = pow(1.0 - vAlong, 1.6) * (1.0 + 2.5 * pow(1.0 - vAlong, 12.0)); // hot spot at the lamp
    float a = core * fall * smoke * uIntensity * vNear;
    gl_FragColor = vec4(uColor * a, a);
  }`;

export interface Head { yoke: THREE.Group; beam: THREE.Mesh; lens: THREE.Mesh; mat: THREE.ShaderMaterial; lensMat: THREE.MeshBasicMaterial; i: number; side: number }

export class MovingHeads {
  readonly group = new THREE.Group();
  readonly heads: Head[] = [];
  constructor(count: number, stage: { trussY: number; width: number }) {
    const geo = new THREE.CylinderGeometry(0.12, 3.2, 1, 24, 1, true);
    geo.translate(0, -0.5, 0);
    const lensGeo = new THREE.SphereGeometry(0.35, 12, 8);
    for (let i = 0; i < count; i++) {
      const front = i >= count / 2;
      const n = front ? count - count / 2 : count / 2;
      const k = front ? i - count / 2 : i;
      const x = ((k + 0.5) / n - 0.5) * stage.width * (front ? 0.78 : 0.95);
      const yoke = new THREE.Group();
      yoke.position.set(x, front ? stage.trussY - 6.3 : stage.trussY - 0.9, front ? 3 : 0.6);
      const mat = new THREE.ShaderMaterial({
        vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG,
        uniforms: { uColor: { value: new THREE.Color() }, uIntensity: { value: 0.5 }, uTime: { value: 0 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      });
      const beam = new THREE.Mesh(geo, mat);
      beam.scale.set(1, 52, 1);
      beam.frustumCulled = false;
      const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const lens = new THREE.Mesh(lensGeo, lensMat);
      yoke.add(beam, lens);
      this.group.add(yoke);
      this.heads.push({ yoke, beam, lens, mat, lensMat, i, side: x < 0 ? -1 : 1 });
    }
  }
}

// ------------------------------------------------------------------ lasers

export class Lasers {
  readonly group = new THREE.Group();
  readonly beams: THREE.Mesh[] = [];
  readonly mat: THREE.MeshBasicMaterial;
  constructor(count: number, y: number) {
    this.mat = new THREE.MeshBasicMaterial({ color: 0x39ff88, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const geo = new THREE.BoxGeometry(0.05, 0.05, 140);
    geo.translate(0, 0, 70);
    this.group.position.set(0, y, 1);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, this.mat);
      m.frustumCulled = false;
      this.group.add(m);
      this.beams.push(m);
    }
  }
}

// ------------------------------------------------------------------ strobes

export class Strobes {
  readonly group = new THREE.Group();
  readonly mat: THREE.MeshBasicMaterial;
  constructor(stage: { trussY: number; width: number }) {
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const geo = new THREE.PlaneGeometry(1.6, 0.45);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(geo, this.mat);
      m.position.set(((i + 0.5) / 10 - 0.5) * stage.width, stage.trussY + 1.2, 1.2);
      this.group.add(m);
    }
  }
}

// ------------------------------------------------------------------ crowd

export class Crowd {
  readonly bodies: THREE.InstancedMesh;
  readonly arms: THREE.InstancedMesh;
  readonly lights: THREE.Points;
  private base: Float32Array; // x, y, z, phase, height, hands, lag per person
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  handsUp = 0; // 0..1 how much of the crowd has hands up
  lightsOn = 0;
  /** 0..1 everyone gets down low (the last bar before a drop). */
  crouch = 0;
  private armM = new THREE.Matrix4();
  private tmp = new THREE.Matrix4();

  constructor(readonly count: number) {
    const body = new THREE.CapsuleGeometry(0.32, 0.9, 3, 8);
    body.translate(0, 0.8, 0);
    const head = new THREE.SphereGeometry(0.23, 8, 6);
    head.translate(0, 1.72, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x07060b, roughness: 0.9, metalness: 0.1 });
    this.bodies = new THREE.InstancedMesh(mergeGeometries([body, head]), mat, count);
    const armL = new THREE.CapsuleGeometry(0.07, 0.75, 2, 6);
    armL.translate(0, 0.38, 0);
    armL.rotateZ(0.35);
    armL.translate(-0.28, 1.4, 0);
    const armR = armL.clone();
    armR.scale(-1, 1, 1);
    this.arms = new THREE.InstancedMesh(mergeGeometries([armL, armR]), mat, count);
    this.base = new Float32Array(count * 7);
    const lp = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // denser near the stage, fanning out behind
      const z = 9 + Math.pow(Math.random(), 1.4) * 70;
      const halfW = 18 + z * 0.55;
      let x = (Math.random() * 2 - 1) * halfW;
      // keep a little pocket free where the pit camera stands (1.5, 21), so we see past heads, not into them
      if (Math.abs(x - 1.5) < 1.1 && z > 19.6 && z < 22.6) x += x < 1.5 ? -1.2 : 1.2;
      const h = 0.88 + Math.random() * 0.24;
      this.base.set([x, 0, z, Math.random() * Math.PI * 2, h, Math.random(), Math.random() * 0.15], i * 7);
      lp.set([x + 0.2, 2.6 * h, z], i * 3);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.BufferAttribute(lp, 3));
    this.lights = new THREE.Points(lg, new THREE.PointsMaterial({
      color: 0xfff2d0, size: 0.16, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bodies.frustumCulled = this.arms.frustumCulled = false;
  }

  update(t: number, beatPhase: number, energy: number, kick: number, jump: number): void {
    for (let i = 0; i < this.count; i++) {
      const o = i * 7;
      const x = this.base[o], z = this.base[o + 2], ph = this.base[o + 3], h = this.base[o + 4], hands = this.base[o + 5], lag = this.base[o + 6];
      const p = (beatPhase - lag + 1) % 1;
      const bob = Math.pow(Math.max(0, Math.sin(p * Math.PI)), 2) * (0.08 + energy * 0.22);
      // jumps: a wave rolling back from the stage, so the field ripples instead of moving as one
      const wave = (beatPhase - z * 0.004 - lag * 0.5 + 2) % 1;
      const hop = jump * (0.5 + kick * 0.5) * Math.pow(Math.max(0, Math.sin(wave * Math.PI)), 1.5) * (0.35 + hands * 0.45);
      const low = this.crouch * (0.55 + hands * 0.25);
      this.v.set(x, bob * (1 - this.crouch) + hop, z);
      this.e.set(low * 0.5, Math.sin(t * 0.7 + ph) * 0.3, Math.sin(t * 2 + ph) * 0.05 * energy);
      this.q.setFromEuler(this.e);
      this.s.set(h, h * (1 - low * 0.45), h);
      this.m.compose(this.v, this.q, this.s);
      this.bodies.setMatrixAt(i, this.m);
      const up = hands < this.handsUp ? 1 : 0;
      this.s.set(h, h * up + 0.0001, h);
      this.m.compose(this.v, this.q, this.s);
      if (up && energy > 0.2) {
        // fist pumps: arms rock forward on the beat, pivoting at the shoulders
        const pump = Math.sin(((beatPhase - lag + 1) % 1) * Math.PI * 2) * 0.35 * energy;
        const sh = 1.4; // shoulder height in the model, before scaling
        this.armM.makeTranslation(0, sh, 0).multiply(this.tmp.makeRotationX(pump)).multiply(this.tmp.makeTranslation(0, -sh, 0));
        this.m.multiply(this.armM);
      }
      this.arms.setMatrixAt(i, this.m);
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.arms.instanceMatrix.needsUpdate = true;
    (this.lights.material as THREE.PointsMaterial).opacity = this.lightsOn * (0.75 + 0.25 * Math.sin(t * 3));
  }
}

// ------------------------------------------------------------------ confetti

export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private data: Float32Array; // x y z vx vy vz rot spin life
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private zero = new THREE.Vector3(0, 0, 0);
  constructor(readonly capacity: number) {
    const geo = new THREE.PlaneGeometry(0.22, 0.12);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.data = new Float32Array(capacity * 9);
    const c = new THREE.Color();
    for (let i = 0; i < capacity; i++) {
      this.mesh.setColorAt(i, c.setHSL(Math.random(), 0.9, 0.6));
      this.m.compose(this.zero, this.q, this.zero);
      this.mesh.setMatrixAt(i, this.m);
    }
  }
  /** Cannon burst from (x, y, z) up and out over the crowd. */
  burst(n: number, x: number, y: number, z: number, colors: THREE.Color[]): void {
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.capacity;
      this.data.set([x, y, z, (Math.random() - 0.5) * 16, 18 + Math.random() * 16, 6 + Math.random() * 14, Math.random() * 6, (Math.random() - 0.5) * 14, 9], i * 9);
      this.mesh.setColorAt(i, colors[k % colors.length].clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.2));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt: number, t: number): void {
    for (let i = 0; i < this.capacity; i++) {
      const o = i * 9;
      if (this.data[o + 8] <= 0) continue;
      this.data[o + 8] -= dt;
      const d = this.data;
      d[o + 4] -= 9.8 * dt;
      const k = Math.exp(-(d[o + 4] < 0 ? 2.6 : 0.4) * dt);
      d[o + 3] *= k; d[o + 4] = Math.max(d[o + 4] * k, -2.4); d[o + 5] *= k;
      d[o] += (d[o + 3] + Math.sin(t * 3 + i) * 0.8) * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      d[o + 6] += d[o + 7] * dt;
      if (d[o + 1] < 0.05) d[o + 8] = 0;
      this.v.set(d[o], d[o + 1], d[o + 2]);
      this.e.set(d[o + 6], d[o + 6] * 0.7, d[o + 6] * 0.3);
      this.q.setFromEuler(this.e);
      this.m.compose(this.v, this.q, d[o + 8] > 0 ? this.one : this.zero);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ sky, ground, haze, floor wash

export function softTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A living starfield: every star is purple/blue/white/magenta, twinkles at its own rate,
// and lifts "up and down" with the music — the floor rises with energy and every star
// pops on the kick. All on the GPU, so thousands of stars cost almost nothing.
const STAR_VERT = /* glsl */ `
  uniform float uTime, uEnergy, uKick, uPixel;
  attribute vec3 aColor; attribute float aPhase; attribute float aSize; attribute float aSpeed;
  varying vec3 vColor; varying float vA;
  void main() {
    vColor = aColor;
    float tw = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase * 6.2831);   // each star's own slow twinkle
    // very sensitive to the beat: energy lifts the whole sky, the kick snaps every star bright
    float beat = uEnergy * 0.55 + uKick * (0.6 + 0.4 * sin(aPhase * 12.0));
    vA = clamp(0.22 + tw * 0.7 + beat, 0.0, 1.7);
    gl_PointSize = aSize * uPixel * (0.75 + tw * 0.5 + uKick * 0.9);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const STAR_FRAG = /* glsl */ `
  varying vec3 vColor; varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    float glow = pow(core, 2.4);
    gl_FragColor = vec4(vColor * vA * (glow + core * 0.25), glow * min(1.0, vA));
  }`;

const STAR_COLORS: [number, number, number][] = [
  [0.70, 0.55, 1.0],  // purple (most common)
  [0.70, 0.55, 1.0],
  [0.55, 0.75, 1.0],  // blue
  [1.0, 1.0, 1.0],    // white
  [1.0, 1.0, 1.0],
  [1.0, 0.45, 0.9],   // magenta
  [1.0, 0.82, 0.6],   // warm amber (rare)
];

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly stars: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  private starMat: THREE.ShaderMaterial;
  constructor(pal: Palette) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
      uniforms: { uA: { value: pal.a }, uB: { value: pal.b }, uGlow: { value: 0.3 }, uWorldA: { value: new THREE.Color() }, uWorldB: { value: new THREE.Color() }, uWorld: { value: 0 } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform vec3 uA, uB, uWorldA, uWorldB; uniform float uGlow, uWorld; varying vec3 vP;
        void main(){ float h = clamp(vP.y, 0.0, 1.0);
          vec3 top = vec3(0.01, 0.008, 0.02);
          vec3 horizon = mix(uA, uB, 0.5 + 0.5 * vP.x) * (0.1 + uGlow * 0.25);
          vec3 col = mix(horizon, top, pow(h, 0.45));
          // surreal worlds repaint the sky (deep water, burning sky, nebula...)
          vec3 world = mix(uWorldA, uWorldB, pow(h, 0.6)) * (0.35 + 0.15 * sin(vP.x * 6.0 + vP.y * 4.0));
          col = mix(col, world, clamp(uWorld, 0.0, 1.0)) + world * max(0.0, uWorld - 1.0);
          gl_FragColor = vec4(col, 1.0); }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), this.mat);
    const n = 2800;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const phase = new Float32Array(n), size = new Float32Array(n), speed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 0.92 + 0.08, Math.random() * 2 - 1).normalize().multiplyScalar(380);
      pos.set([v.x, v.y, v.z], i * 3);
      const c = STAR_COLORS[(Math.random() * STAR_COLORS.length) | 0];
      col.set(c, i * 3);
      phase[i] = Math.random();
      // a handful of bright beacons, most small
      size[i] = Math.random() < 0.08 ? 2.2 + Math.random() * 1.8 : 0.9 + Math.random() * 1.1;
      speed[i] = 0.6 + Math.random() * 2.6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    g.setAttribute("aSpeed", new THREE.BufferAttribute(speed, 1));
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
      uniforms: { uTime: { value: 0 }, uEnergy: { value: 0 }, uKick: { value: 0 }, uPixel: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.stars = new THREE.Points(g, this.starMat);
    this.stars.frustumCulled = false;
  }

  /** Drive the twinkle from the music; a touch brighter in the Orbit (space) world. */
  updateStars(t: number, energy: number, kick: number, orbitMix: number, pixel: number): void {
    const u = this.starMat.uniforms;
    u.uTime.value = t;
    u.uEnergy.value = energy + orbitMix * 0.3;
    u.uKick.value = kick;
    u.uPixel.value = pixel;
  }
}

export class Haze {
  readonly group = new THREE.Group();
  readonly mat: THREE.SpriteMaterial;
  private sprites: THREE.Sprite[] = [];
  constructor(tex: THREE.Texture, count: number) {
    this.mat = new THREE.SpriteMaterial({ map: tex, color: 0x8866ff, transparent: true, opacity: 0.03, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < count; i++) {
      const s = new THREE.Sprite(this.mat);
      s.position.set((Math.random() - 0.5) * 80, 6 + Math.random() * 18, -10 + Math.random() * 26);
      s.scale.setScalar(26 + Math.random() * 24);
      this.sprites.push(s);
      this.group.add(s);
    }
  }
  update(t: number): void {
    this.sprites.forEach((s, i) => { s.position.x += Math.sin(t * 0.05 + i) * 0.01; s.position.y += Math.cos(t * 0.07 + i) * 0.006; });
  }
}

export function floorWash(tex: THREE.Texture): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(140, 90), new THREE.MeshBasicMaterial({
    map: tex, color: 0xff4fa3, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.05, 22);
  return m;
}
