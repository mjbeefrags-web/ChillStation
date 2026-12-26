/**
 * The crowd. Six people modelled and animated in Blender (art/festival), a few thousand times over, no two
 * dressed the same or quite on the same beat. The graphics card does the moving: it looks up each person's
 * pose in the table, opens the pit, and steps them aside for you. Several times a second the CPU sorts them
 * into close, middling and far away, and leaves out whoever is behind the camera.
 */
import * as THREE from "three";
import { type Clip, loadPeople, type People } from "./assets";
import { blocked, FIELD, PIT } from "./body";
import { crowdMoves, HOLD, TOYS, TOYS_UP } from "./choreo";
import type { Palette } from "./fixtures";
import { bodyOf, CLOTH, fit, poseTexture, SKIN } from "./people";

const KINDS = 6;
/** The crowd is on a layer of its own, so the wet stage floor doesn't draw four thousand people nobody can see in it. */
export const FIELD_LAYER = 2;

/** The share of people who brought something, and the share of those who brought a flare. */
const BROUGHT = "0.20", FLARES = "0.16";

const VERT = /* glsl */ `
  ${SKIN}
  attribute vec4 aWho;   // x, z, phase, height
  attribute vec4 aHow;   // keenness 0..1, lag, build, clothes
  uniform vec4 uNow[8], uWas[8], uMosh, uCheer, uHold, uHigh[3], uToys[4]; // first row, frames, what they hold
  uniform float uSince;  // beats since the mood changed
  uniform float uTime, uBeat, uVice, uShare;
  uniform vec4 uPit;     // x, z, radius, how violently it turns
  uniform vec3 uYou;     // x, z, radius of the space around you
  uniform vec3 uPush;    // x, z, seconds since the push
  uniform float uLift;   // hands holding you up
  uniform vec3 uBorne[4]; // x, z of whoever is lying on top of them, and whether anybody is
  uniform float uWave;   // metres from the stage a wave of hands has reached
  uniform float uOver;   // metres up to the crowd overhead, upside down (0 = the real one)
  varying vec3 vN; varying vec3 vP; varying vec3 vL; flat varying float vMat; varying float vAo; flat varying float vWho; varying float vLight;

  mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
  vec2 clear(vec2 p, vec2 c, float r) { vec2 d = p - c; float l = max(length(d), 0.02); return c + d / l * sqrt(l * l + r * r); }

  void main() {
    float keen = aHow.x, lag = aHow.y, h = aWho.w, ph = aWho.z; vec2 at = aWho.xy, home = at;

    // The pit: a hole the crowd backs away from, the rim churning round it.
    float toPit = distance(at, uPit.xy), near = 1.0 - smoothstep(uPit.z * 1.4, uPit.z * 3.2, toPit);
    vec2 opened = clear(at, uPit.xy, uPit.z); float turn = uPit.w * near * sin(uTime * 0.9 + toPit) * 0.12;
    opened = uPit.xy + rot(turn) * (opened - uPit.xy); at = mix(at, opened, near);
    // A push runs through them like a wave.
    vec2 fromPush = at - uPush.xy; float ring = length(fromPush) - uPush.z * 9.0, shoved = exp(-ring * ring * 0.8) * exp(-uPush.z * 2.2);
    at += normalize(fromPush + 0.001) * shoved * 0.9;
    // They make room for you.
    float toYou = distance(at, uYou.xy); at = mix(at, clear(at, uYou.xy, uYou.z), 1.0 - smoothstep(uYou.z * 2.0, uYou.z * 4.5, toYou));

    // What this one is doing. Moods change person by person, not all at once.
    int slot = int(min(7.0, keen * 8.0)); vec4 A = uWas[slot], B = uNow[slot]; float k = smoothstep(0.0, 1.0, uSince * 1.7 - lag * 5.0);
    float high = fract(ph * 13.77);
    if (uVice > 0.5 && high < 0.09) { A = B; B = uHigh[int(high * 33.3)]; k = 1.0; }
    // About one in five brought something. The keenest have it up first and put it away last.
    float toy = fract(ph * 7.31) / ${BROUGHT}, up = toy < 1.0 ? smoothstep(0.0, 0.14, uShare - toy * 0.86) : 0.0;
    if (up > 0.001) { float what = fract(ph * 23.17); A = k > 0.5 ? B : A; B = uToys[what < ${FLARES} ? 0 : what < 0.57 ? 1 : what < 0.955 ? 2 : 3]; k = up; }
    float rim = near * smoothstep(0.15, 0.45, uPit.w); if (rim > 0.02 && uPit.z > 0.5) { A = B; B = uMosh; k = step(0.35, rim); }
    float wave = smoothstep(5.0, 1.0, abs(home.y - uWave)); if (wave > 0.01) { A = k > 0.5 ? B : A; B = uCheer; k = wave; }
    float lift = uLift * (1.0 - smoothstep(1.2, 3.0, toYou)); for (int i = 0; i < 4; i++) lift = max(lift, uBorne[i].z * (1.0 - smoothstep(1.1, 2.6, distance(at, uBorne[i].xy)))); if (lift > 0.01) { A = k > 0.5 ? B : A; B = uHold; k = lift; }
    float beat = uBeat - lag * 0.55 - home.y * 0.004 + floor(fract(ph * 3.1) * 4.0) * 2.0;      // the sound takes a moment to reach the back
    vec3 rest = position * uFit.x, p, n; posed(B.x + mod(beat * 12.0, B.y), rest, normal, p, n);
#if JOINTS == 4
    if (k < 0.995) { vec3 q, m; posed(A.x + mod(beat * 12.0, A.y), rest, normal, q, m); p = mix(q, p, k); n = mix(m, n, k); }
#else
    if (k < 0.5) posed(A.x + mod(beat * 12.0, A.y), rest, normal, p, n);
#endif
    float hold = k > 0.5 ? B.z : A.z;

    float leanBy = sin(uTime * 1.1 + ph) * 0.03 + shoved * 0.5; p.xy = rot(leanBy) * p.xy; p.xz *= aHow.z;
    // Face the stage, each a bit their own way; near an open pit, face the pit.
    float face = 3.14159 + sin(ph * 5.0) * 0.30 - at.x * 0.012 + sin(uTime * 0.6 + ph) * 0.1; vec2 toC = uPit.xy - at;
    face = mix(face, atan(toC.x, toC.y) + (toC.x < 0.0 ? 6.28318 : 0.0), near * smoothstep(0.5, 2.0, uPit.z));
    float c = cos(face), s = sin(face); p.xz = vec2(c * p.x + s * p.z, -s * p.x + c * p.z); n.xz = vec2(c * n.x + s * n.z, -s * n.x + c * n.z);

    vec3 w = p * h + vec3(at.x, 0.0, at.y);
    vN = n; vP = w; vL = rest; vMat = aPaint.x; vAo = aPaint.y / 255.0; vWho = aHow.w * 97.0; vLight = hold;
    if (uOver > 0.0) w.y = uOver - w.y;   // lit as if they were standing here with you
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    if (dropped(aPaint.x, hold)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;

const FRAG = /* glsl */ `
  uniform vec3 uA, uB, uC, uFog; uniform float uFogDensity, uGlow, uFlood, uHeat, uStrobe, uLights, uTime;
  varying vec3 vN; varying vec3 vP; varying vec3 vL; flat varying float vMat; varying float vAo; flat varying float vWho; varying float vLight;
  ${CLOTH}
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP); if (dot(n, v) < 0.0) n = -n;
    float mat = floor(vMat + 0.5); vec3 base = worn(mat, vWho) * 0.8;
    // cloth and skin are dark at night; what you see is the stage light catching edges
    float open = vAo * (0.35 + 0.65 * vAo) * (0.35 + 0.65 * smoothstep(0.0, 1.4, vL.y));
    vec3 toStage = normalize(vec3(-vP.x * 0.6, 9.0, -vP.z));
    float lit = max(0.0, dot(n, toStage));
    float rim = pow(abs(1.0 - max(0.0, dot(n, v))), 2.6) * smoothstep(-0.2, 0.7, dot(-v, toStage) + 0.55);
    float fall = 26.0 / (20.0 + vP.z);
    vec3 wash = mix(uA, uB, 0.5 + 0.5 * sin(vP.x * 0.09 + vP.z * 0.05));
    vec3 c = base * (0.3 + lit * wash * 2.4 * uGlow * fall) * open;
    c += wash * rim * (0.5 * uGlow * fall + uFlood * 0.95) * smoothstep(0.35, 1.2, vP.y) * vAo;
    c += vec3(1.0, 0.42, 0.12) * lit * uHeat * fall * 0.6 * open + vec3(0.8, 0.85, 1.0) * (lit * 0.35 + rim) * uStrobe * 0.5 * vAo;
    c *= 1.0 - uFlood * 0.55 * (1.0 - rim);
    // everybody has the wristband
    if (mat < 1.5) c = mix(c, mix(uC, uB, step(0.5, fract(vL.y * 60.0))) * (0.5 + 0.7 * uGlow), smoothstep(0.060, 0.050, distance(vL, vec3(-0.545, 1.080, 0.0))) * smoothstep(0.014, 0.009, abs(dot(vL - vec3(-0.545, 1.080, 0.0), vec3(-0.7071, -0.7071, 0.0)))));
    // a phone: the show, small, on its screen; the torch when the lights go down
    if (mat == 16.0) c = mix(mix(uA, uC, smoothstep(0.90, 1.02, vL.y)) * (0.14 + 0.16 * uGlow), vec3(1.0, 0.96, 0.86) * 1.3, uLights);
    if (mat == 22.0) base *= 0.35 + 0.9 * step(0.5, fract((vL.x + vL.y) * 3.2));   // striped
    if (mat > 19.5) c = c * 2.0 + base * wash * (0.10 + 0.25 * uGlow) * vAo;    // plastic and cloth, bright on purpose
    if (mat == 19.0) { float tip = distance(vL, FLARE_TIP), flick = 0.75 + 0.25 * sin(uTime * 31.0 + vWho) * sin(uTime * 17.0 + vWho * 3.0); c += vec3(1.0, 0.10, 0.05) * (smoothstep(0.16, 0.02, tip) * 1.5 + smoothstep(0.075, 0.0, tip) * 5.0) * flick; }
    if (mat == 9.0) c += vec3(1.0, 0.30, 0.05) * smoothstep(0.016, 0.004, distance(vL, EMBER)) * (1.6 + sin(uTime * 5.0 + vWho));
    float d = length(cameraPosition - vP), fogF = 1.0 - exp(-d * d * uFogDensity * uFogDensity);
    gl_FragColor = vec4(mix(c, uFog + wash * 0.03 * uGlow, fogF), 1.0);
  }`;

interface Batch { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; who: THREE.InstancedBufferAttribute; how: THREE.InstancedBufferAttribute; n: number }

export class Crowd {
  readonly group = new THREE.Group();
  readonly mat: THREE.ShaderMaterial;
  lightsOn = 0;
  /** What everybody knows to do to this song. */
  gesture: string | null = null;
  /** 0..1 everyone gets down low, the last bar before a drop. */
  crouch = 0;
  /** Metres of open floor in the middle of the pit, and how violently its rim turns. */
  pit = 0;
  churn = 0;
  /** A wave of hands, by how far from the stage it is (metres). −99 = none. */
  wave = -99;
  /** 18+: some of them are smoking, drinking, or somewhere else entirely. */
  vice = false;
  /** 0..1 how many of the things people brought are in the air, and where a few of the flares are. */
  toysUp = 0; readonly flares: [number, number, number][] = [];
  private push = 9; private mood = "wait"; private people: People | null = null; private gone = false;
  private all: Float32Array[] = []; private lods: THREE.ShaderMaterial[] = []; private batches: Batch[][] = [];
  private over = new THREE.Group(); private overU = { value: 34 };
  private eye = new THREE.Vector3(1e9, 0, 0); private aim = new THREE.Quaternion(); private age = 99; private frustum = new THREE.Frustum(); private pv = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 4.5);

  /** `near`: how far (metres) people are drawn in full, and then in half, detail. */
  constructor(readonly count: number, pal: Palette, fog: THREE.FogExp2, private near: [number, number] = [6.5, 24]) {
    const none = () => Array.from({ length: 8 }, () => new THREE.Vector4(0, 1, -1, 0));
    this.mat = new THREE.ShaderMaterial({ defines: { JOINTS: 4 }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: {
      uPoses: { value: null }, uFit: { value: new THREE.Vector3() }, uNow: { value: none() }, uWas: { value: none() }, uMosh: { value: new THREE.Vector4() }, uCheer: { value: new THREE.Vector4() }, uHold: { value: new THREE.Vector4() }, uHigh: { value: none().slice(0, 3) }, uToys: { value: none().slice(0, 4) }, uShare: { value: 0 },
      uSince: { value: 99 }, uTime: { value: 0 }, uBeat: { value: 0 }, uVice: { value: 0 }, uLights: { value: 0 }, uLift: { value: 0 }, uBorne: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) },
      uPit: { value: new THREE.Vector4(PIT.x, PIT.z - 5, 0, 0) }, uYou: { value: new THREE.Vector3(0, -99, 0.1) }, uPush: { value: new THREE.Vector3(0, 0, 9) }, uOver: { value: 0 }, uWave: { value: -99 },
      uA: { value: pal.a }, uB: { value: pal.b }, uC: { value: pal.c }, uFog: { value: fog.color }, uFogDensity: { value: fog.density }, uGlow: { value: 1 }, uFlood: { value: 0 }, uHeat: { value: 0 }, uStrobe: { value: 0 },
    } });
    const far = new THREE.ShaderMaterial({ defines: { JOINTS: 2 }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: this.mat.uniforms }); this.lods = [this.mat, this.mat, far];
    this.gather();
    void loadPeople().then((p) => { if (!this.gone) this.arrive(p); }).catch((e: unknown) => console.warn("The crowd didn't load.", e));
  }

  /** Everybody finds somewhere to stand: shoulder to shoulder round where you come in, thinner toward the back. */
  private gather(): void {
    const crowd: number[][] = [], taken = new Set<string>(), R = Math.random;
    const stand = (x: number, z: number, gap: number) => {
      if (Math.abs(x) < FIELD.halfWidth && z < FIELD.endZ && blocked(x, z)) return;
      const cell = `${Math.round(x / gap)},${Math.round(z / (gap * 1.15))}`; // nobody stands inside anybody
      if (taken.has(cell)) return; taken.add(cell);
      crowd.push([x + (R() - 0.5) * 0.14, z + (R() - 0.5) * 0.16, R() * 40, 0.89 + R() * 0.15, R(), R() * 0.16, 0.94 + R() * 0.16, R()]);
    };
    const closeMax = Math.min(520, Math.round(this.count * 0.16)), near = Math.min(11, Math.sqrt(closeMax * 0.72 / Math.PI)); // fewer people stand closer, so it's still packed
    for (let i = 0; crowd.length < closeMax && i < 9000; i++) { const a = R() * Math.PI * 2, r = Math.sqrt(R()) * near; stand(PIT.x + Math.cos(a) * r, PIT.z - 3 + Math.sin(a) * r, 0.6); }
    for (let i = 0; crowd.length < this.count && i < this.count * 14; i++) {
      const z = FIELD.stageZ + 0.6 + Math.pow(R(), 1.7) * (FIELD.endZ + 14 - FIELD.stageZ), x = (R() * 2 - 1) * Math.min(44, 13 + z * 0.5);
      if (Math.hypot(x - PIT.x, z - PIT.z + 3) > near - 0.4) stand(x, z, 0.62);
    }
    const F = Math.fround, frac = (v: number) => v - Math.floor(v);
    for (const [x, z, ph, h] of crowd) if (this.flares.length < 14 && Math.hypot(x - PIT.x, z - PIT.z + 5) > 11 && z < 60 && frac(F(ph) * 7.31) / Number(BROUGHT) < 0.45 && frac(F(ph) * 23.17) < Number(FLARES)) this.flares.push([x, 2.35 * h, z]);
    for (let k = 0; k < KINDS; k++) this.all.push(Float32Array.from(crowd.filter((_, i) => i % KINDS === k).flat()));
  }

  private arrive(p: People): void {
    this.people = p; const u = this.mat.uniforms; u.uPoses.value = poseTexture(p); (u.uFit.value as THREE.Vector3).copy(fit(p));
    const set = (v: THREE.Vector4, name: string) => { const m: Clip = p.moves[name]; v.set(m.row, m.frames, HOLD[name] ?? -1, 0); };
    set(u.uMosh.value, "c.mosh"); set(u.uCheer.value, "c.cheer"); set(u.uHold.value, "c.hold"); ["x.smoke", "x.drink", "x.gone"].forEach((m, i) => set(u.uHigh.value[i], m)); TOYS.forEach((m, i) => set(u.uToys.value[i], m));
    this.feel(this.mood, true);
    const batch = (k: number, lod: number, mat: THREE.ShaderMaterial, room: number): Batch => {
      const g = bodyOf(p.meshes[`fan${k + 1}.${lod}`]), who = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage), how = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("aWho", who); g.setAttribute("aHow", how); const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.layers.set(FIELD_LAYER); return { mesh, who, how, n: 0 };
    };
    const above = new THREE.ShaderMaterial({ defines: { JOINTS: 2 }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { ...this.mat.uniforms, uOver: this.overU } });
    this.all.forEach((a, k) => {
      const room = a.length / 8; this.batches.push([0, 1, 2].map((lod) => { const b = batch(k, lod, this.lods[lod], room); this.group.add(b.mesh); return b; }));
      const o = batch(k, 2, above, room); for (let i = 0; i < room; i++) this.put(o, a, i); o.mesh.geometry.instanceCount = o.n; this.over.add(o.mesh);
    });
    this.age = 99;
  }
  private put(b: Batch, a: Float32Array, i: number): void { const o = b.n++ * 4; (b.who.array as Float32Array).set(a.subarray(i * 8, i * 8 + 4), o); (b.how.array as Float32Array).set(a.subarray(i * 8 + 4, i * 8 + 8), o); }

  /** Who is close, who is far, who is out of the picture. Done when the camera has gone somewhere, not every frame. */
  sort(camera: THREE.PerspectiveCamera): void {
    if (!this.people || !this.group.visible) return;
    camera.updateMatrixWorld();
    if (++this.age < 10 && this.eye.distanceToSquared(camera.position) < 0.5 && this.aim.angleTo(camera.quaternion) < 0.05) return;
    this.age = 0; this.eye.copy(camera.position); this.aim.copy(camera.quaternion);
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const zoom = Math.tan((camera.fov * Math.PI) / 360) / 0.62, y = this.eye.y - 1.2; // through a long lens, far is near
    const [d0, d1] = this.near.map((d) => { const m = d / Math.max(0.12, zoom); return m * m; });
    this.all.forEach((a, k) => {
      const lods = this.batches[k]; for (const b of lods) b.n = 0;
      for (let i = 0; i < a.length / 8; i++) {
        const x = a[i * 8], z = a[i * 8 + 1]; this.ball.center.set(x, 1, z); if (!this.frustum.intersectsSphere(this.ball)) continue;
        const d = (x - this.eye.x) ** 2 + (z - this.eye.z) ** 2 + y * y; this.put(lods[d < d0 ? 0 : d < d1 ? 1 : 2], a, i);
      }
      for (const b of lods) { b.mesh.geometry.instanceCount = b.n; b.mesh.visible = b.n > 0; b.who.needsUpdate = b.how.needsUpdate = true; }
    });
  }

  /** The mood changes: over the next beat or so, everybody starts doing something else. */
  feel(mood: string, now = false): void {
    if (mood === this.mood && !now) return;
    this.mood = mood; if (!this.people) return;
    const u = this.mat.uniforms, to = u.uNow.value as THREE.Vector4[], from = u.uWas.value as THREE.Vector4[];
    crowdMoves(mood, this.gesture).forEach((name, i) => { const m = this.people!.moves[name]; from[i].copy(to[i]); to[i].set(m.row, m.frames, HOLD[name] ?? -1, 0); });
    u.uSince.value = now ? 99 : 0;
  }

  /** The same field again, hanging upside down over everybody. Shares every number with the real one. */
  overhead(): THREE.Group { return this.over; }

  /** You shove: everyone near gives, then comes back. */
  shove(x: number, z: number): void { (this.mat.uniforms.uPush.value as THREE.Vector3).set(x, z, 0); this.push = 0; }

  /** Whoever is being carried has hands under them. */
  carry(who: readonly { x: number; z: number }[]): void { (this.mat.uniforms.uBorne.value as THREE.Vector3[]).forEach((v, i) => { const w = who[i]; if (w) v.set(w.x, w.z, 1); else v.z = 0; }); }

  /** Where you are, how much room they give you, and whether they're holding you up. null = you're not in the crowd. */
  you(at: { x: number; z: number; room: number; lift: number } | null): void {
    const u = this.mat.uniforms;
    if (at) (u.uYou.value as THREE.Vector3).set(at.x, at.z, at.room); else (u.uYou.value as THREE.Vector3).set(0, -99, 0.1);
    u.uLift.value = at?.lift ?? 0;
  }

  /** `beat` counts from the start of the song; `beats` is how many went by since the last frame. */
  update(o: { t: number; dt: number; beat: number; beats: number; glow: number; flood: number; heat: number; strobe: number; fog: number }): void {
    const u = this.mat.uniforms;
    u.uTime.value = o.t; u.uBeat.value = ((o.beat % 8) + 8) % 8 + 8; u.uSince.value = Math.min(99, u.uSince.value + o.beats); u.uVice.value = this.vice ? 1 : 0; u.uLights.value = this.lightsOn; u.uWave.value = this.wave;
    const want = TOYS_UP[this.mood] ?? 0.4; this.toysUp += (want - this.toysUp) * (1 - Math.exp(-o.dt / 0.9)); u.uShare.value = this.toysUp;
    const pit = u.uPit.value as THREE.Vector4;
    pit.z += (this.pit - pit.z) * (1 - Math.exp(-o.dt / (this.pit > pit.z ? 1.1 : 0.12))); // opens slowly, shuts all at once
    pit.w += (this.churn - pit.w) * (1 - Math.exp(-o.dt / 0.5));
    this.push += o.dt; (u.uPush.value as THREE.Vector3).z = Math.min(9, this.push);
    u.uGlow.value = o.glow; u.uFlood.value = o.flood; u.uHeat.value = o.heat; u.uStrobe.value = o.strobe; u.uFogDensity.value = o.fog;
  }
  dispose(): void { this.gone = true; this.lods.forEach((m) => m.dispose()); }
}
