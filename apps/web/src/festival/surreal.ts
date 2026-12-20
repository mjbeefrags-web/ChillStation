/**
 * S4: the surreal layer. Inspired by in-game concerts, all original:
 *  - Performer: a giant, faceless figure made of light that rises behind the stage and
 *    performs with the song (nods on the kick, arms up in the build, pumps on ad-libs).
 *  - Worlds: on a big drop the whole place transforms through a portal: The Deep
 *    (underwater), Orbit (space, a planet rising), Inferno (burning sky, ember rain),
 *    Cathedral (pillars of light). Back to the festival when the drop ends.
 *  - Bullet-time: the beat before a drop freezes, the camera drifts round, then BOOM.
 */
import * as THREE from "three";
import type { Particles } from "./particles";

// ------------------------------------------------------------------ the performer

const GLOW_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    vY = wp.y;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const GLOW_FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uIntensity, uTime;
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main() {
    float rim = pow(1.0 - abs(dot(vN, vV)), 1.6);       // outline glow: a silhouette of light, no face
    float scan = 0.7 + 0.3 * sin(vY * 2.0 - uTime * 6.0);  // energy running up the body
    float a = (rim * 1.8 + 0.12) * scan * uIntensity;
    gl_FragColor = vec4(uColor * a, a);
  }`;

interface Limb { pivot: THREE.Group }

export class Performer {
  readonly root = new THREE.Group();
  private mat: THREE.ShaderMaterial;
  private hips = new THREE.Group();
  private chest = new THREE.Group();
  private head = new THREE.Group();
  private armL: Limb; private armR: Limb; private foreL: Limb; private foreR: Limb;
  private presence = 0; // 0..1 how far it has risen
  private pump = 0;

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
      uniforms: { uColor: { value: new THREE.Color(0xffffff) }, uIntensity: { value: 0 }, uTime: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    const part = (r: number, len: number, parent: THREE.Object3D, y = 0) => {
      const g = new THREE.CapsuleGeometry(r, len, 6, 16);
      g.translate(0, -len / 2 - r, 0); // hangs down from its pivot
      const m = new THREE.Mesh(g, this.mat);
      m.position.y = y;
      m.frustumCulled = false;
      parent.add(m);
      return m;
    };
    // proportions in metres of a ~40 m giant
    this.root.add(this.hips);
    this.hips.position.y = 17;
    this.hips.add(this.chest);
    const torso = new THREE.CapsuleGeometry(3.2, 7, 6, 16);
    torso.translate(0, 5.5, 0);
    const tm = new THREE.Mesh(torso, this.mat); tm.frustumCulled = false; this.chest.add(tm);
    this.chest.add(this.head);
    this.head.position.y = 13.2;
    const hg = new THREE.SphereGeometry(2.4, 20, 14); hg.scale(1, 1.18, 1);
    const hm = new THREE.Mesh(hg, this.mat); hm.frustumCulled = false; this.head.add(hm);
    const limb = (x: number, y: number, parent: THREE.Object3D): Limb => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      parent.add(pivot);
      return { pivot };
    };
    this.armL = limb(-4.2, 11, this.chest); part(1.1, 6, this.armL.pivot);
    this.armR = limb(4.2, 11, this.chest); part(1.1, 6, this.armR.pivot);
    this.foreL = limb(0, -8.2, this.armL.pivot); part(0.95, 5.5, this.foreL.pivot);
    this.foreR = limb(0, -8.2, this.armR.pivot); part(0.95, 5.5, this.foreR.pivot);
    for (const x of [-1.8, 1.8]) {
      const leg = limb(x, 0, this.hips);
      part(1.4, 14, leg.pivot);
    }
    this.root.position.set(0, -40, -34);
  }

  /** onAccent: ad-lib → a big arm pump. */
  accent(): void { this.pump = 1; }

  update(t: number, dt: number, o: { want: number; beatPhase: number; kick: number; energy: number; vocal: number; hands: number; color: THREE.Color }): void {
    this.presence += (o.want - this.presence) * (1 - Math.exp(-dt / (o.want > this.presence ? 1.4 : 0.8)));
    this.root.visible = this.presence > 0.01;
    if (!this.root.visible) return;
    this.root.position.y = -40 + this.presence * 40;
    const bob = Math.pow(Math.max(0, Math.sin(o.beatPhase * Math.PI)), 2);
    this.hips.position.y = 17 - bob * 1.2 * o.energy;
    this.head.rotation.x = 0.15 + bob * 0.35 * (0.3 + o.kick); // nods on the beat
    this.chest.rotation.z = Math.sin(t * 0.9) * 0.08;
    this.chest.rotation.y = Math.sin(t * 0.37) * 0.25;
    this.pump *= Math.pow(0.5, dt / 0.25);
    const up = Math.min(1, o.hands * 1.1);
    // arms: by the sides → raised to the sky as the crowd's hands go up; ad-libs punch the air
    const raise = up * 2.6 + this.pump * 0.6;
    this.armL.pivot.rotation.z = -0.25 - raise + Math.sin(t * 2 + 1) * 0.08;
    this.armR.pivot.rotation.z = 0.25 + raise * (0.85 + 0.15 * Math.sin(t)) - this.pump * 0.2;
    this.foreL.pivot.rotation.z = -0.3 * (1 - up) - bob * 0.3 * up;
    this.foreR.pivot.rotation.z = 0.3 * (1 - up) + bob * 0.3 * up + this.pump * 0.6;
    const u = this.mat.uniforms;
    (u.uColor.value as THREE.Color).copy(o.color).lerp(new THREE.Color(1, 1, 1), 0.35);
    u.uIntensity.value = this.presence * (0.9 + o.vocal * 0.7 + o.kick * 0.35 + this.pump * 0.6);
    u.uTime.value = t;
  }
}

// ------------------------------------------------------------------ worlds

export type WorldName = "festival" | "deep" | "orbit" | "inferno" | "cathedral";
export const SURREAL_WORLDS: WorldName[] = ["orbit", "deep", "inferno", "cathedral"];

interface WorldLook { fog: THREE.Color; fogDensity: number; skyA: THREE.Color; skyB: THREE.Color; skyGlow: number; ground: number }
const LOOKS: Record<WorldName, WorldLook> = {
  festival: { fog: new THREE.Color(0x05040a), fogDensity: 0.0065, skyA: new THREE.Color(0, 0, 0), skyB: new THREE.Color(0, 0, 0), skyGlow: 0, ground: 1 },
  deep: { fog: new THREE.Color(0x02233a), fogDensity: 0.014, skyA: new THREE.Color(0x0a6c8f), skyB: new THREE.Color(0x05304f), skyGlow: 1.3, ground: 0.6 },
  orbit: { fog: new THREE.Color(0x010104), fogDensity: 0.0025, skyA: new THREE.Color(0x1b0d3a), skyB: new THREE.Color(0x02020a), skyGlow: 0.6, ground: 0.15 },
  inferno: { fog: new THREE.Color(0x2a0602), fogDensity: 0.009, skyA: new THREE.Color(0xff3d0a), skyB: new THREE.Color(0x5a0a00), skyGlow: 1.4, ground: 1 },
  cathedral: { fog: new THREE.Color(0x0d0b14), fogDensity: 0.0055, skyA: new THREE.Color(0xb7a6ff), skyB: new THREE.Color(0x2a1d55), skyGlow: 0.9, ground: 1 },
};

/** Set pieces for each world, plus the portal ring that carries you between them. */
export class Worlds {
  readonly group = new THREE.Group();
  current: WorldName = "festival";
  /** 0..1 how far into the current surreal world we are. */
  mix = 0;
  private target = 0;
  private planet: THREE.Mesh;
  private planetRing: THREE.Mesh;
  private pillars: THREE.InstancedMesh;
  private pillarMat: THREE.MeshBasicMaterial;
  private caustics: THREE.Mesh;
  private causticMat: THREE.ShaderMaterial;
  private portal: THREE.Mesh;
  private portalMat: THREE.ShaderMaterial;
  private portalT = -1;
  private tmpColor = new THREE.Color();
  // Orbit: a black hole (dark core, lensed photon ring, swirling accretion disc) + a supernova on the drop
  private hole = new THREE.Group();
  private accretion: THREE.Mesh;
  private accretionMat: THREE.ShaderMaterial;
  private photon: THREE.Mesh;
  private holeCore: THREE.Mesh;
  private supernova: THREE.Mesh;
  private novaMat: THREE.ShaderMaterial;
  private novaT = -1;

  constructor() {
    // Orbit: a ringed planet rising behind the stage
    const pm = new THREE.ShaderMaterial({
      uniforms: { uA: { value: new THREE.Color(0x7a4dff) }, uB: { value: new THREE.Color(0xff3d9a) }, uMix: { value: 0 }, uTime: { value: 0 } },
      vertexShader: "varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform vec3 uA, uB; uniform float uMix, uTime; varying vec3 vN; varying vec3 vP;
        void main(){ float bands = 0.5 + 0.5 * sin(vP.y * 0.12 + sin(vP.x * 0.03 + uTime * 0.1) * 2.0);
          vec3 c = mix(uA, uB, bands) * (0.25 + 0.75 * max(0.0, dot(vN, normalize(vec3(-0.4, 0.5, 0.8)))));
          float rim = pow(1.0 - abs(vN.z), 3.0);
          gl_FragColor = vec4((c + uB * rim * 0.8) * uMix, 1.0); }`,
      toneMapped: false, transparent: true, depthWrite: false,
    });
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(70, 48, 32), pm);
    this.planet.position.set(-40, -80, -260);
    this.planetRing = new THREE.Mesh(new THREE.RingGeometry(95, 140, 96), new THREE.MeshBasicMaterial({
      color: 0xffd6a0, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.planetRing.rotation.set(-1.25, 0.2, 0.35);
    this.planet.add(this.planetRing);
    // Cathedral: two rows of giant light pillars
    this.pillarMat = new THREE.MeshBasicMaterial({ color: 0xd8ccff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const pg = new THREE.CylinderGeometry(1.2, 2.4, 120, 12, 1, true);
    pg.translate(0, 60, 0);
    this.pillars = new THREE.InstancedMesh(pg, this.pillarMat, 16);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
      m.makeTranslation(side * (38 + row * 4), 0, 30 - row * 22);
      this.pillars.setMatrixAt(i, m);
    }
    this.pillars.frustumCulled = false;
    // The Deep: caustic light rippling over everything from above
    this.causticMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMix: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform float uTime, uMix; varying vec2 vUv;
        float c(vec2 p){ vec2 i = p; float v = 0.0; for (int k = 0; k < 4; k++) { float t = uTime * (0.4 - float(k) * 0.05);
          i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x)); v += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.01), p.y / (cos(i.y + t) / 0.01))); }
          return pow(1.17 - v / 4.0 * 0.25, 6.0); }
        void main(){ float k = c(vUv * 18.0); gl_FragColor = vec4(vec3(0.3, 0.85, 1.0) * k * 0.35 * uMix, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.caustics = new THREE.Mesh(new THREE.PlaneGeometry(220, 160), this.causticMat);
    this.caustics.rotation.x = -Math.PI / 2;
    this.caustics.position.set(0, 0.12, 20);
    // The portal: a ring of light that rushes out of the LED wall and through the camera
    this.portalMat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(0xffffff) } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform float uT; uniform vec3 uColor; varying vec2 vUv;
        void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
          float ring = smoothstep(0.12, 0.0, abs(r - 0.82)) * (0.7 + 0.3 * sin(a * 24.0 + uT * 30.0));
          float inner = smoothstep(0.82, 0.0, r) * 0.25;
          float alpha = (ring + inner) * sin(uT * 3.14159);
          gl_FragColor = vec4(uColor * alpha * 2.0, alpha); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    this.portal = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.portalMat);
    this.portal.visible = false;
    this.portal.frustumCulled = false;
    // Black hole: an empty dark core, a bright lensed photon ring, a tilted accretion disc swirling inward.
    const IN = 16, OUT = 46;
    this.accretionMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMix: { value: 0 }, uEnergy: { value: 0 }, uA: { value: new THREE.Color(0xffb46a) }, uB: { value: new THREE.Color(0x7a4dff) } },
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform float uTime, uMix, uEnergy; uniform vec3 uA, uB; varying vec3 vP;
        void main(){ float rr = (length(vP.xy) - ${IN.toFixed(1)}) / ${(OUT - IN).toFixed(1)};
          float ang = atan(vP.y, vP.x);
          float band = smoothstep(0.0, 0.22, rr) * smoothstep(1.0, 0.5, rr);        // bright inner edge, fades out
          float swirl = 0.5 + 0.5 * sin(ang * 3.0 - uTime * 2.2 + (1.0 - rr) * 16.0); // matter spiralling in
          float dop = 0.5 + 0.5 * cos(ang + 0.6);                                     // Doppler: one side brighter
          float a = band * (0.3 + 0.7 * swirl) * dop * uMix * (0.8 + uEnergy * 0.9);
          vec3 c = mix(uB, uA, swirl * dop);
          gl_FragColor = vec4(c * a * 1.6, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    this.accretion = new THREE.Mesh(new THREE.RingGeometry(IN, OUT, 128, 1), this.accretionMat);
    this.accretion.rotation.set(-1.15, 0, 0.5); // tilted toward the camera
    this.photon = new THREE.Mesh(new THREE.RingGeometry(14.5, 16.2, 128), new THREE.MeshBasicMaterial({
      color: 0xfff0d0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    }));
    this.holeCore = new THREE.Mesh(new THREE.CircleGeometry(15, 96), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: true }));
    this.holeCore.renderOrder = -1; // draw first, write depth: the stars behind are occluded, so the hole reads black
    this.hole.add(this.holeCore, this.accretion, this.photon);
    this.hole.position.set(70, 78, -230);
    this.hole.visible = false;
    // Supernova: a shell of light that detonates in space on the drop.
    this.novaMat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(0xbfd4ff) } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform float uT; uniform vec3 uColor; varying vec2 vUv;
        void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); float ang = atan(p.y, p.x);
          float edge = 0.12 + uT * 0.88;
          float shell = smoothstep(edge, edge - 0.16, r) * smoothstep(edge - 0.4, edge, r);
          float rays = 0.6 + 0.4 * sin(ang * 44.0);
          float core = smoothstep(0.45, 0.0, r) * (1.0 - smoothstep(0.0, 0.3, uT));
          float alpha = (shell * rays + core) * (1.0 - uT);
          gl_FragColor = vec4(uColor * alpha * 2.2, alpha); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    });
    this.supernova = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.novaMat);
    this.supernova.visible = false;
    this.supernova.frustumCulled = false;
    this.group.add(this.planet, this.pillars, this.caustics, this.portal, this.hole, this.supernova);
  }

  /** Detonate a supernova — only lands when we're in the Orbit (space) world. */
  nova(): void { if (this.current === "orbit") this.novaT = 0; }

  /** Go to a world through the portal (or home to the festival). */
  go(world: WorldName): void {
    if (world === "festival") { this.target = 0; return; }
    this.current = world;
    this.target = 1;
    this.portalT = 0;
  }

  /** Blend fog, sky and set pieces toward the current world; extra particles for some. */
  update(t: number, dt: number, o: { scene: THREE.Scene; sky: THREE.ShaderMaterial; ground: THREE.MeshStandardMaterial; camera: THREE.Camera; particles: Particles; color: THREE.Color; kick: number; energy: number }): void {
    this.mix += (this.target - this.mix) * (1 - Math.exp(-dt / (this.target ? 0.35 : 1.4)));
    if (this.mix < 0.002 && !this.target) this.current = "festival";
    const w = LOOKS[this.current], base = LOOKS.festival, k = this.mix;
    const fog = o.scene.fog as THREE.FogExp2;
    fog.color.copy(base.fog).lerp(w.fog, k);
    fog.density = base.fogDensity + (w.fogDensity - base.fogDensity) * k;
    const su = o.sky.uniforms;
    su.uWorldA.value.copy(w.skyA);
    su.uWorldB.value.copy(w.skyB);
    su.uWorld.value = k * w.skyGlow;
    o.ground.color.setScalar(0.027 * (1 - k + k * w.ground));
    // set pieces
    const on = (name: WorldName) => (this.current === name ? k : 0);
    const orbit = on("orbit");
    this.planet.visible = orbit > 0.01;
    this.planet.position.y = -80 + orbit * 120;
    this.planet.rotation.y += dt * 0.02;
    (this.planet.material as THREE.ShaderMaterial).uniforms.uMix.value = orbit;
    (this.planet.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
    (this.planetRing.material as THREE.MeshBasicMaterial).opacity = orbit * 0.35;
    // Black hole: present through the Orbit world, its disc brightens with the music.
    this.hole.visible = orbit > 0.01;
    if (this.hole.visible) {
      const au = this.accretionMat.uniforms;
      au.uTime.value = t; au.uMix.value = orbit; au.uEnergy.value = o.energy;
      (this.photon.material as THREE.MeshBasicMaterial).opacity = orbit * (0.5 + o.kick * 0.5);
      (this.holeCore.material as THREE.MeshBasicMaterial).opacity = orbit;
    }
    const cat = on("cathedral");
    this.pillars.visible = cat > 0.01;
    this.pillarMat.opacity = cat * (0.12 + o.kick * 0.1);
    this.pillarMat.color.copy(o.color).lerp(this.tmpColor.setRGB(1, 1, 1), 0.5);
    const deep = on("deep");
    this.caustics.visible = deep > 0.01;
    this.causticMat.uniforms.uMix.value = deep;
    this.causticMat.uniforms.uTime.value = t;
    // ambient particles: bubbles rising in the deep, embers falling in the inferno
    if (deep > 0.3 && Math.random() < deep * 0.9) {
      for (let i = 0; i < 3; i++) o.particles.spawn({ x: (Math.random() - 0.5) * 90, y: Math.random() * 3, z: Math.random() * 70 - 10, vx: 0, vy: 2 + Math.random() * 3, vz: 0, r: 0.5, g: 0.85, b: 1, life: 6, size: 0.5 + Math.random() * 0.8, gravity: 0.6, drag: 0.2 });
    }
    const inferno = on("inferno");
    if (inferno > 0.3) {
      for (let i = 0; i < 4; i++) o.particles.spawn({ x: (Math.random() - 0.5) * 120, y: 40 + Math.random() * 20, z: Math.random() * 90 - 20, vx: (Math.random() - 0.5) * 2, vy: -4 - Math.random() * 3, vz: 0, r: 1, g: 0.35 + Math.random() * 0.3, b: 0.05, life: 7, size: 0.35 + Math.random() * 0.5, gravity: -0.5, drag: 0.1, flicker: true });
    }
    // portal: rushes from the LED wall toward the camera in ~0.7 s
    if (this.portalT >= 0) {
      this.portalT += dt / 0.7;
      const p = Math.min(1, this.portalT);
      this.portal.visible = p < 1;
      const from = new THREE.Vector3(0, 11, -6), to = o.camera.position;
      this.portal.position.lerpVectors(from, to, p * p);
      this.portal.lookAt(o.camera.position);
      this.portal.scale.setScalar(18 + p * p * 40);
      this.portalMat.uniforms.uT.value = p;
      (this.portalMat.uniforms.uColor.value as THREE.Color).copy(o.color).lerp(this.tmpColor.setRGB(1, 1, 1), 0.4);
      if (p >= 1) this.portalT = -1;
    }
    // supernova: expands from beside the black hole and fades over ~1.5 s
    if (this.novaT >= 0) {
      this.novaT += dt / 1.5;
      const p = Math.min(1, this.novaT);
      this.supernova.visible = p < 1 && orbit > 0.01;
      this.novaMat.uniforms.uT.value = p;
      this.supernova.position.copy(this.hole.position);
      this.supernova.lookAt(o.camera.position);
      this.supernova.scale.setScalar(40 + p * 190);
      (this.novaMat.uniforms.uColor.value as THREE.Color).copy(o.color).lerp(this.tmpColor.setRGB(0.8, 0.88, 1), 0.5);
      if (p >= 1) { this.novaT = -1; this.supernova.visible = false; }
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      (m.material as THREE.Material | undefined)?.dispose?.();
    });
  }
}
