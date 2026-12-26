/** The physical festival: the stage (from Blender), lights, lasers, confetti, sky. */
import * as THREE from "three";
import { loadStage } from "./assets";
import { NOISE } from "./glsl";
import type { SetId } from "./sets";

export interface Palette { a: THREE.Color; b: THREE.Color; c: THREE.Color }

// ------------------------------------------------------------------ stage structure

const STAGE_VERT = /* glsl */ `
  attribute vec4 aPaint; uniform float uFit, uBass, uKick, uT, uB, uRise, uHands, uJaw; varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vMat; varying float vAo;
  void main() {
    vec3 p = position * uFit; vL = p; vMat = aPaint.x; vAo = aPaint.y / 255.0; vN = normalize(mat3(modelMatrix) * normal);
    if (aPaint.x == 3.0) p.z += (uKick * 0.085 + uBass * 0.035) * smoothstep(0.35, 0.9, abs(normal.z));   // the cones move
    float part = aPaint.z;                                                                                // somebody very big, coming up out of the tunnel
    if (part > 0.5 && part < 2.5) {
      if (part > 1.5) { float a = uJaw * 0.20, s = sin(a), c = cos(a); vec2 q = p.yz - vec2(9.4, -18.6); p.yz = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + vec2(9.4, -18.6); }
      float a = sin(uT * 0.31) * 0.13, s = sin(a), c = cos(a); vec2 q = p.xz - vec2(0.0, -17.6); p.xz = vec2(c * q.x + s * q.y, -s * q.x + c * q.y) + vec2(0.0, -17.6); vN.xz = vec2(c * vN.x + s * vN.z, -s * vN.x + c * vN.z);
      p.y -= (1.0 - uRise) * 27.0 + uKick * 0.12;
    }
    if (part > 2.5) { float side = part > 3.5 ? 1.0 : -1.0, a = side * (0.06 + 0.10 * sin(uB * 1.5708 + side)) * uHands, s = sin(a), c = cos(a); vec2 q = p.xy - vec2(side * 8.5, 0.0); p.xy = vec2(c * q.x + s * q.y, -s * q.x + c * q.y) + vec2(side * 8.5, 0.0); p.y -= (1.0 - uHands) * 16.0; }
    vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const STAGE_FRAG = /* glsl */ `
  uniform float uBass, uKick, uLevel, uT, uB, uBlow, uDust, uHeat, uFlood, uStrobe, uMap, uLava, uAwake; uniform sampler2D uNow; uniform vec3 uA, uB2, uC, uFog; uniform float uFogDensity;
  varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vMat; varying float vAo;
  ${NOISE}
  void main() {
    float mat = floor(vMat + 0.5); if (mat == 14.0 && uDust < 0.5) discard;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n;
    float rough = n3(vL * 1.7) * 0.6 + n3(vL * 7.0) * 0.4;
    vec3 base = mat == 0.0 ? vec3(0.055) : mat == 3.0 ? vec3(0.030) : mat == 5.0 ? mix(vec3(0.030, 0.027, 0.030), vec3(0.062, 0.050, 0.046), rough) : mat == 9.0 ? vec3(0.10) * (0.6 + 0.6 * rough) : mat == 11.0 ? mix(vec3(0.42, 0.28, 0.02), vec3(0.012), step(0.5, fract((vL.x + vL.z) * 1.4))) : mat == 13.0 ? vec3(0.075) : mat == 14.0 ? vec3(0.7) : mat == 8.0 ? vec3(0.022) : mat == 15.0 ? mix(vec3(0.050, 0.028, 0.021), vec3(0.115, 0.068, 0.048), rough) : mat == 16.0 ? vec3(0.058, 0.046, 0.041) * (0.8 + 0.35 * rough) : mat == 17.0 ? vec3(0.020) : vec3(0.012);
    float metal = mat == 0.0 || mat == 13.0 || mat == 17.0 ? 1.0 : mat == 5.0 ? 0.55 : mat == 3.0 ? 0.5 : 0.15, open = vAo * (0.3 + 0.7 * vAo);
    // two coloured washes from the bars, one from the field, and whatever the screens throw forward
    vec3 bars = normalize(vec3(-vW.x * 0.35, 21.0 - vW.y, 4.0 - vW.z) + vec3(0.0, 0.0, 0.01)), house = normalize(vec3(sin(uT * 0.2) * 0.4, 0.35, 1.0)), screen = normalize(vec3(-vW.x * 0.3, 17.0 - vW.y, -15.0 - vW.z));
    vec3 tone = mix(uA, uB2, 0.5 + 0.5 * sin(vW.x * 0.16 + uT * 0.15)), k1 = tone * max(0.0, dot(n, bars)) * 1.5, k2 = mix(uC, vec3(1.0), 0.3) * max(0.0, dot(n, house)) * 0.8 * (1.0 - uFlood), k3 = mix(uA, uC, 0.4) * max(0.0, dot(n, screen)) * (1.4 + uFlood * 2.0);
    vec3 c = base * (0.10 + (k1 + k2 + k3) * (0.75 + uKick * 0.5)) * open * uLevel;
    float edge = pow(abs(1.0 - max(0.0, dot(n, v))), 3.0);
    c += metal * vAo * uLevel * (tone * pow(max(0.0, dot(n, normalize(bars + v))), 26.0) * 0.55 + uC * pow(max(0.0, dot(n, normalize(house + v))), 40.0) * 0.30 + tone * edge * 0.16);
    if (mat == 3.0) { float ring = pow(max(0.0, dot(n, normalize(vec3(0.2, 0.9, 0.5)))), 3.0); c += tone * ring * (0.02 + uKick * 0.34 + uBass * 0.08) * uLevel * (0.4 + 0.6 * vAo); }
    if (mat == 4.0) c = uC * (0.35 + uKick * 0.9) * max(0.08, uLevel);
    if (mat == 6.0) {                                       // light runs up the ribs and along the spine on every beat
      float up = length(vec2(vW.y, vW.x * 0.35 - 8.0)) * 0.030 + vW.z * 0.012, wave = pow(abs(1.0 - fract(uB * 0.5 - up)), 7.0);
      c = mix(uA, uC, wave) * (0.10 + wave * 2.1 + uKick * 0.25) * max(0.05, uLevel);
    }
    if (mat == 9.0) {                                       // the slab: cracks that glow where it was hit
      vec2 q = vL.zy - vec2(1.2, 3.98); float r = length(q), a = atan(q.y, q.x) * 6.0, crack = smoothstep(0.10, 0.0, abs(fract(a + n3(vec3(q * 3.0, 1.0)) * 2.0) - 0.5) * r) * smoothstep(1.7, 0.1, r);
      c += (mix(uC, vec3(1.0, 0.5, 0.2), 0.5) * crack * 1.5 + uC * exp(-pow(abs((r - (1.0 - uBlow) * 2.4) / 0.13), 2.0)) * 0.7) * uBlow * uBlow * step(0.5, n.x);
    }
    if (mat == 12.0) c = vec3(1.0, 0.72, 0.42) * 0.5;
    if (mat == 15.0) {                                      // the rock: the picture thrown on it, and what is running down inside it
      vec3 pic = texture2D(uNow, vec2(vW.x / 104.0 + 0.5, clamp(vW.y / 48.0, 0.0, 1.0))).rgb; pic /= 1.0 + 0.6 * max(pic.r, max(pic.g, pic.b));
      c += pic * pic * mix(vec3(1.0), uA * 1.3, 0.35) * uMap * (0.25 + 0.75 * max(0.0, n.z)) * (0.35 + 0.65 * rough) * open * uLevel;
      float vein = abs(n3(vec3(vL.xy * 0.16, 4.0 + uT * 0.02)) - 0.5) + abs(n3(vec3(vL.xy * 0.55, 9.0)) - 0.5) * 0.35, flow = 0.55 + 0.45 * sin(vL.y * 0.7 + uT * 2.2 + n3(vL * 0.5) * 6.0);
      c += mix(uC, vec3(1.0, 0.30, 0.03), 0.65) * (smoothstep(0.075, 0.0, vein) * 1.5 * flow + smoothstep(0.20, 0.0, vein) * 0.10) * uLava * (0.55 + uKick * 0.6) * max(0.05, uLevel);
    }
    if (mat == 16.0 || mat == 17.0) c += (mix(uA, vec3(1.0, 0.07, 0.03), 0.6) * pow(max(0.0, dot(n, normalize(vec3(0.0, -0.75, 0.6)))), 1.6) * 2.2 + uC * edge * 1.2) * (base + 0.012) * (1.2 + uKick) * 3.4 * uAwake * uLevel;   // lit from underneath
    if (mat == 18.0) c = mix(vec3(1.0, 0.05, 0.015), vec3(1.0, 0.34, 0.10), pow(max(0.0, dot(n, v)), 6.0)) * uAwake * (0.9 + uKick * 1.5) * max(0.1, uLevel) + 0.004;
    if (mat == 19.0) c = vec3(1.0, 0.60, 0.13) * (0.22 + uKick * 0.75) * max(0.08, uLevel);
    if (mat == 20.0) {                                      // the rings: light runs in through the tunnel
      float k = floor((-9.2 - vL.z) / 2.6 + 0.5), wave = pow(abs(1.0 - fract(uB * 0.5 - k / 7.0)), 5.0);
      c = mix(mix(uA, vec3(1.0, 0.06, 0.04), 0.45), uC, wave * 0.7) * (0.20 + wave * 2.0 + uKick * 0.25) * max(0.05, uLevel);
    }
    c += vec3(1.0, 0.42, 0.12) * uHeat * open * max(0.0, dot(n, normalize(vec3(0.0, 0.3, 1.0)))) * (base * 6.0 + 0.012) + vec3(0.8, 0.85, 1.0) * uStrobe * base * 2.0 * open;
    float d = length(cameraPosition - vW), f = 1.0 - exp(-d * d * uFogDensity * uFogDensity); gl_FragColor = vec4(mix(c, uFog, f), 1.0);
  }`;

export interface StageBuild {
  group: THREE.Group; trussY: number; deckY: number; lipZ: number; width: number;
  /** Somebody just hit the slab. */ blow(): void;
  /** Which stage stands here. */ use(id: SetId): void; /** What the screens are showing, for throwing on the rock. */ picture(t: THREE.Texture): void;
  update(o: { t: number; dt: number; beat: number; bass: number; kick: number; level: number; heat: number; flood: number; strobe: number; fog: number; dust: boolean; rise: number; hands: number; jaw: number; map: number; lava: number }): void;
  dispose(): void;
}

/** The stages, modelled in Blender (art/festival/stage.py and summit.py): the deck, the runway, the rig and the slab, inside a ribcage or in front of a mountain. One draw call. */
export function buildStage(pal: Palette, fog: THREE.FogExp2): StageBuild {
  const group = new THREE.Group(), n = (value: number) => ({ value }); let gone = false, blow = 0, now: SetId = "ribcage"; const built: Partial<Record<SetId, THREE.Mesh>> = {}, asked = new Set<SetId>();
  const mat = new THREE.ShaderMaterial({ vertexShader: STAGE_VERT, fragmentShader: STAGE_FRAG, side: THREE.DoubleSide, uniforms: {
    uFit: n(1), uBass: n(0), uKick: n(0), uLevel: n(1), uT: n(0), uB: n(0), uBlow: n(0), uDust: n(0), uHeat: n(0), uFlood: n(0), uStrobe: n(0), uRise: n(0), uHands: n(0), uJaw: n(0), uMap: n(0), uLava: n(0), uAwake: n(0), uNow: { value: null }, uA: { value: pal.a }, uB2: { value: pal.b }, uC: { value: pal.c }, uFog: { value: fog.color }, uFogDensity: n(fog.density) } });
  // the one that was up stays up until the next one is in
  const show = () => { if (built[now]) for (const [id, m] of Object.entries(built)) m.visible = id === now; };
  const fetchOne = (id: SetId) => { if (asked.has(id)) return; asked.add(id); void loadStage(id).then((s) => {
    if (gone) return;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(s.position, 4, true)); g.setAttribute("normal", new THREE.BufferAttribute(s.normal, 4, true)); g.setAttribute("aPaint", new THREE.BufferAttribute(s.paint, 4)); g.setIndex(new THREE.BufferAttribute(s.index, 1));
    mat.uniforms.uFit.value = s.scale; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.layers.enable(1); m.visible = false; group.add(m); built[id] = m; show();
  }).catch((e: unknown) => { asked.delete(id); console.warn("The stage didn't load.", e); }); };
  fetchOne(now);
  return {
    group, trussY: 22, deckY: 2.2, lipZ: 6, width: 44, blow() { blow = 1; }, use(id) { now = id; fetchOne(id); show(); }, picture(t) { mat.uniforms.uNow.value = t; }, dispose() { gone = true; },
    update(o) {
      const u = mat.uniforms; blow *= Math.exp(-o.dt / 0.55);
      u.uT.value = o.t; u.uB.value = o.beat; u.uBass.value = o.bass; u.uKick.value = o.kick; u.uLevel.value = Math.max(0.06, o.level); u.uBlow.value = blow; u.uDust.value = o.dust ? 1 : 0; u.uHeat.value = o.heat; u.uFlood.value = o.flood; u.uStrobe.value = o.strobe; u.uFogDensity.value = o.fog; u.uRise.value = o.rise; u.uHands.value = o.hands; u.uJaw.value = o.jaw; u.uMap.value = o.map; u.uLava.value = o.lava; u.uAwake.value = Math.min(1, o.rise * 1.6);
    },
  };
}

// ------------------------------------------------------------------ moving-head beams

const BEAM_VERT = /* glsl */ `
  varying float vAlong; varying vec3 vN; varying float vNear; varying vec3 vW;
  void main() {
    vAlong = -position.y;                       // 0 at the lamp, 1 at the far end
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    vec3 s = vec3(dot(modelMatrix[0], modelMatrix[0]), dot(modelMatrix[1], modelMatrix[1]), dot(modelMatrix[2], modelMatrix[2]));
    vN = mat3(modelMatrix) * (normal / s);      // the cone is stretched fifty times along its length: its sides have to know
    vNear = smoothstep(6.0, 26.0, distance(cameraPosition, wp.xyz)); // fade near the lens so the camera is never inside a beam
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uIntensity, uTime;
  varying float vAlong; varying vec3 vN; varying float vNear; varying vec3 vW;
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
    float core = pow(abs(dot(normalize(vN), normalize(cameraPosition - vW))), 2.6);
    float fall = pow(abs(1.0 - vAlong), 1.6) * (1.0 + 2.5 * pow(abs(1.0 - vAlong), 12.0)); // hot spot at the lamp
    float a = 0.45 * core * fall * smoke * uIntensity * vNear;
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

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  constructor(pal: Palette) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
      uniforms: { uA: { value: pal.a }, uB: { value: pal.b }, uGlow: { value: 0.3 } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform vec3 uA, uB; uniform float uGlow; varying vec3 vP;
        void main(){ float h = clamp(vP.y, 0.0, 1.0);
          vec3 top = vec3(0.01, 0.008, 0.02);
          vec3 horizon = mix(uA, uB, 0.5 + 0.5 * vP.x) * (0.035 + uGlow * 0.11);
          vec3 col = mix(horizon, top, pow(abs(h), 0.45));
          gl_FragColor = vec4(col, 1.0); }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), this.mat);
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
