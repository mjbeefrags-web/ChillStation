/**
 * The video. One picture is drawn per frame into a texture and every screen on the site shows it: the back
 * screen (105 panels that can open like doors, sink into a tunnel or fall down), the towers and the wings.
 * The towers carry the live cameras, graded.
 */
import * as THREE from "three";
import { SCREENS, type LiveLook, type ScreenId, type ShotId } from "../show/plan";
import { LIVE_LOOKS } from "../show/plan";
import type { Palette } from "./fixtures";
import { NOISE, SPACE } from "./glsl";
import type { SetId } from "./sets";

// ------------------------------------------------------------------ picture programs

/** The live feed, in the song's grade. */
const GRADE = /* glsl */ `
  uniform sampler2D uFeed; uniform float uLook;
  vec3 graded(vec2 uv) {
    if (uLook > 1.5 && uLook < 2.5) { uv.x += (n2(vec2(uv.y * 40.0, uT * 9.0)) - 0.5) * 0.012 + step(0.97, n2(vec2(uv.y * 3.0, floor(uT * 5.0)))) * 0.04; }
    vec3 c = texture2D(uFeed, uv).rgb; float l = dot(c, vec3(0.35, 0.5, 0.15));
    if (uLook < 0.5) return c * 1.5;
    if (uLook < 1.5) { l = clamp(l * 2.2, 0.0, 1.0); return mix(mix(vec3(0.02, 0.0, 0.16), vec3(0.75, 0.0, 0.5), smoothstep(0.0, 0.35, l)), mix(vec3(1.0, 0.45, 0.0), vec3(1.0, 1.0, 0.75), smoothstep(0.6, 1.0, l)), smoothstep(0.3, 0.65, l)); }
    if (uLook < 2.5) { float r = texture2D(uFeed, uv + vec2(0.008, 0.0)).r, b = texture2D(uFeed, uv - vec2(0.008, 0.0)).b; return vec3(r, c.g, b) * (1.25 + 0.25 * sin(uv.y * 420.0)) + 0.03; }
    if (uLook < 3.5) return mix(uA * 0.12, mix(uC, vec3(1.0), 0.4), smoothstep(0.10, 0.16, l));
    float m = 0.5 + 0.5 * sin(l * 26.0 + uv.y * 9.0 - uT * 1.5); return mix(vec3(0.03, 0.03, 0.05), mix(uA, vec3(1.0), 0.5), pow(abs(m), 2.0)) * smoothstep(0.02, 0.2, l) * 1.3;
  }`;

const HEAD = /* glsl */ `
  uniform float uT, uB, uKick, uBass, uEnergy, uVocal, uSeed, uAspect; uniform vec3 uA, uB2, uC; uniform sampler2D uArt; uniform float uHasArt;
  varying vec2 vUv;
  const vec3 INK = vec3(0.045, 0.03, 0.06);
  vec3 four(float k) { k = mod(k, 4.0); return k < 1.0 ? uA : k < 2.0 ? uB2 : k < 3.0 ? uC : mix(uA, uB2, 0.5) * 0.55; }
  /* Bands that keep growing out of the middle for ever: every one the same shape, a step larger. */
  vec3 zoom(vec2 p, float bend, float twist, float every) {
    float r = max(length(p), 1e-3), n = uB * every + uKick * 0.12 - log(r / bend) / 0.35066;
    float id = floor(n), f = fract(n), w = 0.075;
    vec3 c = four(id) * (0.72 + 0.28 * f);
    c = mix(c, INK, smoothstep(w, w * 0.35, min(f, 1.0 - f)));
    c = mix(c, INK, smoothstep(0.42, 0.04, r));
    return c + (uC * 0.5 + 0.5) * exp(-r * r * 90.0) * (0.5 + uBass);
  }
`;

/** Every program: \`vec3 show(vec2 p, vec2 uv)\`, p is centred with y in −1..1. */
const PROGRAM: Record<ScreenId, string> = {
  petals: `vec3 show(vec2 p, vec2 uv) { float r = length(p), a = atan(p.y, p.x) + 0.12 * log(r + 0.01) + uT * 0.05; float n = 7.0 + floor(uSeed * 4.0); return zoom(p, 1.0 + 0.2 * sin(a * n) + 0.06 * sin(a * 3.0 - uT), 0.0, 0.5); }`,
  whirlpool: `vec3 show(vec2 p, vec2 uv) { float r = length(p), a = atan(p.y, p.x) + (1.1 + uSeed * 0.5) * log(r + 0.01) - uT * 0.1; return zoom(p, 1.0 + 0.27 * sin(a * (5.0 + floor(uSeed * 3.0))), 0.0, 0.5); }`,
  frames: `vec3 show(vec2 p, vec2 uv) { p = rot2(0.16 * log(length(p) + 0.05) + sin(uB * 0.1) * 0.3) * p; float a = atan(p.y, p.x); float b = 1.06 / pow(abs(pow(abs(abs(cos(a)) / 1.35), 7.0) + pow(abs(abs(sin(a)) * 1.15), 7.0)), 1.0 / 7.0); return zoom(p, b, 0.0, 0.5); }`,
  zigzag: `vec3 show(vec2 p, vec2 uv) { float a = atan(p.y, p.x) / 6.28318 + 0.5; float n = 10.0 + floor(uSeed * 8.0); float z = abs(fract(a * n) * 2.0 - 1.0); vec3 c = zoom(p, 0.85 + 0.32 * z, 0.0, 1.0); return c; }`,
  clouds: `vec3 show(vec2 p, vec2 uv) { p.y += 0.25; float a = atan(p.y, p.x) + 0.3 * log(length(p) + 0.01); return zoom(p, 0.86 + 0.3 * abs(sin(a * (3.0 + floor(uSeed * 3.0)) + uT * 0.04)), 0.0, 0.25); }`,
  kaleido: `vec3 show(vec2 p, vec2 uv) {
    float n = 5.0 + floor(uSeed * 5.0), a = atan(p.y, p.x) + uB * 0.03, r = length(p) * (0.85 - uKick * 0.06); float s = 6.28318 / n; a = abs(mod(a, s) - s * 0.5);
    vec2 q = r * vec2(cos(a), sin(a)); float g = 0.0, m = 9.0; vec2 k = vec2(0.72 + 0.16 * sin(uB * 0.055), 0.46 + 0.14 * cos(uB * 0.041));
    for (int i = 0; i < 7; i++) { q = abs(q) / clamp(dot(q, q), 0.18, 4.0) - k; float l = length(q); g += exp(-l * 3.0); m = min(m, abs(q.x)); }
    vec3 c = mix(uA, uB2, 0.5 + 0.5 * sin(g * 3.6 + uB * 0.2)); c = mix(c, uC, 0.5 + 0.5 * cos(g * 5.0 + 1.0)); return c * (0.18 + g * 0.55) + mix(uC, vec3(1.0), 0.5) * exp(-m * 26.0) * (0.35 + uBass * 0.6); }`,
  melt: `vec3 show(vec2 p, vec2 uv) {
    vec2 q = p * (1.3 + uSeed); float t = uB * 0.09; for (int i = 0; i < 5; i++) { float k = float(i); q += vec2(sin(q.y * 1.7 + t + k * 1.3), cos(q.x * 1.5 - t * 1.2 + k)) * (0.62 - k * 0.07); }
    float v = (q.x + q.y) * 0.9 + uBass * 0.5, id = floor(v), f = fract(v); vec3 c = four(id); c = mix(c, INK, smoothstep(0.1, 0.03, min(f, 1.0 - f))); return c * (0.75 + 0.35 * f); }`,
  chrome: `vec3 show(vec2 p, vec2 uv) {
    vec2 e = vec2(0.02, 0.0); float t = uB * 0.07;
    #define H(q) (fbm((q) * 1.6 + vec2(t, -t) + fbm((q) * 1.3 - t) * 1.6) + uKick * 0.03 * sin(length(q) * 9.0 - uB * 3.14159))
    float h = H(p); vec3 n = normalize(vec3(h - H(p + e.xy), h - H(p + e.yx), 0.035)); float f = n.y * 0.5 + 0.5, s = pow(max(0.0, dot(n, normalize(vec3(0.4, 0.6, 0.7)))), 22.0);
    vec3 c = mix(mix(INK, uA, smoothstep(0.1, 0.45, f)), mix(uB2, vec3(1.0), smoothstep(0.65, 1.0, f)), smoothstep(0.42, 0.6, f)); return c * (0.45 + 0.4 * f) + s * mix(uC, vec3(1.0), 0.6) * 1.2; }`,
  eye: `vec3 show(vec2 p, vec2 uv) {
    vec2 g = vec2(sin(floor(uB / 4.0) * 2.4), cos(floor(uB / 4.0) * 1.7) * 0.5) * 0.17; float blink = smoothstep(0.0, 0.16, abs(fract(uB / 16.0) - 0.5) * 2.0 ) ;
    float open = 0.72 * (0.12 + 0.88 * blink); float lid = open * (1.0 - pow(abs(abs(p.x) / 1.75), 2.0)); float in_ = smoothstep(0.0, 0.03, lid - abs(p.y));
    vec2 q = p - g; float r = length(q), a = atan(q.y, q.x); float pu = 0.17 + uBass * 0.13; float fib = fbm(vec2(a * 9.0, r * 2.5 - uB * 0.05)) ;
    vec3 iris = mix(uB2, uA, smoothstep(pu, 0.62, r)) * (0.35 + 1.5 * pow(abs(fib), 1.4)); iris = mix(iris, uC, exp(-pow(abs((r - pu - 0.05) / 0.05), 2.0)) * 0.8); iris *= smoothstep(0.63, 0.57, r) ;
    vec3 white = mix(vec3(0.75, 0.68, 0.72), uA, 0.25) * (0.55 - 0.3 * abs(p.x)) + pow(abs(1.0 - abs(n2(vec2(a * 5.0, r * 6.0)) * 2.0 - 1.0)), 14.0) * vec3(0.7, 0.05, 0.1);
    vec3 c = mix(white, iris, smoothstep(0.64, 0.6, r)); c *= smoothstep(pu - 0.01, pu + 0.03, r); c += smoothstep(0.07, 0.03, length(q - vec2(-0.13, 0.15))) * 0.9;
    vec3 skin = zoom(p, 1.0 + 0.12 * sin(a * 12.0), 0.0, 0.25) * 0.55; return mix(skin, c, in_) + uC * exp(-pow(abs((lid - abs(p.y)) / 0.025), 2.0)) * 0.6; }`,
  warp: `vec3 show(vec2 p, vec2 uv) { float a = atan(p.y, p.x), r = length(p) + 0.02; vec3 c = mix(INK, uA * 0.3, exp(-r * 1.5)); for (int k = 0; k < 3; k++) { float K = float(k), cell = floor((a / 6.28318 + 0.5) * (60.0 + K * 34.0)); float h = h1(cell + K * 91.0 + floor(uSeed * 50.0)); float z = fract(h * 7.0 - uB * (0.12 + 0.1 * h) + 0.16 / r * 0.35); float st = smoothstep(0.9, 1.0, z) * smoothstep(0.08, 0.5, r) * step(0.45, h); c += four(floor(h * 40.0)) * st * (0.6 + uKick); } return c + uC * exp(-r * 9.0) * (0.6 + uBass); }`,
  grid: `vec3 show(vec2 p, vec2 uv) { float y = p.y + 0.12; if (y > 0.0) { float s = length(vec2(p.x, y - 0.42)); vec3 sun = mix(uB2, uC, clamp(y, 0.0, 1.0)) * smoothstep(0.52, 0.5, s) * step(0.12 * (1.0 - y), fract(y * 11.0 - uB * 0.06)); return sun + uA * 0.14 * (1.0 - y) + uA * exp(-y * 14.0) * 0.6; }
    float z = 0.28 / -y; vec2 q = vec2(p.x * z * 2.4, z * 2.4 + uB * 0.5); float h = n2(q * 0.6) * smoothstep(0.4, 2.0, abs(p.x * z)); vec2 f = abs(fract(q + h * 0.6) - 0.5); float l = smoothstep(0.44, 0.5, max(f.x, f.y)); return mix(uA * 0.05, mix(uA, uB2, h), l) * (0.35 + uKick * 0.6 + 0.6 * h) * exp(-z * 0.11) * 1.7; }`,
  rain: `vec3 show(vec2 p, vec2 uv) { float n = 46.0; vec2 c = floor(vec2(uv.x * n, uv.y * n / uAspect * 0.62)); float s = h1(c.x + 3.0), y = uv.y * n / uAspect * 0.62; float d = fract((y + uB * (2.0 + s * 5.0) * 0.5) / 26.0 + s * 9.0); vec2 f = fract(vec2(uv.x * n, y)); float g = h2(c + floor(uB * 0.5 * (0.5 + s))); vec2 m = floor(f * vec2(4.0, 5.0)); float on = step(0.45, h2(m + g * 40.0)) * step(0.08, f.x) * step(f.x, 0.88); vec3 col = mix(uA, uB2, s); return col * on * pow(abs(1.0 - d), 5.0) * 1.7 + mix(uC, vec3(1.0), 0.5) * on * smoothstep(0.05, 0.0, d) + uA * 0.03; }`,
  cells: `vec3 show(vec2 p, vec2 uv) { vec2 q = p * (2.6 + uSeed * 1.6), i = floor(q), f = fract(q); float a = 9.0, b = 9.0; vec2 id = i; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), h = vec2(h2(i + o), h2(i + o + 17.0)); vec2 r = o + 0.5 + 0.42 * sin(uB * 0.14 + 6.28 * h) - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = i + o; } else if (d < b) b = d; } float e = sqrt(b) - sqrt(a), k = h2(id); vec3 c = four(floor(k * 40.0)) * (0.25 + 0.75 * step(fract(k * 13.0 + floor(uB) * 0.31), 0.35 + uEnergy * 0.4)); return mix(INK, c * (1.0 - sqrt(a) * 0.5), smoothstep(0.04, 0.1, e)) + uC * smoothstep(0.1, 0.02, e) * uKick * 0.7; }`,
  moire: `vec3 show(vec2 p, vec2 uv) { vec2 o = vec2(sin(uB * 0.07), cos(uB * 0.09)) * 0.42; float a = sin(length(p - o) * (26.0 + uSeed * 10.0) - uB * 0.8), b = sin(length(p + o) * (26.0 + uSeed * 10.0) + uB * 0.6); float v = smoothstep(-0.12, 0.12, a * b); return mix(INK, mix(uA, uB2, smoothstep(-1.0, 1.0, p.x + a * 0.3)), v) + uC * pow(max(0.0, a * b), 5.0) * (0.25 + uKick * 0.6); }`,
  fire: `vec3 show(vec2 p, vec2 uv) { vec2 q = vec2(p.x * 1.6, p.y * 1.1 - uB * 0.55); float n = fbm(q + fbm(q * 1.8 + uT * 0.1) * 1.3), h = clamp(n * 1.7 - (uv.y * 1.05 - 0.28 - uBass * 0.22), 0.0, 1.4); vec3 c = mix(INK * 0.4, uA, smoothstep(0.15, 0.5, h)); c = mix(c, uB2, smoothstep(0.45, 0.8, h)); return mix(c, mix(uC, vec3(1.0), 0.4), smoothstep(0.85, 1.25, h)) * smoothstep(0.05, 0.3, h) * 1.15; }`,
  hole: `vec3 show(vec2 p, vec2 uv) { float R = 0.3 + uBass * 0.03; vec2 q = p / R; float r = length(q); vec4 b = blackHole(q, uT * 1.4, mix(uC, vec3(1.0), 0.35), mix(uA, uB2, 0.4)); vec2 l = q - q / max(r * r, 0.4) * 1.6; float s = 0.0; vec2 g = l * 5.0, i = floor(g); s = step(0.94, h2(i)) * smoothstep(0.35, 0.0, length(fract(g) - 0.5)); vec3 bg = vec3(0.9, 0.9, 1.0) * s + mix(uA, uB2, 0.5) * pow(abs(fbm(l * 0.5 + uT * 0.02)), 2.5) * 0.9; return bg * b.a + b.rgb; }`,
  live: `vec3 show(vec2 p, vec2 uv) { vec2 q = (uv - 0.5) * vec2(uAspect / 1.7778, 1.0); q *= 0.8 - uKick * 0.02; float k = floor(mod(uB / 16.0, 3.0)); if (k > 1.5) { q.x = mod(q.x + 0.18, 0.36) - 0.18; } else if (k > 0.5) q.x = abs(q.x) - 0.14; vec2 u = q + 0.5; float in_ = step(0.0, u.x) * step(u.x, 1.0); vec3 c = graded(clamp(u, 0.0, 1.0)) * in_; return c + uA * 0.05; }`,
  cover: `vec3 show(vec2 p, vec2 uv) { if (uHasArt < 0.5) { float v = sin(p.x * 3.0 + uB * 0.25) + sin(p.y * 4.0 - uB * 0.3) + sin(length(p) * 5.0 - uB * 0.4); return mix(uA, uB2, 0.5 + 0.5 * sin(v)) * 0.7; } vec2 q = p / (1.0 + uKick * 0.03); float s = floor(uv.y * 36.0); q.x += sin(s * 0.7 + uB * 0.4) * 0.03 * uEnergy; vec2 u = vec2(abs(mod(q.x + 1.0, 4.0) - 2.0) , q.y + 1.0) * 0.5; if (abs(q.x) < 1.0) u.x = q.x * 0.5 + 0.5; float edge = smoothstep(1.0, 1.06, abs(q.x)); return texture2D(uArt, u).rgb * mix(1.0, 0.35, edge); }`,
  static: `vec3 show(vec2 p, vec2 uv) { float f = floor(uT * 10.0); float g = h2(floor(uv * vec2(190.0 * uAspect * 0.5, 190.0)) + f * 3.7); float bar = smoothstep(0.12, 0.0, abs(fract(uv.y - uB * 0.06) - 0.5)); float roll = n2(vec2(uv.y * 7.0, uB * 0.25)); vec3 c = mix(INK, mix(uA, vec3(0.8), 0.35), g * (0.22 + 0.5 * roll)); return c + bar * uB2 * 0.22 * (0.6 + g) + uC * 0.5 * step(0.985, n2(vec2(floor(uv.y * 60.0), floor(uB * 2.0)))) ; }`,
};

const QUAD_VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

// ------------------------------------------------------------------ the hardware

const PANEL_VERT = /* glsl */ `
  attribute vec2 aCell; uniform vec2 uCells, uSize; uniform float uDoors, uFall, uPortal, uKick, uB, uWave;
  varying vec2 vUv; varying vec2 vIn; varying float vDim;
  float hh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  mat2 r2(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
  void main() {
    vec2 size = uSize / uCells; vIn = uv; vUv = (aCell + uv) / uCells;
    vec3 at = vec3((aCell + 0.5 - uCells * 0.5) * size, 0.0); vec3 p = vec3(position.xy * size * 0.985, 0.0);
    float h = hh(aCell), g = hh(aCell + 9.0);
    at.x += sign(at.x + 0.001) * uDoors * uSize.x * 0.34 * (1.0 - 0.12 * h);                     // open like doors
    at.z -= uPortal * exp(-dot(at.xy, at.xy) / 70.0) * 13.0;                                      // sink into the tunnel
    at.z += sin(at.x * 0.22 + at.y * 0.12 - uB * 3.14159) * uWave * (0.3 + uKick);
    float f = clamp(uFall * 1.7 - h * 0.7, 0.0, 1.0); f *= f;                                     // come off the wall one by one
    p.yz = r2(f * (g - 0.5) * 7.0) * p.yz; p.xz = r2(f * (h - 0.5) * 5.0) * p.xz;
    at += vec3((g - 0.5) * 9.0, -uSize.y * 1.15, 5.0 * h) * f;
    vDim = 1.0 - f * 0.75;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at + p, 1.0);
  }`;
const PANEL_FRAG = /* glsl */ `
  uniform sampler2D uNow, uWas; uniform float uMix, uBright, uGlitch, uB; uniform vec2 uLeds; varying vec2 vUv; varying vec2 vIn; varying float vDim;
  float hh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  void main() {
    vec2 uv = (floor(vUv * uLeds) + 0.5) / uLeds;
    float row = floor(uv.y * 28.0); uv.x += (hh(vec2(row, floor(uB * 4.0))) - 0.5) * uGlitch * step(0.55, hh(vec2(row, floor(uB * 4.0) + 5.0)));
    float w = smoothstep(0.0, 0.14, uMix * 1.14 - (hh(floor(vUv * vec2(30.0, 14.0))) * 0.35 + length(vUv - 0.5) * 0.9));   // the new picture spreads from the middle
    vec3 c = mix(texture2D(uWas, uv).rgb, texture2D(uNow, uv).rgb, w);
    vec2 f = fract(vUv * uLeds) - 0.5; float far = clamp(length(fwidth(vUv * uLeds)) * 1.3, 0.0, 1.0);
    float led = mix(smoothstep(0.62, 0.25, length(f)) * 1.35, 0.82, far);
    float seam = smoothstep(0.0, 0.012, min(min(vIn.x, 1.0 - vIn.x), min(vIn.y, 1.0 - vIn.y)));
    c = c / (1.0 + 0.45 * max(c.r, max(c.g, c.b)));                       // keep colour when it's bright
    gl_FragColor = vec4(c * led * uBright * vDim * mix(0.55, 1.0, seam), 1.0);
  }`;

const BACK_FRAG = "void main() { gl_FragColor = vec4(0.006, 0.006, 0.01, 1.0); }";

export interface ScreenTier { width: number; feed: number }

export class Screens {
  readonly group = new THREE.Group();
  /** Everything but the picture itself, moved by the set pieces. */
  readonly doors = { value: 0 }; readonly fall = { value: 0 }; readonly portal = { value: 0 }; readonly glitch = { value: 0 };
  /** Which angle the feed camera is on, for the desk. */
  feedShot: ShotId = "stage";
  private wave = { value: 0.25 };
  private u: Record<string, THREE.IUniform>;
  private mats = new Map<ScreenId, THREE.ShaderMaterial>();
  private quad: THREE.Mesh; private flat = new THREE.Scene(); private lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private now: THREE.WebGLRenderTarget; private was: THREE.WebGLRenderTarget; private copy: THREE.ShaderMaterial;
  readonly feed: THREE.WebGLRenderTarget; readonly feedCam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 400);
  private bright = { value: 1 }; private sideBright = { value: 1 }; private mixU = { value: 1 };
  private program: ScreenId = "cover";
  /** What hangs only on one of the stages. */
  private only: Record<SetId, THREE.Object3D[]> = { ribcage: [], summit: [] };
  private frame = 0;

  constructor(private renderer: THREE.WebGLRenderer, pal: Palette, tier: ScreenTier) {
    const W = tier.width, H = Math.round(W * 28 / 60), opts = { depthBuffer: false, type: THREE.HalfFloatType };
    this.now = new THREE.WebGLRenderTarget(W, H, opts); this.was = new THREE.WebGLRenderTarget(W, H, opts);
    this.feed = new THREE.WebGLRenderTarget(tier.feed, Math.round(tier.feed * 9 / 16), { depthBuffer: true });
    this.u = {
      uT: { value: 0 }, uB: { value: 0 }, uKick: { value: 0 }, uBass: { value: 0 }, uEnergy: { value: 0 }, uVocal: { value: 0 }, uSeed: { value: 0.3 }, uAspect: { value: 60 / 28 },
      uA: { value: pal.a }, uB2: { value: pal.b }, uC: { value: pal.c }, uArt: { value: null }, uHasArt: { value: 0 }, uFeed: { value: this.feed.texture }, uLook: { value: 0 },
    };
    this.copy = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: "uniform sampler2D t; varying vec2 vUv; void main() { gl_FragColor = texture2D(t, vUv); }", uniforms: { t: { value: this.now.texture } }, depthTest: false, depthWrite: false });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copy);
    this.quad.frustumCulled = false;
    this.flat.add(this.quad);
    this.feedCam.layers.set(1);

    // --- the back screen, taller than the speakers in front of it
    const back = this.wall(60, 28, 15, 7, new THREE.Vector2(240, 112), this.bright, false);
    back.position.set(0, 17.5, -15);
    this.group.add(back);
    back.layers.enable(1); // the cameras can see the screen they feed: that's the endless picture-in-picture
    this.only.ribcage.push(back);
    this.floor();
    // --- twelve towers curving out round the field, and the wings either side of the stage
    const shape = new THREE.PlaneGeometry(3, 8.4);
    for (const side of [-1, 1]) for (let k = 0; k < 6; k++) {
      const m = new THREE.Mesh(shape, this.towerMat(k, side)), a = 0.12 + k * 0.17;
      m.position.set(side * (30.5 + k * 3.6), 25 - k * 1.7, -9 + k * k * 1.35);
      m.rotation.y = -side * (a + 0.12);
      const back_ = new THREE.Mesh(new THREE.BoxGeometry(3.3, 8.7, 0.3), new THREE.ShaderMaterial({ vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: BACK_FRAG }));
      back_.position.z = -0.2; m.add(back_);
      this.group.add(m); this.only.ribcage.push(m);
    }
    this.summit();
    this.use("ribcage");
  }

  /** What is on screen, for anything else that wants to show it. */
  get picture(): THREE.Texture { return this.now.texture; }
  use(id: SetId): void { for (const [k, list] of Object.entries(this.only)) for (const o of list) o.visible = k === id; }

  /** The mountain's screens: a round one at the far end of the tunnel, like an eye, and two tall ones leaning in the rocks. */
  private summit(): void {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(8.0, 64), new THREE.ShaderMaterial({
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform sampler2D uNow; uniform float uBr, uB, uKick; uniform vec3 uC; varying vec2 vUv;
        void main() { vec2 g = vec2(150.0), uv = (floor(vUv * g) + 0.5) / g, q = uv - 0.5; float d = length(q) * 2.0;
          vec3 c = texture2D(uNow, 0.5 + q * vec2(0.4667, 1.0) * 0.96).rgb; c /= 1.0 + 0.45 * max(c.r, max(c.g, c.b));
          float pupil = smoothstep(0.20 + 0.05 * uKick, 0.27 + 0.05 * uKick, d), rim = exp(-pow(abs((d - 0.30 - 0.05 * uKick) / 0.045), 2.0)) + exp(-pow(abs((d - 0.93) / 0.03), 2.0));
          vec2 f = fract(vUv * g) - 0.5; float far = clamp(length(fwidth(vUv * g)) * 1.3, 0.0, 1.0), led = mix(smoothstep(0.62, 0.25, length(f)) * 1.35, 0.82, far);
          gl_FragColor = vec4((c * mix(0.12, 1.0, pupil) + uC * rim * (0.5 + uKick)) * led * uBr, 1.0); }`,
      uniforms: { uNow: { value: this.now.texture }, uBr: this.bright, uB: this.u.uB, uKick: this.u.uKick, uC: this.u.uC },
    }));
    eye.position.set(0, 11.5, -27.2); eye.layers.enable(1); this.group.add(eye); this.only.summit.push(eye);
    const tall = new THREE.PlaneGeometry(12.2, 24.2);
    for (const side of [-1, 1]) {
      const mat = this.towerMat(0, side); mat.uniforms.uWide.value = 0.235; mat.uniforms.uCrop.value = 0.42; (mat.uniforms.uSlice.value as THREE.Vector2).set(side < 0 ? 0.03 : 0.735, 0); mat.uniforms.uLive.value = side < 0 ? 1 : 0;
      const m = new THREE.Mesh(tall, mat); m.position.set(side * 37, 13.6, 2); m.rotation.set(0, -side * 0.38, -side * 0.1); this.group.add(m); this.only.summit.push(m);
    }
  }

  /** The runway and the island are a floor you can walk on that shows the same picture, slid toward you. */
  private floor(): void {
    const mat = new THREE.ShaderMaterial({
      vertexShader: "varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `uniform sampler2D uNow; uniform float uBr, uB, uKick; varying vec3 vW;
        void main() { vec2 g = vW.xz * 7.0; vec2 q = (floor(g) + 0.5) / 7.0; float d = length(q - vec2(0.0, 46.0)); bool isle = q.y > 40.6;
          vec2 uv = isle ? vec2(0.5) + (q - vec2(0.0, 46.0)) / 13.0 * vec2(0.46, 0.95) : vec2(0.5 + q.x / 24.0, fract(q.y / 26.0 - uB * 0.02));
          vec3 c = texture2D(uNow, uv).rgb; c = c / (1.0 + 0.8 * max(c.r, max(c.g, c.b)));
          float ring = exp(-pow(abs((d - fract(uB) * 7.0) / 0.5), 2.0)) * uKick * (isle ? 1.0 : 0.0);
          vec2 f = fract(g) - 0.5; float far = clamp(length(fwidth(g)) * 1.3, 0.0, 1.0); float led = mix(smoothstep(0.6, 0.2, length(f)) * 1.4, 0.8, far);
          gl_FragColor = vec4((c * 0.42 + ring * c * 1.2) * led * uBr, 1.0); }`,
      uniforms: { uNow: { value: this.now.texture }, uBr: this.sideBright, uB: this.u.uB, uKick: this.u.uKick },
    });
    const run = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 34.2), mat), isle = new THREE.Mesh(new THREE.CircleGeometry(6.3, 48), mat);
    run.position.set(0, 1.462, 24.2); isle.position.set(0, 1.465, 46);
    for (const m of [run, isle]) { m.rotation.x = -Math.PI / 2; m.layers.enable(1); this.group.add(m); }
  }

  private wall(w: number, h: number, nx: number, ny: number, leds: THREE.Vector2, bright: THREE.IUniform, still: boolean): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry(), src = new THREE.PlaneGeometry(1, 1);
    g.index = src.index; g.setAttribute("position", src.getAttribute("position")); g.setAttribute("uv", src.getAttribute("uv"));
    const cells: number[] = []; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) cells.push(x, y);
    g.setAttribute("aCell", new THREE.InstancedBufferAttribute(new Float32Array(cells), 2)); g.instanceCount = nx * ny;
    const zero = { value: 0 };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: PANEL_VERT, fragmentShader: PANEL_FRAG, side: THREE.DoubleSide,
      uniforms: { uCells: { value: new THREE.Vector2(nx, ny) }, uSize: { value: new THREE.Vector2(w, h) }, uLeds: { value: leds }, uNow: { value: this.now.texture }, uWas: { value: this.was.texture }, uMix: this.mixU, uBright: bright,
        uDoors: still ? zero : this.doors, uFall: still ? zero : this.fall, uPortal: still ? zero : this.portal, uWave: still ? zero : this.wave, uGlitch: this.glitch, uKick: this.u.uKick, uB: this.u.uB },
    }));
    m.frustumCulled = false;
    return m;
  }

  private towerMat(k: number, side: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `${NOISE} uniform float uT, uBr; uniform vec3 uA, uC; ${GRADE} uniform sampler2D uNow; uniform vec2 uSlice; uniform float uLive, uWide, uCrop; varying vec2 vUv;
        void main() { vec2 g = vec2(60.0, 168.0); vec2 uv = (floor(vUv * g) + 0.5) / g; vec3 live = graded(vec2(0.5 + (uv.x - 0.5) * uCrop + uSlice.y, 0.04 + uv.y * 0.92)); vec3 pic = texture2D(uNow, vec2(uSlice.x + uv.x * uWide, uv.y)).rgb;
          vec2 f = fract(vUv * g) - 0.5; float far = clamp(length(fwidth(vUv * g)) * 1.3, 0.0, 1.0); gl_FragColor = vec4(mix(pic, live, uLive) * mix(smoothstep(0.62, 0.25, length(f)) * 1.35, 0.82, far) * uBr, 1.0); }`,
      uniforms: { uT: this.u.uT, uBr: this.sideBright, uA: this.u.uA, uC: this.u.uC, uFeed: this.u.uFeed, uLook: this.u.uLook, uNow: { value: this.now.texture }, uSlice: { value: new THREE.Vector2(side < 0 ? 0.42 - k * 0.075 : 0.5 + k * 0.075, 0) }, uLive: { value: k % 2 ? 0 : 1 }, uWide: { value: 0.09 }, uCrop: { value: 0.22 } },
    });
  }

  private mat(id: ScreenId): THREE.ShaderMaterial {
    let m = this.mats.get(id);
    if (!m) {
      const grade = id === "live" ? GRADE.replace(/uA/g, "uA") : "";
      m = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, depthTest: false, depthWrite: false, uniforms: this.u,
        fragmentShader: `${NOISE}${id === "hole" ? SPACE : ""}${HEAD}${grade}${PROGRAM[id]} void main() { vec2 p = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0); gl_FragColor = vec4(clamp(show(p, vUv), 0.0, 3.0), 1.0); }` });
      this.mats.set(id, m);
    }
    return m;
  }

  /** Get a song's pictures ready before they're needed, so the first cut doesn't stutter. */
  prepare(ids: readonly ScreenId[]): void {
    for (const id of new Set<ScreenId>([...ids, "live", "petals"])) { this.quad.material = this.mat(id); void this.renderer.compileAsync(this.flat, this.lens).catch(() => undefined); }
  }

  set(id: ScreenId): void {
    if (id === this.program || !SCREENS.includes(id)) return;
    // keep the last frame of the old picture to wipe away from
    const r = this.renderer, to = r.getRenderTarget();
    this.quad.material = this.copy; r.setRenderTarget(this.was); r.render(this.flat, this.lens); r.setRenderTarget(to);
    this.program = id; this.mixU.value = 0;
  }
  get showing(): ScreenId { return this.program; }
  look(l: LiveLook): void { this.u.uLook.value = LIVE_LOOKS.indexOf(l); }
  art(t: THREE.Texture | null): void { this.u.uArt.value = t; this.u.uHasArt.value = t ? 1 : 0; }
  seed(v: number): void { this.u.uSeed.value = v; }

  /** Draw this frame's picture. Call before the main render. */
  update(s: { t: number; dt: number; beat: number; kick: number; bass: number; energy: number; vocal: number; bright: number; calm: boolean }, scene: THREE.Scene, feedOn: boolean): void {
    const u = this.u, r = this.renderer;
    u.uT.value = s.t; u.uB.value = s.beat; u.uKick.value = s.calm ? s.kick * 0.3 : s.kick; u.uBass.value = s.bass; u.uEnergy.value = s.energy; u.uVocal.value = s.vocal;
    this.mixU.value = Math.min(1, this.mixU.value + s.dt / 0.55);
    this.bright.value = s.bright * 0.8; this.sideBright.value = s.bright * 0.7;
    this.wave.value = s.calm ? 0 : 0.1 + s.energy * 0.35;
    const to = r.getRenderTarget(), tone = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping;
    if (feedOn && this.frame++ % 2 === 0) { r.setRenderTarget(this.feed); r.clear(); r.render(scene, this.feedCam); }
    this.quad.material = this.mat(this.program);
    r.setRenderTarget(this.now); r.render(this.flat, this.lens);
    r.setRenderTarget(to); r.toneMapping = tone;
  }

  dispose(): void { this.now.dispose(); this.was.dispose(); this.feed.dispose(); this.mats.forEach((m) => m.dispose()); this.copy.dispose(); }
}
