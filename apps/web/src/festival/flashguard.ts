/**
 * Keeps the finished picture inside the photosensitivity limit (WCAG 2.3.1: three flashes a second), wherever the
 * flicker comes from: strobes, lamps, screens or camera cuts. It watches 64 x 36 patches of the picture and counts how
 * often each one swings between bright and dark. One hit, or two, passes untouched. A patch that keeps going has its
 * bright phase held down until it settles.
 */
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
/** r: the last extreme, signed by which way it was going. g: brightness now. b: recent swings. a: the level to hold to. */
const WATCH = /* glsl */ `
  uniform sampler2D tNow, tWas; uniform float uDt; varying vec2 vUv;
  void main() {
    float L = 0.0;
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) L += dot(pow(max(texture2D(tNow, vUv + (vec2(float(x), float(y)) - 1.5) / 4.0 / vec2(64.0, 36.0)).rgb, 0.0), vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)) / 16.0;
    vec4 was = texture2D(tWas, vUv); float way = was.r < 0.0 ? -1.0 : 1.0, ext = abs(was.r), swings = was.b * exp(-uDt / 0.45), D = L - ext;
    if (abs(D) >= 0.07 && min(L, ext) < 0.8) { if (sign(D) != way) { swings += 1.0; way = sign(D); } ext = L; }
    else if (D * way > 0.0) ext = L;
    float hold = was.a + (L - was.a) * (1.0 - exp(-uDt / (L < was.a ? 0.12 : 0.9)));
    gl_FragColor = vec4(way * max(ext, 0.0005), L, min(swings, 12.0), hold);
  }`;
const HOLD = /* glsl */ `
  uniform sampler2D tNow, tWas; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tNow, vUv); float gain = 0.0, all = 0.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {       // a wide soft edge: patches with hard ones look like stains
      vec2 d = vec2(float(x), float(y)) * 1.25; vec4 s = texture2D(tWas, vUv + d / vec2(64.0, 36.0)); float w = exp(-dot(d, d) * 0.16);
      gain += w * mix(1.0, min(1.0, (s.a + 0.02) / (s.g + 0.02)), smoothstep(2.1, 2.8, s.b) * 0.92); all += w;
    }
    gain /= all;
    gl_FragColor = vec4(c.rgb * pow(max(gain, 0.0), 1.0 / 2.2), c.a);
  }`;

export class FlashGuard extends Pass {
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget;
  private watch: THREE.ShaderMaterial; private hold: THREE.ShaderMaterial; private quad: FullScreenQuad; private dt = 0;
  constructor() {
    super();
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(64, 36, o); this.b = new THREE.WebGLRenderTarget(64, 36, o);
    const make = (fragmentShader: string) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: { tNow: { value: null }, tWas: { value: null }, uDt: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false });
    this.watch = make(WATCH); this.hold = make(HOLD); this.quad = new FullScreenQuad(this.watch);
  }
  tick(dt: number): void { this.dt = dt; }
  setSize(): void { /* the patches are the same at any size */ }
  render(r: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const w = this.watch.uniforms, h = this.hold.uniforms;
    w.tNow.value = h.tNow.value = read.texture; w.tWas.value = this.a.texture; w.uDt.value = this.dt;
    this.quad.material = this.watch; r.setRenderTarget(this.b); this.quad.render(r);
    [this.a, this.b] = [this.b, this.a];
    h.tWas.value = this.a.texture;
    this.quad.material = this.hold; r.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(r);
  }
  dispose(): void { this.a.dispose(); this.b.dispose(); this.watch.dispose(); this.hold.dispose(); this.quad.dispose(); }
}
