/**
 * S5: a swarm of light simulated entirely on the GPU (GPGPU on WebGL2: positions and
 * velocities live in float textures and a fragment shader steps them every frame).
 * Tens of thousands of motes drift through a flow field over the crowd; in a build they
 * are sucked into a tightening vortex above the stage, and on the drop they burst out.
 */
import * as THREE from "three";
import { GPUComputationRenderer, type Variable } from "three/examples/jsm/misc/GPUComputationRenderer.js";

const NOISE = /* glsl */ `
  vec3 hash3(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453); }
  // cheap divergence-ish free flow: rotate a smooth vector field
  vec3 flow(vec3 p, float t) {
    return vec3(sin(p.y * 0.11 + t * 0.3) + cos(p.z * 0.07 - t * 0.2),
                sin(p.z * 0.09 + t * 0.25) * 0.5,
                cos(p.x * 0.08 + t * 0.35) + sin(p.y * 0.13));
  }`;

const VEL = /* glsl */ `
  uniform float uTime, uDt, uVortex, uBurst, uEnergy;
  ${NOISE}
  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec3 p = texture2D(texturePosition, uv).xyz;
    vec3 v = texture2D(textureVelocity, uv).xyz;
    vec3 seed = hash3(vec3(uv * 91.0, 3.0));
    // drift: the flow field, livelier with the music
    vec3 acc = flow(p, uTime) * (0.6 + uEnergy * 1.6);
    // build: a vortex above the stage pulls everything in and spins it
    vec3 c = vec3(0.0, 16.0, 2.0);
    vec3 d = c - p;
    float dist = length(d) + 0.5;
    acc += uVortex * (normalize(d) * 9.0 + cross(vec3(0.0, 1.0, 0.0), d) * 0.45);
    // drop: burst outward from the centre
    acc += uBurst * normalize(-d + seed * 3.0) * 160.0 / (1.0 + dist * 0.05);
    // keep the swarm in the venue: soft pull back toward the crowd's airspace
    vec3 home = vec3(clamp(p.x, -60.0, 60.0), clamp(p.y, 3.0, 34.0), clamp(p.z, -10.0, 70.0));
    acc += (home - p) * 0.6;
    v = v * exp(-uDt * 1.1) + acc * uDt;
    gl_FragColor = vec4(v, 1.0);
  }`;

const POS = /* glsl */ `
  uniform float uDt;
  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec3 p = texture2D(texturePosition, uv).xyz + texture2D(textureVelocity, uv).xyz * uDt;
    gl_FragColor = vec4(p, 1.0);
  }`;

export class Swarm {
  readonly points: THREE.Points;
  private gpu: GPUComputationRenderer;
  private pos: Variable;
  private vel: Variable;
  private mat: THREE.ShaderMaterial;
  private burst = 0;
  private ok = true;

  constructor(renderer: THREE.WebGLRenderer, side: number) {
    this.gpu = new GPUComputationRenderer(side, side, renderer);
    const p0 = this.gpu.createTexture(), v0 = this.gpu.createTexture();
    const pa = p0.image.data as Float32Array, va = v0.image.data as Float32Array;
    for (let i = 0; i < pa.length; i += 4) {
      pa[i] = (Math.random() - 0.5) * 110;
      pa[i + 1] = 4 + Math.random() * 28;
      pa[i + 2] = -8 + Math.random() * 75;
      pa[i + 3] = 1;
      va[i] = va[i + 1] = va[i + 2] = 0;
      va[i + 3] = 1;
    }
    this.vel = this.gpu.addVariable("textureVelocity", VEL, v0);
    this.pos = this.gpu.addVariable("texturePosition", POS, p0);
    this.gpu.setVariableDependencies(this.vel, [this.vel, this.pos]);
    this.gpu.setVariableDependencies(this.pos, [this.vel, this.pos]);
    Object.assign(this.vel.material.uniforms, { uTime: { value: 0 }, uDt: { value: 0 }, uVortex: { value: 0 }, uBurst: { value: 0 }, uEnergy: { value: 0 } });
    Object.assign(this.pos.material.uniforms, { uDt: { value: 0 } });
    const err = this.gpu.init();
    if (err) { console.warn("Swarm off:", err); this.ok = false; }

    // one vertex per texel; the vertex shader reads its position from the simulation
    const n = side * side;
    const ref = new Float32Array(n * 2), dummy = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { ref[i * 2] = ((i % side) + 0.5) / side; ref[i * 2 + 1] = (Math.floor(i / side) + 0.5) / side; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(dummy, 3));
    geo.setAttribute("aRef", new THREE.BufferAttribute(ref, 2));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uPos: { value: null }, uVel: { value: null }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uAlpha: { value: 0 }, uScale: { value: 300 } },
      vertexShader: /* glsl */ `
        uniform sampler2D uPos, uVel; uniform float uScale; attribute vec2 aRef; varying float vSpeed; varying float vPick;
        void main() {
          vec3 p = texture2D(uPos, aRef).xyz;
          vSpeed = length(texture2D(uVel, aRef).xyz);
          vPick = fract(aRef.x * 13.7 + aRef.y * 7.3);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((0.12 + vSpeed * 0.004) * uScale / max(1.0, -mv.z), 1.0, 6.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uA, uB; uniform float uAlpha; varying float vSpeed; varying float vPick;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * uAlpha * (0.5 + min(1.0, vSpeed * 0.05));
          vec3 c = mix(uA, uB, vPick) + vec3(min(1.0, vSpeed * 0.01));   // fast motes run hot white
          gl_FragColor = vec4(c * a, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.visible = this.ok;
  }

  /** The drop: blow the swarm outward. */
  explode(): void { this.burst = 1; }

  setViewport(heightPx: number): void { this.mat.uniforms.uScale.value = heightPx * 0.5; }

  update(t: number, dt: number, o: { vortex: number; energy: number; a: THREE.Color; b: THREE.Color; alpha: number }): void {
    if (!this.ok) return;
    this.burst *= Math.pow(0.5, dt / 0.12);
    const step = Math.min(dt, 1 / 30);
    const vu = this.vel.material.uniforms;
    vu.uTime.value = t; vu.uDt.value = step; vu.uVortex.value = o.vortex; vu.uBurst.value = this.burst; vu.uEnergy.value = o.energy;
    this.pos.material.uniforms.uDt.value = step;
    this.gpu.compute();
    const mu = this.mat.uniforms;
    mu.uPos.value = this.gpu.getCurrentRenderTarget(this.pos).texture;
    mu.uVel.value = this.gpu.getCurrentRenderTarget(this.vel).texture;
    (mu.uA.value as THREE.Color).copy(o.a);
    (mu.uB.value as THREE.Color).copy(o.b);
    mu.uAlpha.value = o.alpha;
  }

  dispose(): void {
    this.gpu.dispose();
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}
