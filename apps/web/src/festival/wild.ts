/** The things nobody planned: flares, flags, inflatables, water, smoke rings. Cheap props that come out of a drawer and go back in. */
import * as THREE from "three";
import type { Palette } from "./fixtures";
import type { Particles } from "./particles";

const FLAG_VERT = /* glsl */ `
  uniform float uT, uUp; varying vec2 vUv; varying float vLit;
  void main() { vUv = uv; vec3 p = position; float w = uv.x; float a = sin(w * 7.0 - uT * 6.0 + uv.y * 1.5) * 0.45 * w + sin(w * 13.0 - uT * 9.0) * 0.12 * w; p.z += a; p.y += sin(uT * 1.6) * 0.4 * w - w * w * 0.5; p.y += (uUp - 1.0) * 9.0; vLit = 0.6 + cos(w * 7.0 - uT * 6.0) * 0.4; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const FLAG_FRAG = /* glsl */ `
  uniform vec3 uA, uB, uC; uniform float uLevel; varying vec2 vUv; varying float vLit;
  void main() { vec2 q = (vUv - 0.5) * vec2(1.55, 1.0); float r = length(q); vec3 c = mix(uA * 0.3, uB * 0.55, step(0.5, fract((atan(q.y, q.x) / 6.28318) * 12.0))); c = mix(c, vec3(0.03), smoothstep(0.24, 0.23, r)); c = mix(c, uC, smoothstep(0.2, 0.19, r) * smoothstep(0.13, 0.14, r)); gl_FragColor = vec4(c * vLit * uLevel, 1.0); }`;

interface Ball { mesh: THREE.Mesh; x: number; z: number; y: number; vx: number; vy: number; vz: number }

export class Wild {
  readonly group = new THREE.Group();
  private flag: THREE.Mesh; private flagU: Record<string, THREE.IUniform>; private pole: THREE.Mesh; private flagFor = 0; private up = 0;
  private balls: Ball[] = []; private ballsFor = 0;
  private flares: { x: number; z: number; left: number }[] = []; private light: THREE.Sprite; private flareLight = 0;
  private rings: { mesh: THREE.Mesh; age: number }[] = [];
  /** Seconds of searchlight left. */
  search = 0;

  constructor(pal: Palette, private particles: Particles, soft: THREE.Texture) {
    this.flagU = { uT: { value: 0 }, uUp: { value: 0 }, uLevel: { value: 1 }, uA: { value: pal.a }, uB: { value: pal.b }, uC: { value: pal.c } };
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.6, 28, 8).translate(2.8, 0, 0), new THREE.ShaderMaterial({ vertexShader: FLAG_VERT, fragmentShader: FLAG_FRAG, uniforms: this.flagU, side: THREE.DoubleSide }));
    this.pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 7, 6), new THREE.MeshBasicMaterial({ color: 0x111118 }));
    this.flag.visible = this.pole.visible = false; this.group.add(this.flag, this.pole);
    const ball = new THREE.SphereGeometry(1, 20, 14);
    for (let i = 0; i < 7; i++) {
      const col = [pal.a, pal.b, pal.c][i % 3];
      const mesh = new THREE.Mesh(ball, new THREE.ShaderMaterial({ uniforms: { uC: { value: col }, uL: this.flagU.uLevel }, vertexShader: "varying vec3 vN; varying vec3 vP; void main() { vN = normalize(mat3(modelMatrix) * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "uniform vec3 uC; uniform float uL; varying vec3 vN; varying vec3 vP; void main() { float s = step(0.5, fract(atan(vP.x, vP.z) * 0.9549)); vec3 c = mix(uC, vec3(0.8), s) * (0.12 + 0.6 * max(0.0, dot(vN, normalize(vec3(0.1, 0.6, -0.8)))) + 0.25 * max(0.0, vN.y)); gl_FragColor = vec4(c * uL, 1.0); }" }));
      mesh.scale.setScalar(0.6 + (i % 3) * 0.45); mesh.visible = false; this.group.add(mesh); this.balls.push({ mesh, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
    }
    this.light = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xff2a18, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.light.scale.setScalar(13); this.group.add(this.light);
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.16, 8, 48), new THREE.MeshBasicMaterial({ color: 0xb8bcd0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; this.group.add(m); this.rings.push({ mesh: m, age: 9 }); }
  }

  /** Where the red light is and how strong, so the crowd round it glows too. */
  get heat(): number { return this.flareLight; }

  go(kind: string, seed: number): void {
    const r = (k: number) => { const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }, side = r(1) > 0.5 ? 1 : -1;
    switch (kind) {
      case "flare": this.flares.push({ x: side * (7 + r(2) * 14), z: 20 + r(3) * 22, left: 11 }); break;
      case "flag": this.flagFor = 13; this.flag.position.set(side * (8 + r(2) * 8), 5.4, 27 + r(3) * 12); this.pole.position.set(this.flag.position.x, 3.6, this.flag.position.z); break;
      case "balls": this.ballsFor = 18; this.balls.forEach((b, i) => { b.x = side * (6 + i * 2.2); b.z = 58 - i * 2; b.y = 4 + i; b.vx = (r(i + 4) - 0.5) * 4; b.vy = 5; b.vz = -2.2 - r(i + 20) * 1.6; b.mesh.visible = true; }); break;
      case "water": for (let i = 0; i < 260; i++) { const a = r(2) * 2 - 1 + (Math.random() - 0.5) * 0.7, v = 7 + Math.random() * 5; this.particles.spawn({ x: side * 9 + Math.random(), y: 2.2, z: 17 + Math.random(), vx: a * 4 + (Math.random() - 0.5) * 3, vy: v, vz: (Math.random() - 0.3) * 6, r: 0.65, g: 0.78, b: 1, life: 1.5 + Math.random() * 0.8, size: 0.09 + Math.random() * 0.1, gravity: 9.8, drag: 0.3 }); } break;
      case "ring": { const o = this.rings.reduce((a, b) => (b.age > a.age ? b : a)); o.age = 0; o.mesh.position.set(0, 7, 5); break; }
      case "search": this.search = 7; break;
    }
  }

  update(t: number, dt: number, o: { level: number; kick: number }): void {
    this.flagU.uT.value = t; this.flagU.uLevel.value = Math.max(0.12, o.level);
    this.search = Math.max(0, this.search - dt);
    this.flagFor = Math.max(0, this.flagFor - dt); this.up += ((this.flagFor > 1 ? 1 : 0) - this.up) * (1 - Math.exp(-dt / 0.35)); this.flagU.uUp.value = this.up;
    this.flag.visible = this.pole.visible = this.up > 0.03; this.pole.position.y = 3.6 + (this.up - 1) * 7; this.pole.rotation.z = Math.sin(t * 1.6) * 0.06;
    if (this.ballsFor > 0) {
      this.ballsFor -= dt;
      for (const b of this.balls) {
        b.vy -= 4.2 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const floor = 2.3 + b.mesh.scale.x;
        if (b.y < floor) { b.y = floor; b.vy = 3.6 + Math.random() * 3 + o.kick * 2; b.vx += (Math.random() - 0.5) * 3; b.vz += (Math.random() - 0.62) * 2; }
        b.vx *= 1 - dt * 0.3; b.vz = Math.max(-4, Math.min(1.5, b.vz)); b.mesh.position.set(b.x, b.y, b.z); b.mesh.rotation.x += dt * 1.3; b.mesh.rotation.z += b.vx * dt * 0.4;
        b.mesh.visible = this.ballsFor > 0 && b.z > 13;
      }
    }
    let heat = 0;
    for (const f of this.flares) {
      f.left -= dt; const on = Math.min(1, f.left / 2) * Math.min(1, (11 - f.left) * 2); heat = Math.max(heat, on);
      this.light.position.set(f.x, 3.1, f.z);
      if (Math.random() < dt * 60) this.particles.spawn({ x: f.x, y: 2.5, z: f.z, vx: 0.8 + (Math.random() - 0.5) * 0.8, vy: 2 + Math.random(), vz: (Math.random() - 0.5) * 0.9, r: 0.5 * on, g: 0.05 * on, b: 0.03 * on, life: 3, size: 1.1, gravity: -0.3, drag: 0.5, grow: 1.6 });
      if (Math.random() < dt * 40) this.particles.spawn({ x: f.x, y: 2.5, z: f.z, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 3, r: 1, g: 0.35, b: 0.2, life: 0.4, size: 0.12, gravity: 6 });
    }
    this.flares = this.flares.filter((f) => f.left > 0); this.flareLight = heat * (0.85 + 0.15 * Math.sin(t * 7)); (this.light.material as THREE.SpriteMaterial).opacity = this.flareLight * 0.75;
    for (const g of this.rings) { g.age += dt; g.mesh.visible = g.age < 6; if (!g.mesh.visible) continue; g.mesh.position.z += dt * 7; g.mesh.position.y += dt * 1.1; g.mesh.scale.setScalar(1.4 + g.age * 1.3); g.mesh.rotation.z += dt; (g.mesh.material as THREE.MeshBasicMaterial).opacity = 0.22 * Math.min(1, g.age * 3) * (1 - g.age / 6); }
  }
}
