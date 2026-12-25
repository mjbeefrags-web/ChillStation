/** The sky over the festival, and the still water that can lie under it. One dome, one shader; what isn't showing costs nothing. */
import * as THREE from "three";
import type { SkyId } from "../show/plan";
import type { Palette } from "./fixtures";
import { COSMOS, NOISE, SPACE } from "./glsl";

type Part = "uStars" | "uNebula" | "uGalaxy" | "uHole" | "uAurora" | "uStorm" | "uEmber" | "uDawn";
const PARTS: Part[] = ["uStars", "uNebula", "uGalaxy", "uHole", "uAurora", "uStorm", "uEmber", "uDawn"];
/** What each sky is made of. */
const MIX: Record<SkyId, Partial<Record<Part, number>>> = {
  night: { uStars: 0.5 },
  stars: { uStars: 1.5, uGalaxy: 0.22 },
  nebula: { uStars: 1.1, uNebula: 1 },
  galaxy: { uStars: 1.2, uGalaxy: 1.15, uNebula: 0.22 },
  hole: { uStars: 1.3, uHole: 1, uNebula: 0.25 },
  aurora: { uStars: 0.9, uAurora: 1 },
  storm: { uStorm: 1 },
  ember: { uStars: 0.3, uEmber: 1 },
  dawn: { uDawn: 0.8, uStars: 0.3 },
  empty: {},
};

/** Seconds a supernova takes, from the star going up to the shell thinning out. */
const NOVA = 11;

export class Cosmos {
  readonly dome: THREE.Mesh;
  readonly water: THREE.Mesh;
  private u: Record<string, THREE.IUniform>;
  private wet: THREE.IUniform = { value: 0 };
  private nova = 1;
  private meteor = 1;
  private bolt = 0;
  sky: SkyId = "night";
  /** 0..1 how much of the field is still water. */
  flood = 0;

  constructor(pal: Palette) {
    this.u = {
      uT: { value: 0 }, uBeatT: { value: 0 }, uKick: { value: 0 }, uBass: { value: 0 }, uNova: { value: 1 }, uBolt: { value: 0 }, uMeteor: { value: 1 },
      uMeteorDir: { value: new THREE.Vector3(-0.2, 0.7, -0.68) }, uTintA: { value: pal.a }, uTintB: { value: pal.b }, uLevel: { value: 1 },
    };
    for (const p of PARTS) this.u[p] = { value: 0 };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(390, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: "varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `${NOISE}${SPACE}${COSMOS} uniform float uLevel; varying vec3 vD;
        void main() { vec3 d = normalize(vD); vec3 c = cosmos(d) * smoothstep(-0.02, 0.05, d.y) * uLevel; gl_FragColor = vec4(min(c, vec3(4.0)), 1.0); }`,
    }));
    this.dome.renderOrder = -5;
    this.dome.frustumCulled = false;
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...this.u, uWet: this.wet },
      vertexShader: "varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `${NOISE}${SPACE}${COSMOS} uniform float uLevel, uWet; varying vec3 vP;
        void main() {
          vec3 v = normalize(vP - cameraPosition);
          float far = 1.0 / (1.0 + length(vP - cameraPosition) * 0.03);
          float a = n2(vP.xz * 0.5 + uT * 0.25) + 0.5 * n2(vP.xz * 1.7 - uT * 0.35), b = n2(vP.zx * 0.5 - uT * 0.2) + 0.5 * n2(vP.zx * 1.9 + uT * 0.3);
          float ring = sin(length(vP.xz - vec2(0.0, 46.0)) * 0.9 - uBeatT * 3.1416) * uKick;     // the kick rings the water
          vec3 n = normalize(vec3((a - 0.75) * 0.16 * far + ring * 0.02, 1.0, (b - 0.75) * 0.16 * far + ring * 0.02));
          vec3 r = reflect(v, n); r.y = abs(r.y);
          float fres = 0.35 + 0.65 * pow(abs(1.0 - max(0.0, -v.y)), 3.0);
          // looking straight down you see through it: the galaxy is underneath as well
          vec3 under = spiral((vP.xz - vec2(0.0, 30.0)) / 46.0, uT + uBeatT * 0.35, 1.0, vec3(1.0, 0.8, 0.9), uTintA) * uGalaxy;
          vec3 c = cosmos(normalize(r)) * fres * 0.9 * uLevel + under * (1.0 - fres) * 1.1 + vec3(0.004, 0.006, 0.014);
          gl_FragColor = vec4(min(c, vec3(3.0)), uWet * (1.0 - smoothstep(120.0, 200.0, length(vP.xz))) );
        }`,
    }));
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = 0.07;
    this.water.visible = false;
  }

  /** A star goes up over the stage. */
  supernova(): void { this.nova = 0; }
  comet(seed: number): void {
    this.meteor = 0;
    (this.u.uMeteorDir.value as THREE.Vector3).set(Math.sin(seed * 2.4) * 0.6, 0.55 + 0.2 * Math.abs(Math.sin(seed)), -0.7).normalize();
  }
  lightning(): void { this.bolt = 1; }

  update(t: number, dt: number, o: { beat: number; kick: number; bass: number; level: number; stars: number }): void {
    const u = this.u, want = MIX[this.sky];
    for (const p of PARTS) {
      const to = (want[p] ?? 0) * (p === "uStars" ? o.stars : 1), slow = p === "uHole" ? 0.9 : 1.4;
      u[p].value += (to - u[p].value) * (1 - Math.exp(-dt / slow));
      if (u[p].value < 0.004 && to === 0) u[p].value = 0;
    }
    this.nova = Math.min(1, this.nova + dt / NOVA);
    this.meteor = Math.min(1, this.meteor + dt / 1.6);
    this.bolt *= Math.pow(0.5, dt / 0.12);
    u.uT.value = t; u.uBeatT.value = o.beat; u.uKick.value = o.kick; u.uBass.value = o.bass;
    u.uNova.value = this.nova; u.uMeteor.value = this.meteor; u.uBolt.value = this.bolt; u.uLevel.value = o.level;
    this.wet.value += (this.flood - this.wet.value) * (1 - Math.exp(-dt / 0.9));
    this.water.visible = this.wet.value > 0.01;
  }

  /** 0..1 how bright the supernova is right now, for the light it throws on everybody. */
  get glow(): number { return this.nova < 1 ? Math.pow(1 - this.nova, 2) * Math.min(1, this.nova * 25) : 0; }
}
