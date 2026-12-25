/**
 * The Band: a festival wristband 44 m across, woven out of light, hanging over the crowd. It tilts with
 * the song, carries the words round its inside as they're sung, falls on the big drops, and its middle
 * opens into a black hole that leads to the other worlds.
 */
import * as THREE from "three";
import { PIT } from "./body";
import type { Palette } from "./fixtures";
import type { Word } from "./setlist";

const R = 22, H = 4.6;
/** Where it hangs. The runway and the pit are both under it. */
const HOME = new THREE.Vector3(2, 23, 26);
/** Where it stops: round the pit, just over everybody's hands. */
const DOWN = new THREE.Vector3(PIT.x - 4, H / 2 + 2.5, 29.5);

const VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vW; varying vec3 vN;
  void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`;

const FRAG = /* glsl */ `
  uniform float uTime, uEnergy, uKick, uLevel, uText, uTight, uSpin;
  uniform vec3 uA, uB, uC; uniform sampler2D uWords;
  varying vec2 vUv; varying vec3 vW; varying vec3 vN;
  void main() {
    bool inside = !gl_FrontFacing;
    // a plain weave: threads round the band go over, then under, the threads across it
    vec2 n = vec2(560.0, 26.0);
    vec2 g = vec2(vUv.x + uSpin, vUv.y) * n;
    vec2 cell = floor(g), f = fract(g) - 0.5;
    float over = mod(cell.x + cell.y, 2.0);
    float along = smoothstep(0.5, 0.18, abs(f.y)), across = smoothstep(0.5, 0.18, abs(f.x));
    float thread = mix(across * 0.55, along, over);
    // the pattern: chevrons between two solid edges
    float y = vUv.y;
    float edge = step(0.88, y) + step(y, 0.12);
    float chev = fract((vUv.x + uSpin) * 44.0 + abs(y - 0.5) * 1.6);
    vec3 col = mix(uA, uB, step(0.5, chev));
    col = mix(col, uC, step(0.8, chev));
    col = mix(col, uC, edge);
    float runner = pow(abs(0.5 + 0.5 * cos((vUv.x * 6.28318 - uTime * 0.7) * 3.0)), 6.0);  // light running round
    float bright = (0.26 + uEnergy * 0.4 + uKick * 0.45) * (0.65 + runner * (0.5 + uEnergy));
    vec3 c = col * thread * bright;
    if (inside && uText > 0.01) {
      vec4 tx = texture2D(uWords, vec2(1.0 - fract(vUv.x * 3.0 + 0.5), (y - 0.14) / 0.72));
      float in_ = step(0.14, y) * step(y, 0.86);
      c *= 1.0 - uText * in_ * 0.86;
      float led = 0.45 + 0.55 * thread;
      c += tx.rgb * tx.a * led * in_ * uText * 1.9;
    }
    // where it meets smoke it glows at the rim
    c += col * pow(abs(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW)))), 3.0) * 0.3 * uEnergy;
    gl_FragColor = vec4(c * uLevel, 1.0);
  }`;

const HOLE_FRAG = /* glsl */ `
  uniform float uTime, uOpen; uniform vec3 uA, uB, uC; varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x);
    if (r > 1.0) discard;
    float core = mix(0.02, 0.62, uOpen);
    float swirl = 0.5 + 0.5 * sin(a * 3.0 + 9.0 / (r + 0.12) - uTime * 3.4);
    float fine = 0.5 + 0.5 * sin(a * 21.0 + 26.0 * r - uTime * 7.0);
    float disc = smoothstep(core, core + 0.1, r) * smoothstep(1.0, 0.72, r);
    float photon = exp(-pow(abs((r - core - 0.015) * 46.0), 2.0));
    float dop = 0.55 + 0.45 * cos(a - 0.7);
    vec3 c = mix(uB, uA, swirl) * disc * (0.35 + 0.65 * swirl) * (0.75 + 0.25 * fine) * dop * 1.5 + mix(uC, vec3(1.0), 0.6) * photon * 2.0;
    float solid = smoothstep(core + 0.02, core, r);
    gl_FragColor = vec4(c * uOpen, max(solid, min(1.0, disc * 0.8)) * smoothstep(0.0, 0.25, uOpen));
  }`;

export class TheBand {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private hole: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private holeMat: THREE.ShaderMaterial;
  private canvas = document.createElement("canvas");
  private tex: THREE.CanvasTexture;
  private shown = "";
  private textFade = 0;
  private spin = 0;
  private tilt = new THREE.Vector2(-0.2, 0.05);
  /** 0 hanging, 1 down over your heads. */
  fall = 0;
  private fallV = 0;
  private falling = 0; // seconds it should stay down
  /** 0..1 winched up out of the way, when the sky or the giant is the thing to look at. */
  private up = 0;
  private open = 0;
  private opening = 0;
  /** 1 the instant it stops, for dust and the camera. */
  impact = 0;

  constructor(pal: Palette) {
    this.canvas.width = 2048; this.canvas.height = 192;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const colours = { uA: { value: pal.a }, uB: { value: pal.b }, uC: { value: pal.c } };
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { ...colours, uTime: { value: 0 }, uEnergy: { value: 0 }, uKick: { value: 0 }, uLevel: { value: 1 }, uText: { value: 0 }, uTight: { value: 0 }, uSpin: { value: 0 }, uWords: { value: this.tex } },
    });
    this.ring = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 160, 1, true), this.mat);
    this.holeMat = new THREE.ShaderMaterial({
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: HOLE_FRAG, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { ...colours, uTime: { value: 0 }, uOpen: { value: 0 } },
    });
    this.hole = new THREE.Mesh(new THREE.CircleGeometry(R * 0.985, 96), this.holeMat);
    this.hole.rotation.x = Math.PI / 2;
    this.hole.visible = false;
    this.group.add(this.ring, this.hole);
    this.group.position.copy(HOME);
    this.ring.frustumCulled = false;
  }

  /** Let go: it drops around the pit and stays down for a few bars. */
  slam(seconds: number): void { this.falling = seconds; }
  /** Its middle turns into a black hole for a moment. */
  swallow(seconds: number): void { this.opening = seconds; }

  /** The line being sung, words lit up to now. */
  private draw(words: Word[], t: number): void {
    const lit = words.filter((w) => t >= w.t0).length;
    const key = words.map((w) => w.word).join(" ") + lit;
    if (key === this.shown) return;
    this.shown = key;
    const c = this.canvas.getContext("2d")!, W = this.canvas.width, H2 = this.canvas.height;
    c.clearRect(0, 0, W, H2);
    let size = 158;
    const font = () => { c.font = `900 ${size}px "Anybody", system-ui, sans-serif`; };
    const text = words.map((w) => w.word).join(" ");
    font();
    while (c.measureText(text).width > W * 0.96 && size > 44) { size -= 6; font(); }
    c.textBaseline = "middle";
    let x = (W - c.measureText(text).width) / 2;
    words.forEach((w, i) => {
      c.fillStyle = i < lit - 1 ? "#ffffff" : i === lit - 1 ? "#ffd27a" : "rgba(255,255,255,.26)";
      c.fillText(w.word, x, H2 / 2 + 6);
      x += c.measureText(`${w.word} `).width;
    });
    this.tex.needsUpdate = true;
  }

  update(o: { t: number; dt: number; songT: number; energy: number; kick: number; sway: number; tension: number; level: number; words: Word[] | null; still: boolean; away?: boolean }): void {
    const { dt, t } = o;
    this.spin += dt * (0.004 + o.energy * 0.012 + o.tension * 0.03);
    if (o.words?.length) this.draw(o.words, o.songT);
    this.textFade += ((o.words?.length ? 1 : 0) - this.textFade) * (1 - Math.exp(-dt / 0.2));

    // Hanging on a spring; when it's dropped, gravity takes it, and it's winched back up after.
    this.falling = Math.max(0, this.falling - dt);
    this.impact *= Math.pow(0.5, dt / 0.09);
    if (this.falling > 0) {
      this.fallV += 5.5 * dt;
      const next = this.fall + this.fallV * dt;
      if (next >= 1) { if (this.fallV > 0.6) this.impact = 1; this.fallV *= -0.22; this.fall = 1; } else this.fall = next;
    } else {
      this.fallV = 0;
      this.fall += (0 - this.fall) * (1 - Math.exp(-dt / 1.6));
    }
    const drop = Math.min(1, this.fall);
    const lean = o.still ? 0 : 1;
    // the far side hangs lower, so the words face the crowd
    const tx = -0.2 + Math.sin(t * 0.31) * 0.05 * lean, tz = Math.sin(t * 0.23 + 1) * 0.12 * lean + o.sway * 0.05 * lean;
    this.tilt.x += (tx * (1 - drop) - this.tilt.x) * (1 - Math.exp(-dt / 0.5));
    this.tilt.y += (tz * (1 - drop) - this.tilt.y) * (1 - Math.exp(-dt / 0.5));
    this.group.rotation.set(this.tilt.x, 0, this.tilt.y);
    // through the build it sinks toward you
    this.up += ((o.away ? 1 : 0) - this.up) * (1 - Math.exp(-dt / 0.9));
    const y = HOME.y + this.up * 46 - o.tension * 3.5 - o.kick * 0.35 * lean;
    this.group.position.set(HOME.x + (DOWN.x - HOME.x) * drop, y + (DOWN.y - y) * drop, HOME.z + (DOWN.z - HOME.z) * drop);

    this.opening = Math.max(0, this.opening - dt);
    this.open += ((this.opening > 0 ? 1 : 0) - this.open) * (1 - Math.exp(-dt / (this.opening > 0 ? 0.28 : 0.7)));
    this.hole.visible = this.open > 0.01;
    this.holeMat.uniforms.uOpen.value = this.open;
    this.holeMat.uniforms.uTime.value = t;

    const u = this.mat.uniforms;
    u.uTime.value = t; u.uEnergy.value = o.energy; u.uKick.value = o.kick; u.uSpin.value = this.spin;
    u.uLevel.value = Math.max(0.05, o.level); u.uText.value = this.textFade;
  }

  /** Redraw words when the display typeface has arrived. */
  refresh(): void { this.shown = ""; }
  dispose(): void { this.tex.dispose(); }
}
