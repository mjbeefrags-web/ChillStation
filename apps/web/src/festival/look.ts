/**
 * S2 look upgrade: the things that make it read as a real show on camera.
 *  - WetDeck: the stage floor as a glossy, rippled mirror of the LED wall and beams
 *  - FlameJets: real-looking fire columns (shader flames, not just sparks)
 *  - LensPass: the camera itself (chromatic fringe on hits, vignette, film grain, flash)
 */
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

// ------------------------------------------------------------------ wet stage deck

const WET_SHADER = {
  name: "WetDeck",
  uniforms: {
    color: { value: null as THREE.Color | null },
    tDiffuse: { value: null as THREE.Texture | null },
    textureMatrix: { value: null as THREE.Matrix4 | null },
    uTime: { value: 0 },
    uGloss: { value: 0.55 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv; varying vec2 vXY;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vXY = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 color; uniform float uTime, uGloss;
    varying vec4 vUv; varying vec2 vXY;
    float n2(vec2 p) { return sin(p.x * 1.7 + uTime * 0.6) * sin(p.y * 2.3 - uTime * 0.4) + 0.5 * sin((p.x + p.y) * 4.1 + uTime); }
    void main() {
      vec2 ripple = vec2(n2(vXY * 0.6), n2(vXY.yx * 0.6 + 3.0)) * 0.006;
      vec2 uv = vUv.xy / vUv.w + ripple;
      // a cheap blur: wet floors smear reflections
      vec3 r = texture2D(tDiffuse, uv).rgb * 0.4;
      r += texture2D(tDiffuse, uv + vec2(0.004, 0.0)).rgb * 0.15;
      r += texture2D(tDiffuse, uv - vec2(0.004, 0.0)).rgb * 0.15;
      r += texture2D(tDiffuse, uv + vec2(0.0, 0.008)).rgb * 0.15;
      r += texture2D(tDiffuse, uv - vec2(0.0, 0.008)).rgb * 0.15;
      // puddles: some patches shine more than others
      float puddle = smoothstep(-0.3, 0.9, n2(vXY * 0.18 + 7.0));
      gl_FragColor = vec4(color * 0.02 + r * uGloss * (0.45 + 0.55 * puddle), 1.0);
    }`,
};

export class WetDeck {
  readonly mesh: Reflector;
  private mat: THREE.ShaderMaterial;
  constructor(stage: { width: number; deckY: number }, resolution: number) {
    this.mesh = new Reflector(new THREE.PlaneGeometry(stage.width + 10, 16), {
      textureWidth: resolution, textureHeight: Math.round(resolution / 2), color: 0x0b0a10, shader: WET_SHADER, multisample: 0, clipBias: 0.003,
    });
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(0, stage.deckY + 0.01, -1);
    this.mat = this.mesh.material as THREE.ShaderMaterial;
  }
  update(t: number, gloss: number): void {
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uGloss.value = gloss;
  }
  dispose(): void { this.mesh.dispose(); }
}

// ------------------------------------------------------------------ flame jets

const FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // billboard around the vertical axis: always face the camera, stay upright
    vec3 centre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 toCam = normalize(vec3(cameraPosition.x - centre.x, 0.0, cameraPosition.z - centre.z));
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    float sx = length(modelMatrix[0].xyz), sy = length(modelMatrix[1].xyz);
    vec3 wp = centre + right * position.x * sx + vec3(0.0, position.y * sy, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;
const FLAME_FRAG = /* glsl */ `
  uniform float uTime, uLife, uSeed;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  void main() {
    vec2 uv = vUv;
    float t = uTime * 3.2 + uSeed * 10.0;
    // turbulent, rising flame body
    float n = fbm(vec2(uv.x * 3.0, uv.y * 2.2 - t));
    float width = mix(0.42, 0.06, pow(uv.y, 0.8)) * (0.75 + 0.5 * n);
    float body = smoothstep(width, width * 0.25, abs(uv.x - 0.5 + (n - 0.5) * 0.25 * uv.y));
    float top = smoothstep(1.0, 0.35 + 0.3 * n, uv.y);   // ragged tip
    float a = body * top * uLife;
    // blackbody-ish ramp: white core -> yellow -> orange -> deep red smoke edge
    float heat = clamp(body * (1.1 - uv.y) * 1.1, 0.0, 1.0);
    vec3 col = mix(vec3(0.6, 0.05, 0.0), vec3(1.0, 0.45, 0.05), smoothstep(0.1, 0.5, heat));
    col = mix(col, vec3(1.0, 0.8, 0.4), smoothstep(0.7, 1.0, heat));
    gl_FragColor = vec4(col * a * 1.3, a);
  }`;

interface Jet { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; life: number; height: number }

/** Stage flame units along the lip: fire(i) shoots one; each burst lasts about a second. */
export class FlameJets {
  readonly group = new THREE.Group();
  private jets: Jet[] = [];
  readonly xs: number[];
  /** How hot the stage is right now (0..1), for a warm light spill on the crowd. */
  heat = 0;
  constructor(stage: { width: number; deckY: number; lipZ: number }) {
    this.xs = [-0.42, -0.25, -0.08, 0.08, 0.25, 0.42].map((x) => x * stage.width);
    const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
    geo.translate(0, 0.5, 0);
    this.xs.forEach((x, i) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG,
        uniforms: { uTime: { value: 0 }, uLife: { value: 0 }, uSeed: { value: i * 0.37 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, stage.deckY, stage.lipZ);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.jets.push({ mesh, mat, life: 0, height: 0 });
    });
  }
  fire(power = 1, only?: number[]): void {
    this.jets.forEach((j, i) => {
      if (only && !only.includes(i)) return;
      j.life = 1;
      j.height = (9 + Math.random() * 3) * power;
    });
  }
  update(t: number, dt: number): void {
    let heat = 0;
    for (const j of this.jets) {
      if (j.life <= 0) { j.mesh.visible = false; continue; }
      j.life = Math.max(0, j.life - dt * 0.9);
      const u = 1 - j.life; // 0 → 1 over the burst
      const rise = Math.min(1, u * 7); // shoots up fast, then hangs and fades
      j.mesh.visible = true;
      j.mesh.scale.set(2.2 + u * 1.5, Math.max(0.01, j.height * rise * (1 - u * 0.25)), 1);
      j.mat.uniforms.uTime.value = t;
      j.mat.uniforms.uLife.value = Math.min(1, j.life * 1.6);
      heat = Math.max(heat, j.life);
    }
    this.heat = heat;
  }
}

// ------------------------------------------------------------------ lens

export function lensPass(): ShaderPass {
  return new ShaderPass({
    name: "Lens",
    uniforms: {
      tDiffuse: { value: null }, uTime: { value: 0 }, uAberr: { value: 0 }, uVignette: { value: 0.9 },
      uGrain: { value: 0.035 }, uFlash: { value: 0 }, uWarm: { value: 0 },
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uTime, uAberr, uVignette, uGrain, uFlash, uWarm;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 c = vUv - 0.5;
        float r2 = dot(c, c);
        vec2 off = c * r2 * uAberr;               // fringe grows toward the edges, like real glass
        vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
        col += vec3(1.0, 0.45, 0.15) * uWarm * (0.6 - r2);   // heat spill from the flames
        col *= mix(1.0, smoothstep(0.85, 0.15, r2 * 1.6), uVignette);
        col += uFlash;
        col += (hash(vUv * 900.0 + fract(uTime) * 37.0) - 0.5) * uGrain;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// ------------------------------------------------------------------ lyric hologram

/** The line being sung, floating over the stage as a flickering hologram. */
export class LyricHolo {
  readonly mesh: THREE.Mesh;
  private canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private mat: THREE.ShaderMaterial;
  private text: string | null = null;
  private fade = 0;
  private swap = 0; // glitch when the line changes
  constructor(stage: { deckY: number; trussY: number }) {
    this.canvas.width = 1536;
    this.canvas.height = 192;
    this.ctx = this.canvas.getContext("2d")!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: this.tex }, uTime: { value: 0 }, uFade: { value: 0 }, uGlitch: { value: 0 }, uColor: { value: new THREE.Color(0x9fe8ff) } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uTime, uFade, uGlitch; uniform vec3 uColor; varying vec2 vUv;
        float hash(float x) { return fract(sin(x * 91.7) * 43758.5); }
        void main() {
          vec2 uv = vUv;
          float band = floor(uv.y * 24.0);
          uv.x += (hash(band + floor(uTime * 20.0)) - 0.5) * 0.06 * uGlitch;   // tearing on line change
          vec4 tx = texture2D(uTex, uv);
          float lum = dot(tx.rgb, vec3(0.333));               // white letters vs dark halo
          float ar = texture2D(uTex, uv + vec2(0.003 + uGlitch * 0.01, 0.0)).r;
          float ab = texture2D(uTex, uv - vec2(0.003 + uGlitch * 0.01, 0.0)).b;
          float scan = 0.8 + 0.2 * sin(vUv.y * 180.0 - uTime * 8.0);
          float flicker = 0.92 + 0.08 * hash(floor(uTime * 30.0));
          vec3 col = uColor * lum * 1.5 * scan + vec3(1.0, 0.3, 0.6) * ar * 0.25 + vec3(0.3, 0.5, 1.0) * ab * 0.25;
          gl_FragColor = vec4(col * flicker, tx.a * uFade);
        }`,
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(30, 3.75), this.mat);
    this.mesh.position.set(0, stage.trussY - 9.5, 5);
    this.mesh.visible = false;
  }
  private draw(text: string): void {
    const c = this.ctx, W = this.canvas.width, H = this.canvas.height;
    c.clearRect(0, 0, W, H);
    let size = 112;
    c.font = `800 ${size}px system-ui, sans-serif`;
    while (c.measureText(text).width > W * 0.94 && size > 40) { size -= 6; c.font = `800 ${size}px system-ui, sans-serif`; }
    c.textAlign = "center";
    c.textBaseline = "middle";
    // dark halo first, so the words read over a bright LED wall
    c.shadowColor = "rgba(0,0,0,0.95)";
    c.shadowBlur = 26;
    c.lineWidth = 14;
    c.strokeStyle = "rgba(0,0,0,0.75)";
    c.strokeText(text, W / 2, H / 2);
    c.shadowColor = "rgba(255,255,255,0.8)";
    c.shadowBlur = 14;
    c.fillStyle = "#fff";
    c.fillText(text, W / 2, H / 2);
    this.tex.needsUpdate = true;
  }
  update(t: number, dt: number, text: string | null, color: THREE.Color, show: boolean): void {
    const want = show ? text : null;
    if (want && want !== this.text) {
      this.draw(want);
      this.swap = 1;
      this.text = want;
    }
    this.fade += ((want ? 1 : 0) - this.fade) * (1 - Math.exp(-dt / 0.25));
    if (!want && this.fade < 0.01) this.text = null;
    this.swap *= Math.pow(0.5, dt / 0.08);
    this.mesh.visible = this.fade > 0.01;
    const u = this.mat.uniforms;
    u.uTime.value = t;
    u.uFade.value = this.fade;
    u.uGlitch.value = this.swap;
    (u.uColor.value as THREE.Color).copy(color).lerp(new THREE.Color(1, 1, 1), 0.45);
    this.mesh.position.y += Math.sin(t * 0.8) * 0.002;
  }
  dispose(): void { this.tex.dispose(); }
}
