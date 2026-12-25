/**
 * What happens to the picture itself: echoes that keep zooming, mirrors, melting, tape, heat, wide glass,
 * and the tunnel between two songs. One pass; it copies straight through when nothing is on.
 */
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import type { FxId } from "../show/plan";
import type { Palette } from "./fixtures";
import { NOISE } from "./glsl";

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FRAG = /* glsl */ `
  uniform sampler2D tNow, tPrev; uniform float uT, uB, uKick, uAsp, uTrails, uKal, uMelt, uGlitch, uVhs, uHeat, uFish, uTun; uniform vec3 uA, uB2, uC; varying vec2 vUv; ${NOISE}
  void main() {
    vec2 uv = vUv, c = uv - 0.5; float r2 = dot(c, c);
    if (uFish > 0.001) uv = 0.5 + c * (1.0 + uFish * (r2 * 1.5 - 0.30));
    if (uMelt > 0.001) { float k = uMelt * 0.028; uv += vec2(sin(uv.y * 9.0 + uB * 0.8) + 0.5 * sin(uv.y * 23.0 - uB), cos(uv.x * 8.0 - uB * 0.7)) * k; uv.y += uMelt * 0.05 * pow(abs(n2(vec2(uv.x * 14.0, uB * 0.12))), 2.0); }
    if (uKal > 0.001) { vec2 q = (uv - 0.5) * vec2(uAsp, 1.0); float s = 6.28318 / 6.0, a = atan(q.y, q.x) + uB * 0.02, r = length(q); a = abs(mod(a, s) - s * 0.5) + 1.05; vec2 k = vec2(cos(a), sin(a)) * r / vec2(uAsp, 1.0) + 0.5; uv = mix(uv, abs(1.0 - abs(1.0 - k)), smoothstep(0.35, 0.65, uKal)); }
    if (uGlitch > 0.001) { float t = floor(uB * 2.0), row = floor(uv.y * (10.0 + 20.0 * h1(t))); float on = step(1.0 - uGlitch * 0.35, h2(vec2(row, t))); uv.x += (h2(vec2(row, t + 3.0)) - 0.5) * 0.16 * on * uGlitch; }
    if (uVhs > 0.001) uv.x += ((n2(vec2(uv.y * 60.0, uT * 14.0)) - 0.5) * 0.004 + smoothstep(0.06, 0.0, uv.y) * (n2(vec2(uv.y * 200.0, uT * 20.0)) - 0.5) * 0.1) * uVhs;
    uv = clamp(uv, 0.001, 0.999); vec3 col = texture2D(tNow, uv).rgb;
    if (uVhs > 0.001) { col = mix(col, vec3(texture2D(tNow, uv + vec2(0.004, 0.0)).r, col.g, texture2D(tNow, uv - vec2(0.004, 0.0)).b) * (0.94 + 0.06 * sin(uv.y * 900.0)), uVhs); }
    if (uHeat > 0.001) { float l = clamp(dot(col, vec3(0.4, 0.45, 0.15)) * 1.5, 0.0, 1.0); vec3 h = mix(mix(vec3(0.02, 0.0, 0.2), vec3(0.7, 0.0, 0.5), smoothstep(0.0, 0.3, l)), mix(vec3(1.0, 0.4, 0.0), vec3(1.0, 1.0, 0.7), smoothstep(0.55, 1.0, l)), smoothstep(0.25, 0.6, l)); col = mix(col, h, uHeat); }
    if (uTrails > 0.001) { vec2 d = (vUv - 0.5) * rot2(0.012) * (1.0 - 0.022 - uKick * 0.02); vec3 p = texture2D(tPrev, d + 0.5).rgb; if (!(p.r + p.g + p.b >= 0.0 && p.r + p.g + p.b < 60000.0)) p = vec3(0.0); p = mix(p, p.brg, 0.05); float lum = max(p.r, max(p.g, p.b)); p *= smoothstep(0.10, 0.55, lum) / (1.0 + max(0.0, lum - 0.8) * 0.8); col = max(col, p * (0.66 + 0.16 * uTrails) * smoothstep(0.0, 0.25, uTrails)); }  // only lights leave a trail, never faces
    if (uTun > 0.0 && uTun < 1.0) {                          // out of one world and into the next
      vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0); float r = max(length(q), 1e-3), a = atan(q.y, q.x), reach = length(vec2(uAsp, 1.0)) * 0.5;
      float hole = smoothstep(0.0, 0.42, uTun) * reach * 1.25, out_ = smoothstep(0.62, 1.0, uTun); out_ *= out_ * reach * 1.4;
      float bend = 1.0 + 0.2 * sin((a + 0.5 * log(r)) * 7.0); float n = uT * 2.2 - log(r / bend) / 0.35066, id = floor(n), f = fract(n), k = mod(id, 4.0);
      vec3 band = k < 1.0 ? uA : k < 2.0 ? uB2 : k < 3.0 ? uC : uA * 0.4; band = mix(band * (0.6 + 0.4 * f), vec3(0.03, 0.02, 0.05), smoothstep(0.07, 0.02, min(f, 1.0 - f))) * smoothstep(0.02, 0.4, r);
      float in_ = smoothstep(hole, hole - 0.03, r) * smoothstep(out_ - 0.03, out_, r); col = mix(col, band, in_);
      col += (uC * 0.6 + 0.4) * exp(-pow(abs((r - hole) / 0.02), 2.0)) * (1.0 - smoothstep(0.35, 0.45, uTun)) * 0.8;
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

type Dial = "uTrails" | "uKal" | "uMelt" | "uGlitch" | "uVhs" | "uHeat" | "uFish";
const DIAL: Record<Exclude<FxId, "none" | "tunnel">, Dial> = { trails: "uTrails", kaleido: "uKal", melt: "uMelt", glitch: "uGlitch", vhs: "uVhs", thermal: "uHeat", fisheye: "uFish" };
const DIALS = Object.values(DIAL);

export class Psyche extends Pass {
  private mat: THREE.ShaderMaterial; private quad: FullScreenQuad; private prev: THREE.WebGLRenderTarget; private keep: THREE.WebGLRenderTarget;
  /** What the show wants, 0..1 each. */
  readonly want: Partial<Record<FxId, number>> = {};
  /** The lens the current camera has on. */
  fish = 0;
  private tun = 1;
  /** Reduced motion: only the still ones (colour, not movement). */
  calm = false;

  constructor(pal: Palette) {
    super();
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.prev = new THREE.WebGLRenderTarget(4, 4, o); this.keep = new THREE.WebGLRenderTarget(4, 4, o);
    const u: Record<string, THREE.IUniform> = { tNow: { value: null }, tPrev: { value: this.prev.texture }, uT: { value: 0 }, uB: { value: 0 }, uKick: { value: 0 }, uAsp: { value: 1 }, uTun: { value: 1 }, uA: { value: pal.a }, uB2: { value: pal.b }, uC: { value: pal.c } };
    for (const d of DIALS) u[d] = { value: 0 };
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.mat);
    this.enabled = false;
  }
  /** Travel through the tunnel into the next song. */
  travel(): void { if (!this.calm) this.tun = 0; }
  get travelling(): number { return this.tun; }

  tick(dt: number, t: number, beat: number, kick: number, real = dt): void {
    const u = this.mat.uniforms; let on = false;
    for (const [fx, d] of Object.entries(DIAL) as [FxId, Dial][]) {
      let to = this.want[fx] ?? 0; if (d === "uFish") to = Math.max(to * 0.6, this.fish); if (this.calm && d !== "uHeat") to = 0;
      u[d].value += (to - u[d].value) * (1 - Math.exp(-dt / (to > u[d].value ? 0.08 : 0.4))); if (u[d].value < 0.003 && !to) u[d].value = 0; on ||= u[d].value > 0;
    }
    if (d_cut(this.fish, u.uFish.value)) u.uFish.value = this.fish; // a camera cut changes the glass at once
    this.tun = Math.min(1, this.tun + real / 4.2); u.uTun.value = this.tun; u.uT.value = t; u.uB.value = beat; u.uKick.value = kick;
    this.enabled = on || this.tun < 1;
  }
  setSize(w: number, h: number): void { this.prev.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); this.keep.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); this.mat.uniforms.uAsp.value = w / Math.max(1, h); }
  render(r: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const u = this.mat.uniforms; u.tNow.value = read.texture; u.tPrev.value = this.prev.texture;
    if (u.uTrails.value > 0) { r.setRenderTarget(this.keep); this.quad.render(r); [this.prev, this.keep] = [this.keep, this.prev]; u.tPrev.value = this.keep.texture; }
    r.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(r);
  }
  dispose(): void { this.prev.dispose(); this.keep.dispose(); this.mat.dispose(); this.quad.dispose(); }
}
const d_cut = (want: number, now: number) => Math.abs(want - now) > 0.4;
