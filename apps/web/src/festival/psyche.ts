/**
 * What happens to the picture itself: echoes that keep zooming, mirrors, melting, tape, heat, wide glass,
 * and the tunnel between two songs. One pass; it copies straight through when nothing is on.
 */
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import type { FxId } from "../show/plan";
import type { Palette } from "./fixtures";
import { NOISE } from "./glsl";
import { swallow } from "./hole";

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FRAG = /* glsl */ `
  uniform sampler2D tNow, tPrev, tOld; uniform float uGhost, uVeil, uBlur, uWhite, uInk, uT, uB, uKick, uAsp, uTrails, uKal, uMelt, uGlitch, uVhs, uHeat, uFish, uTun, uPull, uSize, uOut; uniform vec2 uHoleAt; uniform vec3 uA, uB2, uC, uInkC; varying vec2 vUv; ${NOISE}
  void main() {
    vec2 uv = vUv, c = uv - 0.5; float r2 = dot(c, c);
    if (uFish > 0.001) uv = 0.5 + c * (1.0 + uFish * (r2 * 1.5 - 0.30));
    if (uMelt > 0.001) { float k = uMelt * 0.028; uv += vec2(sin(uv.y * 9.0 + uB * 0.8) + 0.5 * sin(uv.y * 23.0 - uB), cos(uv.x * 8.0 - uB * 0.7)) * k; uv.y += uMelt * 0.05 * pow(abs(n2(vec2(uv.x * 14.0, uB * 0.12))), 2.0); }
    if (uKal > 0.001) { vec2 q = (uv - 0.5) * vec2(uAsp, 1.0); float s = 6.28318 / 6.0, a = atan(q.y, q.x) + uB * 0.02, r = length(q); a = abs(mod(a, s) - s * 0.5) + 1.05; vec2 k = vec2(cos(a), sin(a)) * r / vec2(uAsp, 1.0) + 0.5; uv = mix(uv, abs(1.0 - abs(1.0 - k)), smoothstep(0.35, 0.65, uKal)); }
    if (uGlitch > 0.001) { float t = floor(uB * 2.0), row = floor(uv.y * (10.0 + 20.0 * h1(t))); float on = step(1.0 - uGlitch * 0.35, h2(vec2(row, t))); uv.x += (h2(vec2(row, t + 3.0)) - 0.5) * 0.16 * on * uGlitch; }
    if (uVhs > 0.001) uv.x += ((n2(vec2(uv.y * 60.0, uT * 14.0)) - 0.5) * 0.004 + smoothstep(0.06, 0.0, uv.y) * (n2(vec2(uv.y * 200.0, uT * 20.0)) - 0.5) * 0.1) * uVhs;
    vec2 hq = (vUv - uHoleAt) * vec2(uAsp, 1.0); float hr = max(length(hq), 1e-3), ha = atan(hq.y, hq.x), far_ = length(vec2(uAsp, 1.0)) * 0.78, hz = uSize * far_, lost = 0.0; bool hole_ = uPull + uSize > 0.001, burst = uOut > 0.0 && uOut < 1.0;
    if (hole_) {                                             // everything runs down the drain: nearer the hole is further out in the picture, and wound round it
      float sr = hr * (1.0 + uPull * uPull * 2.6) + uPull * 0.075 / (hr + 0.14), sa = ha + uPull * 1.05 / (hr + 0.24); vec2 q = vec2(cos(sa), sin(sa)) * sr / vec2(uAsp, 1.0) + (uv - vUv); uv = uHoleAt + q;
      vec2 e = max(-uv, uv - 1.0); lost = smoothstep(0.0, 0.05, max(e.x, e.y));
    }
    if (burst) uv -= hq / hr / vec2(uAsp, 1.0) * exp(-pow(abs((hr - uOut * far_ * 1.15) / 0.10), 2.0)) * 0.09;
    uv = clamp(uv, 0.001, 0.999); vec3 col = texture2D(tNow, uv).rgb;
    if (uBlur > 0.001) { col = vec3(0.0); for (int i = 0; i < 14; i++) col += min(texture2D(tNow, clamp(uv + vec2((float(i) - 6.5) / 14.0 * 0.34 * uBlur, 0.0), 0.001, 0.999)).rgb, 6.0); col /= 14.0; }   // the camera whips round
    if (uVhs > 0.001) { col = mix(col, vec3(texture2D(tNow, uv + vec2(0.004, 0.0)).r, col.g, texture2D(tNow, uv - vec2(0.004, 0.0)).b) * (0.94 + 0.06 * sin(uv.y * 900.0)), uVhs); }
    if (uHeat > 0.001) { float l = clamp(dot(col, vec3(0.4, 0.45, 0.15)) * 1.5, 0.0, 1.0); vec3 h = mix(mix(vec3(0.02, 0.0, 0.2), vec3(0.7, 0.0, 0.5), smoothstep(0.0, 0.3, l)), mix(vec3(1.0, 0.4, 0.0), vec3(1.0, 1.0, 0.7), smoothstep(0.55, 1.0, l)), smoothstep(0.25, 0.6, l)); col = mix(col, h, uHeat); }
    if (uTrails > 0.001) { vec2 d = (vUv - 0.5) * rot2(0.012) * (1.0 - 0.022 - uKick * 0.02); vec3 p = texture2D(tPrev, d + 0.5).rgb; if (!(p.r + p.g + p.b >= 0.0 && p.r + p.g + p.b < 60000.0)) p = vec3(0.0); p = mix(p, p.brg, 0.05); float lum = max(p.r, max(p.g, p.b)); p *= smoothstep(0.10, 0.55, lum) / (1.0 + max(0.0, lum - 0.8) * 0.8); col = max(col, p * (0.66 + 0.16 * uTrails) * smoothstep(0.0, 0.25, uTrails)); }  // only lights leave a trail, never faces
    if (hole_ || burst) {
      float lg = log(hr), arm = 0.5 + 0.5 * sin(ha * 5.0 + lg * 7.0 + uT * 5.0), thin = pow(abs(0.5 + 0.5 * sin(ha * 13.0 + lg * 17.0 + uT * 9.0)), 6.0);
      vec3 oil = 0.5 + 0.5 * cos(6.28318 * (lg * 0.55 + uT * 0.28 + ha / 6.28318 + vec3(0.0, 0.33, 0.67))), dye = mix(mix(uA, uB2, arm), uC, thin); vec3 beyond = mix(dye, oil, 0.45) * (0.10 + 0.55 * arm * arm + 0.9 * thin) * smoothstep(0.0, 0.35, hr);   // what is left where the picture was
      if (hole_) {
        float near = exp(-hr * 2.4) * uPull; col = mix(col, col * oil * 2.2 + dye * 0.10, clamp(near * 1.3, 0.0, 0.85)); col = mix(col, beyond, lost);
        float w = max(hz, 0.004), show_ = smoothstep(0.0, 0.05, uSize) * (1.0 - smoothstep(0.35, 0.9, uSize)); vec2 d = rot2(0.42) * hq; d.y *= 3.6; float dr = length(d) / w, da = atan(d.y, d.x);
        float disc = smoothstep(1.35, 1.75, dr) * smoothstep(6.2, 2.0, dr) * (0.55 + 0.45 * sin(dr * 7.0 - da * 2.0 - uT * 8.0)) * (1.0 + 0.75 * cos(da)); vec3 fire = mix(vec3(1.0, 0.86, 0.68), mix(uC, oil, 0.4), smoothstep(1.4, 4.2, dr)) * disc * (0.9 + uKick * 0.7) * show_;
        col += fire * step(0.0, d.y); col *= smoothstep(w * 0.97, w * 1.03, hr);                                                          // behind it, then the dark itself
        col += (uC * 0.6 + vec3(1.0, 0.86, 0.72)) * (exp(-pow(abs((hr - w * 1.07) / (w * 0.05 + 0.0015)), 2.0)) * 1.3 + exp(-pow(abs((hr - w * 1.30) / (w * 0.16 + 0.002)), 2.0)) * 0.35) * show_ + fire * step(d.y, 0.0);   // the ring of light, and what passes in front
      }
      if (burst) { float R = uOut * far_ * 1.15; col = mix(col, beyond * 0.9, smoothstep(R - 0.03, R, hr)); col += mix(uC, oil, 0.5) * exp(-pow(abs((hr - R) / 0.035), 2.0)) * 1.2 * (1.0 - uOut); }
    }
    if (uTun > 0.0 && uTun < 1.0) {                          // out of one world and into the next
      vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0); float r = max(length(q), 1e-3), a = atan(q.y, q.x), reach = length(vec2(uAsp, 1.0)) * 0.5;
      float hole = smoothstep(0.0, 0.42, uTun) * reach * 1.25, out_ = smoothstep(0.62, 1.0, uTun); out_ *= out_ * reach * 1.4;
      float bend = 1.0 + 0.2 * sin((a + 0.5 * log(r)) * 7.0); float n = uT * 2.2 - log(r / bend) / 0.35066, id = floor(n), f = fract(n), k = mod(id, 4.0);
      vec3 band = k < 1.0 ? uA : k < 2.0 ? uB2 : k < 3.0 ? uC : uA * 0.4; band = mix(band * (0.6 + 0.4 * f), vec3(0.03, 0.02, 0.05), smoothstep(0.07, 0.02, min(f, 1.0 - f))) * smoothstep(0.02, 0.4, r);
      float in_ = smoothstep(hole, hole - 0.03, r) * smoothstep(out_ - 0.03, out_, r); col = mix(col, band, in_);
      col += (uC * 0.6 + 0.4) * exp(-pow(abs((r - hole) / 0.02), 2.0)) * (1.0 - smoothstep(0.35, 0.45, uTun)) * 0.8;
    }
    if (uGhost > 0.001) col = mix(col, texture2D(tOld, 0.5 + (vUv - 0.5) * (1.0 - 0.05 * (1.0 - uGhost))).rgb, uGhost);       // the last shot, still there
    if (uInk > 0.001) { float l = dot(col, vec3(0.35, 0.45, 0.20)); col = mix(col, uInkC * l * 1.9 + vec3(1.0) * max(0.0, l - 1.1) * 0.5, uInk); }                    // everything in one colour
    if (uVeil > 0.001) {                                       // smoke across the lens
      vec2 q = vUv * vec2(uAsp, 1.0) * 2.2 + vec2(uT * 0.35, -uT * 0.6); float n = fbm(q + fbm(q * 1.7) * 1.4), k = smoothstep(1.0 - uVeil * 1.35, 1.35 - uVeil * 1.35, n * 0.9 + 0.1 + 0.25 * (1.0 - vUv.y));
      col = mix(col, mix(uA, uB2, n) * (0.10 + 0.22 * n) + 0.05 * n, max(k, smoothstep(0.75, 1.0, uVeil)));
    }
    col = mix(col, uC * 0.35 + 1.0, uWhite);
    gl_FragColor = vec4(col, 1.0);
  }`;

type Dial = "uHole" | "uTrails" | "uKal" | "uMelt" | "uGlitch" | "uVhs" | "uHeat" | "uFish";
const DIAL: Record<Exclude<FxId, "none" | "tunnel">, Dial> = { trails: "uTrails", kaleido: "uKal", melt: "uMelt", glitch: "uGlitch", vhs: "uVhs", thermal: "uHeat", fisheye: "uFish", blackhole: "uHole" };
const DIALS = Object.values(DIAL);

export class Psyche extends Pass {
  private mat: THREE.ShaderMaterial; private quad: FullScreenQuad; private prev: THREE.WebGLRenderTarget; private keep: THREE.WebGLRenderTarget;
  /** What the show wants, 0..1 each. */
  readonly want: Partial<Record<FxId, number>> = {};
  /** The lens the current camera has on. */
  fish = 0;
  private tun = 1;
  /** The black hole: seconds since it opened (none: -1), and how long it has to eat everything. */
  private holeT = -1; private fall = 3;
  /** Where on the picture it is, 0..1 from the bottom left. */
  readonly holeAt = new THREE.Vector2(0.5, 0.56);
  /** The join between two cameras, set every frame by whoever is cutting. See cuts.ts. */
  readonly join = { keep: false, ghost: 0, veil: 0, blur: 0 };
  /** 0..1 blown out, and 0..1 everything in `inkColour`. */
  white = 0; ink = 0; readonly inkColour = new THREE.Color();
  private old: THREE.WebGLRenderTarget; private copy: THREE.ShaderMaterial;
  /** Reduced motion: only the still ones (colour, not movement). */
  calm = false;

  constructor(pal: Palette) {
    super();
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.prev = new THREE.WebGLRenderTarget(4, 4, o); this.keep = new THREE.WebGLRenderTarget(4, 4, o); this.old = new THREE.WebGLRenderTarget(4, 4, o);
    this.copy = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: "uniform sampler2D t; varying vec2 vUv; void main() { gl_FragColor = texture2D(t, vUv); }", uniforms: { t: { value: null } }, depthTest: false, depthWrite: false });
    const u: Record<string, THREE.IUniform> = { tNow: { value: null }, tPrev: { value: this.prev.texture }, tOld: { value: this.old.texture }, uGhost: { value: 0 }, uVeil: { value: 0 }, uBlur: { value: 0 }, uWhite: { value: 0 }, uInk: { value: 0 }, uInkC: { value: this.inkColour }, uT: { value: 0 }, uB: { value: 0 }, uKick: { value: 0 }, uAsp: { value: 1 }, uTun: { value: 1 }, uPull: { value: 0 }, uSize: { value: 0 }, uOut: { value: 0 }, uHoleAt: { value: this.holeAt }, uA: { value: pal.a }, uB2: { value: pal.b }, uC: { value: pal.c } };
    for (const d of DIALS) u[d] = { value: 0 };
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.mat);
    this.enabled = false;
  }
  /** Travel through the tunnel into the next song. */
  travel(): void { if (!this.calm) this.tun = 0; }
  /** Open the black hole. Everything is inside it after `fall` seconds, and then the next world bursts out. */
  absorb(fall: number): void { if (!this.calm && !this.absorbing) { this.holeT = 0; this.fall = Math.max(0.6, fall); } }
  /** The drop landed: let go now, whatever the clock says. */
  release(): void { if (this.holeT >= 0 && this.holeT < this.fall) this.holeT = this.fall; }
  get absorbing(): boolean { return this.holeT >= 0; }
  get travelling(): number { return this.tun; }

  tick(dt: number, t: number, beat: number, kick: number, real = dt): void {
    const u = this.mat.uniforms; let on = false;
    for (const [fx, d] of Object.entries(DIAL) as [FxId, Dial][]) {
      let to = this.want[fx] ?? 0; if (d === "uFish") to = Math.max(to * 0.6, this.fish); if (this.calm && d !== "uHeat") to = 0;
      u[d].value += (to - u[d].value) * (1 - Math.exp(-dt / (to > u[d].value ? 0.08 : 0.4))); if (u[d].value < 0.003 && !to) u[d].value = 0; on ||= u[d].value > 0;
    }
    if (d_cut(this.fish, u.uFish.value)) u.uFish.value = this.fish; // a camera cut changes the glass at once
    this.tun = Math.min(1, this.tun + real / 4.2); u.uTun.value = this.tun; u.uT.value = t; u.uB.value = beat; u.uKick.value = kick;
    if (this.holeT >= 0) this.holeT += real;
    const h = swallow(this.holeT, this.fall), stay = u.uHole.value; if (!h.on) this.holeT = -1;
    u.uPull.value = Math.max(h.pull, stay * 0.34); u.uSize.value = Math.max(h.size, stay * 0.085 * (1 + kick * 0.3)); u.uOut.value = h.on ? h.out : 0; on ||= h.on;
    const j = this.join; u.uGhost.value = j.ghost; u.uVeil.value = j.veil; u.uBlur.value = j.blur; u.uWhite.value = this.white; u.uInk.value = this.ink;
    this.enabled = on || this.tun < 1 || j.keep || j.ghost + j.veil + j.blur + this.white + this.ink > 0.001;
  }
  setSize(w: number, h: number): void { this.old.setSize(w, h); this.prev.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); this.keep.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); this.mat.uniforms.uAsp.value = w / Math.max(1, h); }
  render(r: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const u = this.mat.uniforms; u.tNow.value = read.texture; u.tPrev.value = this.prev.texture;
    if (this.join.keep) { this.copy.uniforms.t.value = read.texture; this.quad.material = this.copy; r.setRenderTarget(this.old); this.quad.render(r); this.quad.material = this.mat; }
    if (u.uTrails.value > 0) { r.setRenderTarget(this.keep); this.quad.render(r); [this.prev, this.keep] = [this.keep, this.prev]; u.tPrev.value = this.keep.texture; }
    r.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(r);
  }
  dispose(): void { this.prev.dispose(); this.keep.dispose(); this.old.dispose(); this.copy.dispose(); this.mat.dispose(); this.quad.dispose(); }
}
const d_cut = (want: number, now: number) => Math.abs(want - now) > 0.4;
