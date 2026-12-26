/**
 * The ten big ideas, built. Each has a level that eases in and out, so a set piece can start, stop or be
 * taken over by hand at any moment and the stage always ends up back where it was.
 */
import * as THREE from "three";
import { CONCEPTS, type ConceptId } from "../show/plan";
import { FIELD } from "./body";
import { MARK } from "./choreo";
import type { Crowd } from "./crowd";
import type { Palette } from "./fixtures";
import { NOISE } from "./glsl";
import type { Screens } from "./screens";

const FIRE_VERT = /* glsl */ `
  attribute vec4 aAt; varying vec2 vUv; varying float vS; uniform float uUp, uT;
  void main() { vUv = uv; vS = aAt.w; float h = (2.1 + 0.8 * sin(uT * 7.0 + aAt.w * 40.0)) * uUp; vec3 c = aAt.xyz; vec3 to = normalize(vec3(cameraPosition.x - c.x, 0.0, cameraPosition.z - c.z)); vec3 r = cross(vec3(0.0, 1.0, 0.0), to);
    gl_Position = projectionMatrix * viewMatrix * vec4(c + r * position.x * 1.5 + vec3(0.0, position.y * h, 0.0), 1.0); }`;
const FIRE_FRAG = /* glsl */ `
  uniform float uUp, uT; uniform vec3 uA; varying vec2 vUv; varying float vS; ${NOISE}
  void main() { float n = fbm(vec2(vUv.x * 3.0 + vS * 9.0, vUv.y * 2.2 - uT * 2.6)); float w = mix(0.40, 0.05, pow(abs(vUv.y), 0.8)) * (0.7 + 0.6 * n); float b = smoothstep(w, w * 0.2, abs(vUv.x - 0.5 + (n - 0.5) * 0.3 * vUv.y)) * smoothstep(1.0, 0.3, vUv.y + n * 0.3);
    vec3 c = mix(vec3(0.8, 0.07, 0.0), vec3(1.0, 0.5, 0.08), smoothstep(0.1, 0.6, b * (1.2 - vUv.y))); c = mix(c, vec3(1.0, 0.85, 0.5), smoothstep(0.75, 1.0, b * (1.15 - vUv.y))); gl_FragColor = vec4(mix(c, uA * 1.4, 0.12) * b * uUp * 1.2, b * uUp); }`;

const CRACK_FRAG = /* glsl */ `
  uniform float uGo, uLevel, uKick, uT; uniform vec3 uA, uC; varying vec2 vP; ${NOISE}
  void main() {
    vec2 q = vP + (vec2(n2(vP * 0.35), n2(vP.yx * 0.35 + 9.0)) - 0.5) * 5.0; vec2 g = q / 7.5, i = floor(g), f = fract(g); float a = 9.0, b = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); vec2 r = o + vec2(h2(i + o), h2(i + o + 17.0)) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    float e = sqrt(b) - sqrt(a), far = length(vP - vec2(0.0, 5.0)); float open = smoothstep(uGo * 85.0, uGo * 85.0 - 16.0, far);
    float w = (0.05 + 0.05 * uKick) * open; float line = smoothstep(w, w * 0.15, e) * open; float glow = exp(-e * 9.0) * open * 0.35;
    vec3 hot = mix(vec3(1.0, 0.28, 0.04), uA, 0.35); gl_FragColor = vec4((mix(hot, mix(uC, vec3(1.0), 0.5), line) * line * 1.6 + hot * glow) * uLevel * (0.55 + uKick * 0.9), 1.0);
  }`;

const SLAB_VERT = /* glsl */ `
  attribute vec4 aAt; attribute vec4 aHow; uniform float uUp, uT, uHang; varying vec3 vN; varying vec3 vL; varying vec3 vW;
  mat2 r2(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
  void main() { float u = clamp(uUp * 1.5 - aHow.z * 0.5, 0.0, 1.0); u = u * u * (3.0 - 2.0 * u); vec3 p = position * vec3(aHow.x, aHow.y, 0.55); vec3 n = normal; float spin = (uT * 0.12 + aHow.w * 6.0) * u;
    p.xz = r2(spin) * p.xz; n.xz = r2(spin) * n.xz; float tip = sin(uT * 0.25 + aHow.w * 9.0) * 0.35 * u; p.yz = r2(tip) * p.yz; n.yz = r2(tip) * n.yz;
    vec3 at = vec3(aAt.x, mix(-aHow.y - 1.0, aAt.y + sin(uT * 0.4 + aHow.w * 12.0) * 0.8, u), aAt.z); vec3 w = at + p; vN = n; vL = position; vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
const SLAB_FRAG = /* glsl */ `
  uniform vec3 uA, uB, uC; uniform float uKick, uLevel; varying vec3 vN; varying vec3 vL; varying vec3 vW; ${NOISE}
  void main() { vec3 n = normalize(vN), v = normalize(cameraPosition - vW); float rough = fbm3(vW * 0.7); vec3 q = abs(vL) * 2.0; float edge = max(min(smoothstep(0.965, 1.0, q.x), smoothstep(0.985, 1.0, q.y)), max(min(smoothstep(0.965, 1.0, q.x), smoothstep(0.9, 1.0, q.z)), min(smoothstep(0.985, 1.0, q.y), smoothstep(0.9, 1.0, q.z))));
    vec3 c = vec3(0.018, 0.017, 0.024) * (0.5 + rough) + uA * max(0.0, dot(n, normalize(vec3(-0.5, 0.2, 0.8)))) * 0.10 * rough + uB * pow(abs(1.0 - max(0.0, dot(n, v))), 3.0) * 0.35; gl_FragColor = vec4((c + uC * edge * (0.4 + uKick * 1.4)) * uLevel, 1.0); }`;

const DECK = 2.2;
/** The sides of the platform: dark steel, with light climbing up it. */
const RAM_VERT = "varying vec3 vW; varying vec3 vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }";
const RAM_FRAG = /* glsl */ `
  uniform vec3 uA, uB, uC; uniform float uKick, uLevel, uUp; varying vec3 vW; varying vec3 vN;
  void main() { float h = vW.y - 2.2, along = abs(vN.x) > 0.5 ? vW.z : vW.x; float v = abs(fract((h - abs(along) * 0.55 - uUp * 0.8) / 1.5) - 0.5), line = smoothstep(0.10, 0.05, v), glow = smoothstep(0.42, 0.0, v) * 0.16;
    float panel = smoothstep(0.02, 0.05, abs(fract(along / 1.1) - 0.5)); vec3 c = vec3(0.012, 0.012, 0.017) * panel + mix(uA, uB, clamp(h / 9.0, 0.0, 1.0)) * (line * (0.45 + uKick * 0.8) + glow) * panel; gl_FragColor = vec4(c * uLevel, 1.0); }`;

const FAR_VERT = /* glsl */ `
  attribute float aSeed; uniform float uLevel, uT, uPx, uB; varying float vA; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); float wave = 0.5 + 0.5 * sin(length(position.xz) * 0.09 - uB * 3.14159); vA = uLevel * (0.25 + 0.75 * wave) * step(fract(aSeed * 7.0), uLevel + 0.1) * (0.6 + 0.4 * sin(uT * (1.0 + aSeed * 3.0) + aSeed * 90.0)); gl_PointSize = clamp(uPx * 0.55 / -v.z, 1.0, 5.0); gl_Position = projectionMatrix * v; }`;
const FAR_FRAG = "uniform vec3 uC; varying float vA; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(mix(uC, vec3(1.0, 0.97, 0.9), 0.65) * smoothstep(0.5, 0.0, d) * vA, 1.0); }";

export class SetPieces {
  readonly group = new THREE.Group();
  /** 0..1, how far in each idea is. */
  readonly level: Record<ConceptId, number> = Object.fromEntries(CONCEPTS.map((c) => [c, 0])) as Record<ConceptId, number>;
  /** Height of the performer's platform above the deck, and how fast it is going up. */
  lift = 0; climbing = 0;
  /** Everything else on the stage, so it can rock. */
  rock = 0;
  private u: Record<string, THREE.IUniform>;
  private fire: THREE.Mesh; private crack: THREE.Mesh; private slabs: THREE.Mesh; private far: THREE.Points; private mirror: THREE.Group; private platform: THREE.Group; private stages: THREE.Mesh[] = []; private rim: THREE.MeshBasicMaterial; private ram: THREE.ShaderMaterial;
  private fireUp = { value: 0 }; private slabUp = { value: 0 }; private farUp = { value: 0 }; private go = { value: 0 }; private crackUp = { value: 0 };
  private crackSince = 0;

  constructor(pal: Palette, crowd: Crowd, rich: boolean) {
    this.u = { uT: { value: 0 }, uB: { value: 0 }, uKick: { value: 0 }, uLevel: { value: 1 }, uA: { value: pal.a }, uB2: { value: pal.b }, uC: { value: pal.c }, uPx: { value: 900 } };
    const u = this.u;
    // --- ritual: a ring of fire round the island, and torches down the runway
    const at: number[] = []; for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; if (Math.abs(Math.sin(a) * 6.2) < FIELD.runway && Math.cos(a) < 0) continue; at.push(Math.sin(a) * 6.2, 1.45, FIELD.islandZ + Math.cos(a) * 6.2, i * 0.137); }
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) at.push(s * 3.3, 1.45, 12 + i * 5, i * 0.31 + s);
    this.fire = this.many(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), { aAt: [at, 4] }, new THREE.ShaderMaterial({ vertexShader: FIRE_VERT, fragmentShader: FIRE_FRAG, uniforms: { uT: u.uT, uUp: this.fireUp, uA: u.uA }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    // --- earthquake: cracks through the field
    this.crack = new THREE.Mesh(new THREE.PlaneGeometry(150, 130), new THREE.ShaderMaterial({ vertexShader: "varying vec2 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }", fragmentShader: CRACK_FRAG, uniforms: { uT: u.uT, uKick: u.uKick, uA: u.uA, uC: u.uC, uGo: this.go, uLevel: this.crackUp }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.crack.rotation.x = -Math.PI / 2; this.crack.position.set(0, 0.09, 55); this.crack.visible = false; this.group.add(this.crack);
    // --- ascension and afterworld: slabs of the stage leave the ground
    const A: number[] = [], H: number[] = []; const N = 22;
    for (let i = 0; i < N; i++) { const s = i % 2 ? 1 : -1, r = (k: number) => { const x = Math.sin(i * 91.7 + k * 13.3) * 43758.5; return x - Math.floor(x); }; A.push(s * (12 + r(1) * 26), 9 + r(2) * 21, -6 + r(3) * 52, 0); H.push(1.2 + r(4) * 2.4, 3.5 + r(5) * 7, r(6), r(7)); }
    this.slabs = this.many(new THREE.BoxGeometry(1, 1, 1), { aAt: [A, 4], aHow: [H, 4] }, new THREE.ShaderMaterial({ vertexShader: SLAB_VERT, fragmentShader: SLAB_FRAG, uniforms: { uT: u.uT, uUp: this.slabUp, uHang: { value: 0 }, uA: u.uA, uB: u.uB2, uC: u.uC, uKick: u.uKick, uLevel: u.uLevel } }));
    // --- infinite crowd: lights to the horizon, and everybody again, overhead
    const pos: number[] = [], seed: number[] = []; for (let i = 0; i < (rich ? 9000 : 3000); i++) { const a = Math.random() * Math.PI * 2, r = 80 + Math.pow(Math.random(), 0.7) * 270; pos.push(Math.sin(a) * r, 2, 30 + Math.cos(a) * r); seed.push(Math.random()); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    this.far = new THREE.Points(fg, new THREE.ShaderMaterial({ vertexShader: FAR_VERT, fragmentShader: FAR_FRAG, uniforms: { uLevel: this.farUp, uT: u.uT, uB: u.uB, uC: u.uC, uPx: u.uPx }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.far.frustumCulled = false; this.group.add(this.far);
    this.mirror = crowd.overhead(); this.mirror.visible = false; if (rich) this.group.add(this.mirror);
    // --- the performer's platform: three stages that slide out of each other, each with a rim of light, and a deck on top
    this.rim = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.ram = new THREE.ShaderMaterial({ vertexShader: RAM_VERT, fragmentShader: RAM_FRAG, uniforms: { uA: u.uA, uB: u.uB2, uC: u.uC, uKick: u.uKick, uLevel: u.uLevel, uUp: { value: 0 } } });
    this.platform = new THREE.Group(); this.platform.position.set(MARK.x, DECK, MARK.z);
    const ring = (w: number, d: number, on: THREE.Object3D, y: number) => { for (const [sx, sz, x, z] of [[w + 0.06, 0.06, 0, d / 2], [w + 0.06, 0.06, 0, -d / 2], [0.06, d, w / 2, 0], [0.06, d, -w / 2, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.07, sz), this.rim); e.position.set(x, y, z); on.add(e); } };
    for (const [w, d] of [[4.6, 3.8], [4.0, 3.2], [3.4, 2.6]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d).translate(0, 0.5, 0), this.ram), g = new THREE.Group(); g.add(m); ring(w, d, g, 0); this.stages.push(m); this.platform.add(g); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(5, 0.22, 4.2), new THREE.MeshStandardMaterial({ color: 0x0c0b12, roughness: 0.7, metalness: 0.4 })); ring(5, 4.2, top, 0.09); top.name = "top"; this.platform.add(top);
    this.platform.traverse((o) => o.layers.enable(1)); this.group.add(this.platform);
  }

  private many(src: THREE.BufferGeometry, at: Record<string, [number[], number]>, mat: THREE.ShaderMaterial): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry(); g.index = src.index; for (const n of ["position", "normal", "uv"]) if (src.getAttribute(n)) g.setAttribute(n, src.getAttribute(n));
    for (const [n, [v, k]] of Object.entries(at)) { g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(v), k)); g.instanceCount = v.length / k; }
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.visible = false; this.group.add(m); return m;
  }

  /** `want`: how much of each idea should be there now (0 = none). */
  update(o: { t: number; dt: number; beat: number; kick: number; level: number; px: number; calm: boolean; want: Partial<Record<ConceptId, number>>; rise: number; /** The performer is on it. */ aboard: boolean; screens: Screens }): void {
    const { dt, want, screens } = o, u = this.u, L = this.level;
    u.uT.value = o.t; u.uB.value = o.beat; u.uKick.value = o.kick; u.uLevel.value = Math.max(0.12, Math.min(1.2, o.level)); u.uPx.value = o.px;
    for (const c of CONCEPTS) { const to = want[c] ?? 0; L[c] += (to - L[c]) * (1 - Math.exp(-dt / (to > L[c] ? (c === "earthquake" || c === "collapse" ? 0.35 : 0.9) : 0.8))); if (L[c] < 0.004 && !to) L[c] = 0; }
    this.fireUp.value = L.ritual; this.fire.visible = L.ritual > 0.01;
    this.crackSince = want.earthquake ? this.crackSince + dt : L.earthquake > 0.02 ? this.crackSince : 0;
    this.go.value = Math.min(1, this.crackSince / 2.2); this.crackUp.value = L.earthquake; this.crack.visible = L.earthquake > 0.01;
    this.slabUp.value = Math.max(L.ascension, L.afterworld * 0.85); this.slabs.visible = this.slabUp.value > 0.01;
    this.farUp.value = Math.max(L.infinite, L.afterworld * 0.25); this.far.visible = this.farUp.value > 0.01;
    this.mirror.visible = L.infinite > 0.25;
    screens.doors.value = L.giant; screens.portal.value = L.portal; screens.glitch.value = L.collapse * 0.12 + L.earthquake * o.kick * 0.03;
    screens.fall.value += ((want.collapse ? 1 : 0) - screens.fall.value) * (1 - Math.exp(-dt / (want.collapse ? 1.5 : 1.1)));
    this.rock = o.calm ? 0 : (L.earthquake * (0.012 + o.kick * 0.02) + L.collapse * 0.018) * Math.sin(o.t * 9);
    // up nine metres and more, slowly off the ground, slowly to a stop, and only once they are standing on it
    const up = o.aboard ? Math.max(want.ascension ? 10 : 0, o.rise ? 7 + o.rise * 2.5 : 0, want.void ? 1.2 : 0) : 0, w = 0.95;
    for (let left = Math.min(dt, 0.2); left > 0; left -= 0.02) { const h = Math.min(0.02, left); this.climbing += (w * w * (up - this.lift) - 2 * w * this.climbing) * h; this.lift = Math.max(0, this.lift + this.climbing * h); }
    const each = this.lift / this.stages.length;
    this.stages.forEach((m, i) => { m.scale.y = Math.max(0.001, each); m.parent!.position.y = each * i; m.parent!.visible = this.lift > 0.05; });
    this.platform.getObjectByName("top")!.position.y = this.lift - 0.095; this.ram.uniforms.uUp.value = this.lift;
    this.rim.color.copy(u.uC.value as THREE.Color).multiplyScalar((0.4 + o.kick * 1.1) * u.uLevel.value);
  }
}
