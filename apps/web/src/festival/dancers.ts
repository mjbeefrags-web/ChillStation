/**
 * Everybody on stage: the performer, the dancers, and spare bodies for the crowd surfer, the stage
 * diver and the giant (the performer again, forty metres tall, making the same moves). Faceless on purpose. The steps come from choreo.ts; here each pose becomes eleven bones, kept in a
 * small texture so the whole company is one draw call.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { FormationId, MoveId } from "../show/plan";
import { deckAt, MARK, place, pose, type Pose, type Spot } from "./choreo";
import { FIELD } from "./body";
import type { Palette } from "./fixtures";
import { NOISE } from "./glsl";

const BONES = 11; // pelvis, chest, head, L arm, L forearm, R arm, R forearm, L thigh, L shin, R thigh, R shin
const HIP = 0.96, THIGH = 0.46, SHIN = 0.48, SPINE = 0.5, UPPER = 0.3;
/** People on a stage this size need to be a little larger than life to read. */
const SIZE = 1.32;

const VERT = /* glsl */ `
  attribute float aBone; uniform sampler2D uBones; uniform float uRows;
  varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vBone; varying float vWho;
  void main() {
    int row = gl_InstanceID, b = int(aBone + 0.5) * 3;
    vec4 a = texelFetch(uBones, ivec2(b, row), 0), c = texelFetch(uBones, ivec2(b + 1, row), 0), d = texelFetch(uBones, ivec2(b + 2, row), 0);
    float who = float(row); vec3 p = position;
    if (aBone > 10.5) p *= who < 0.5 || who > uRows - 1.5 ? 1.0 : 0.0;                        // the long coat belongs to the performer
    vec4 h = vec4(p, 1.0); vec3 w = vec3(dot(a, h), dot(c, h), dot(d, h));
    vN = vec3(dot(a.xyz, normal), dot(c.xyz, normal), dot(d.xyz, normal)); vW = w; vL = position; vBone = aBone; vWho = who;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    // nobody stands against the lens: whoever is within arm's reach of the live camera steps out of its picture
    vec3 at = vec3(texelFetch(uBones, ivec2(0, row), 0).w, texelFetch(uBones, ivec2(1, row), 0).w, texelFetch(uBones, ivec2(2, row), 0).w) - cameraPosition;
    if (who > 0.5 && who < uRows - 1.5 && length(at.xz) < 1.8 && abs(at.y) < 2.6) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform float uGiant, uT; uniform vec3 uA, uB, uC; uniform float uKick, uLevel, uFlood, uHeat, uStrobe, uSeam, uSolo, uBeat, uNova; varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vBone; varying float vWho;
  ${NOISE}
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n;
    if (vWho > uGiant - 0.5) {                               // the giant: a night sky in the shape of a person
      vec3 g = vL * 14.0 + vBone * 5.0; float edge = pow(abs(1.0 - max(0.0, dot(n, v))), 2.4), gas = fbm3(vW * 0.09 + vec3(0.0, -uT * 0.12, 0.0));
      vec3 cell = floor(vW * 1.3); float star = step(0.94, h3(cell)) * smoothstep(0.45, 0.0, length(fract(vW * 1.3) - 0.5)) * (0.5 + 0.5 * sin(uT * 3.0 + h3(cell) * 80.0));
      vec3 k = mix(uA, uB, clamp(vW.y / 40.0, 0.0, 1.0)); float vis = step(1.5, vBone) * step(vBone, 2.5) * step(0.055, vL.z) * smoothstep(0.075, 0.05, abs(vL.y - 0.115));
      vec3 c = k * (0.015 + pow(abs(gas), 3.0) * 1.5 + edge * (0.5 + uKick * 0.6)) + vec3(0.9, 0.9, 1.0) * star * 1.3 + mix(uC, vec3(1.0), 0.3) * vis * (0.9 + uKick);
      gl_FragColor = vec4(c * uLevel * 0.9, 1.0); return;
    }
    bool lead = vWho < 0.5; float head = step(1.5, vBone) * step(vBone, 2.5);
    vec3 q = vL * vec3(16.0, 9.0, 16.0) + vBone * 7.0 + vWho * 3.0;                             // folds
    n = normalize(n + (1.0 - head) * 0.55 * vec3(n3(q) - 0.5, (n3(q + 5.0) - 0.5) * 0.6, n3(q + 9.0) - 0.5));
    // black denim below, a jacket above: hem, cuffs, collar and zip in the song's colour so it reads as clothes in any light
    bool legs = vBone > 6.5 && vBone < 10.5, torso = vBone > 0.5 && vBone < 1.5, fore = abs(vBone - 4.0) < 0.5 || abs(vBone - 6.0) < 0.5;
    vec3 cloth = lead ? vec3(0.017, 0.016, 0.020) : vec3(0.010, 0.010, 0.014); if (legs || vBone < 0.5) cloth *= 0.42;
    float trim = torso ? max(smoothstep(0.022, 0.012, abs(vL.y + 0.055)), smoothstep(0.02, 0.01, abs(vL.y - 0.50))) : fore ? smoothstep(0.02, 0.012, abs(vL.y + 0.245)) : 0.0;
    bool hand = fore && vL.y < -0.285; if (hand) cloth = vec3(0.004);
    bool shoe = (abs(vBone - 8.0) < 0.5 || abs(vBone - 10.0) < 0.5) && vL.y < -0.39; if (shoe) cloth = mix(vec3(0.10), uC * 0.12, 0.4);
    float back = pow(abs(1.0 - max(0.0, dot(n, v))), 2.2);
    vec3 up = normalize(vec3(0.0, 1.0, -0.9)), side = normalize(vec3(sin(vWho * 2.0) * 0.8, 0.5, 0.6)), front = normalize(vec3(0.2, 0.75, 0.8));
    float key = max(0.0, dot(n, front)) * (1.0 - uFlood * 0.9);
    vec3 c = cloth * (0.25 + key * 4.2 * mix(vec3(0.85, 0.88, 1.0), uC, 0.2) * (lead ? mix(1.0, 1.7, uSolo) : mix(0.55, 0.05, uSolo)));
    c += cloth * max(0.0, dot(n, side)) * uA * 7.0 * (1.0 - uSolo * 0.7);
    c += mix(uA, uB, 0.5 + 0.5 * n.x) * back * smoothstep(-0.3, 0.6, dot(n, up) + 0.3) * (0.55 + uKick * 0.5 + uFlood * 0.9) * mix(1.0, lead ? 0.8 : 0.1, uSolo);
    // a smooth visor instead of a face
    float visor = head * step(0.055, vL.z) * smoothstep(0.075, 0.05, abs(vL.y - 0.115)); c = mix(c, uC * (0.35 + uKick * 0.9), visor * (lead ? 0.9 : 0.55));
    c += (uC * 0.30 + 0.02) * trim * (0.25 + key) * (lead ? 1.0 : 0.6);
    // light sewn down the seams
    float seam = smoothstep(0.012, 0.004, abs(vL.x)) * step(0.0, vL.z) * (1.0 - head) * step(vBone, 10.5) * uSeam * (lead ? 0.0 : 1.0);
    c += mix(uC, uB, fract(vWho * 0.37)) * seam * (0.5 + uKick * 1.3);
    if (vBone > 10.5) { float weave = n2(vL.xy * 30.0); c += cloth * weave * 1.5 * key; }
    c += vec3(1.0, 0.42, 0.12) * (back * 0.8 + 0.10 * max(0.0, 0.5 - n.y)) * uHeat * 0.5 + vec3(0.8, 0.85, 1.0) * (key + back) * uStrobe * 0.35 + vec3(0.55, 0.2, 1.0) * max(0.0, n.y) * uNova * 0.7;
    gl_FragColor = vec4(c * uLevel, 1.0);
  }`;

function tag(g: THREE.BufferGeometry, bone: number): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g;
  f.setAttribute("aBone", new THREE.BufferAttribute(new Float32Array(f.getAttribute("position").count).fill(bone), 1));
  f.deleteAttribute("uv");
  return f;
}
/** A tapered limb hanging from its joint. */
function limb(top: number, low: number, len: number, bone: number): THREE.BufferGeometry[] {
  const g = new THREE.CylinderGeometry(top, low, len, 10, 3); g.translate(0, -len / 2, 0);
  const knee = new THREE.SphereGeometry(top * 0.97, 10, 6);
  return [tag(g, bone), tag(knee, bone)];
}
function body(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lathe = (pts: number[][], sx: number, sz: number) => { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 14); g.scale(sx, 1, sz); return g; };
  parts.push(tag(lathe([[0.05, -0.1], [0.165, -0.07], [0.175, 0.03], [0.165, 0.12], [0.15, 0.18]], 1.1, 0.8), 0));
  parts.push(tag(lathe([[0.178, -0.1], [0.172, 0.05], [0.18, 0.25], [0.195, 0.4], [0.165, 0.49], [0.1, 0.54], [0.07, 0.6]], 1.18, 0.76), 1));
  const skull = new THREE.SphereGeometry(0.1, 14, 10); skull.scale(0.86, 1.15, 0.98); skull.translate(0, 0.12, 0.012);
  const hood = new THREE.SphereGeometry(0.142, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.66); hood.rotateX(-0.75); hood.translate(0, 0.115, -0.012);
  parts.push(tag(skull, 2), tag(hood, 2));
  for (const [arm, fore] of [[3, 4], [5, 6]]) {
    parts.push(...limb(0.082, 0.07, UPPER, arm), ...limb(0.072, 0.058, 0.27, fore));
    const hand = new THREE.SphereGeometry(0.047, 8, 6); hand.scale(0.8, 1.35, 0.55); hand.translate(0, -0.33, 0); parts.push(tag(hand, fore));
  }
  for (const [thigh, shin] of [[7, 8], [9, 10]]) {
    parts.push(...limb(0.118, 0.102, THIGH, thigh), ...limb(0.104, 0.112, SHIN - 0.05, shin));
    const shoe = new THREE.BoxGeometry(0.125, 0.1, 0.3, 1, 1, 2); shoe.translate(0, -SHIN + 0.035, 0.06); parts.push(tag(shoe, shin));
  }
  const coat = new THREE.CylinderGeometry(0.155, 0.27, 0.62, 16, 4, true, 0.55, Math.PI * 2 - 1.1); coat.scale(1.08, 1, 0.86); coat.translate(0, -0.26, 0);
  parts.push(tag(coat, 11));
  const g = mergeGeometries(parts)!; parts.forEach((p) => p.dispose()); return g;
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export class Company {
  readonly mesh: THREE.Mesh;
  /** Where the performer is standing, for the lights and cameras. */
  readonly hero = { x: MARK.x as number, y: 2.2, z: MARK.z as number, face: 0 };
  /** Metres the performer's platform is raised, set by the set pieces. */
  lift = 0;
  private data: Float32Array; private tex: THREE.DataTexture; private mat: THREE.ShaderMaterial; private rows: number;
  private spots: Spot[]; private from: Spot[]; private heights: number[]; private formation: FormationId = "off"; private moveSince = 0; private shown = 0;
  private m = Array.from({ length: 12 }, () => new THREE.Matrix4()); private r = new THREE.Matrix4(); private q = new THREE.Quaternion();
  /** 0..1 how far the giant has risen behind the stage. */
  giant = 0; private time = 0;
  private surfer = -1; private surferSeed = 0; private diver = -1;

  constructor(readonly count: number, pal: Palette) {
    this.rows = count + 4;
    this.data = new Float32Array(this.rows * (BONES + 1) * 3 * 4);
    this.tex = new THREE.DataTexture(this.data, (BONES + 1) * 3, this.rows, THREE.RGBAFormat, THREE.FloatType);
    this.spots = Array.from({ length: count }, (_, i) => place("off", i, count, 0)); this.from = this.spots.map((s) => ({ ...s })); this.heights = this.spots.map((s) => deckAt(s.z));
    const src = body(), g = new THREE.InstancedBufferGeometry();
    for (const n of ["position", "normal", "aBone"]) g.setAttribute(n, src.getAttribute(n));
    g.instanceCount = this.rows;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: {
      uBones: { value: this.tex }, uRows: { value: this.rows }, uA: { value: pal.a }, uB: { value: pal.b }, uC: { value: pal.c }, uKick: { value: 0 }, uLevel: { value: 1 }, uFlood: { value: 0 }, uHeat: { value: 0 }, uStrobe: { value: 0 }, uSeam: { value: 1 }, uGiant: { value: this.rows - 1 }, uT: { value: 0 }, uSolo: { value: 0 }, uBeat: { value: 0 }, uNova: { value: 0 },
    } });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(1); // the live cameras see the company
  }

  /** Change formation: they walk there over four beats rather than appear. */
  go(f: FormationId, snap = false): void {
    if (f === this.formation && !snap) return;
    this.from = this.spots.map((s) => ({ ...s })); this.formation = f; this.moveSince = snap ? 99 : 0;
  }
  surf(seed: number): void { this.surfer = 0; this.surferSeed = seed; }
  dive(): void { this.diver = 0; }
  get diving(): number { return this.diver; }

  update(o: { dt: number; beat: number; beats: number; kick: number; energy: number; vocal: number; move: MoveId; heroMove: MoveId; heroAt: { x: number; z: number }; level: number; flood: number; heat: number; strobe: number; solo: number; nova: number; calm: boolean; snap: boolean }): void {
    const { beat, dt } = o, u = this.mat.uniforms;
    u.uKick.value = o.kick; u.uLevel.value = Math.max(0.03, Math.min(1.25, o.level)); u.uFlood.value = o.flood; u.uHeat.value = o.heat; u.uStrobe.value = o.strobe; u.uBeat.value = beat; u.uNova.value = o.nova;
    u.uSolo.value += (o.solo - u.uSolo.value) * (1 - Math.exp(-dt / 0.2));
    const E = o.calm ? o.energy * 0.5 : o.energy;

    // --- the performer: walks between marks, always at a person's pace unless we've just jumped in the song
    const h = this.hero, dx = o.heroAt.x - h.x, dz = o.heroAt.z - h.z, d = Math.hypot(dx, dz), pace = o.snap ? d : Math.min(d, dt * 5.2);
    if (d > 0.01) { h.x += (dx / d) * pace; h.z += (dz / d) * pace; }
    const walking = d > 0.4 && !o.snap;
    h.y = deckAt(h.z) + (Math.abs(h.z - MARK.z) < 2.4 ? this.lift : 0);
    const turnTo = walking ? Math.atan2(dx, dz) : Math.sin(beat * 0.1) * 0.35; h.face += Math.atan2(Math.sin(turnTo - h.face), Math.cos(turnTo - h.face)) * (1 - Math.exp(-dt / 0.25));
    const hp = pose(o.heroMove, beat, 0, E);
    hp.ra = [1.55 + o.vocal * 0.15, 0.25, 2.05]; hp.head += -0.05 + o.vocal * 0.12;               // one hand always has the microphone
    if (walking) { const st = Math.sin(beat * Math.PI * 2); hp.lh = Math.max(0, st) * 0.6; hp.rh = Math.max(0, -st) * 0.6; hp.la = [0.3 + st * 0.5, 0.15, 0.4]; }
    this.write(0, hp, h.x, h.y, h.z, h.face, SIZE);

    // --- the giant, behind the doors
    u.uT.value = this.time += dt;
    const up = this.giant * this.giant * (3 - 2 * this.giant);
    this.write(this.count + 3, hp, 0, -36 + up * 34, -29, h.face * 0.4, this.giant > 0.01 ? 17.5 : 0);

    // --- the dancers
    this.moveSince += o.beats;
    const k = Math.min(1, this.moveSince / 4), e = k * k * (3 - 2 * k), off = this.formation === "off";
    this.shown += ((off ? 0 : 1) - this.shown) * (1 - Math.exp(-dt / (off ? 0.8 : 0.15)));
    for (let i = 0; i < this.count; i++) {
      const to = place(this.formation, i, this.count, beat), a = this.from[i], s = this.spots[i];
      s.x = a.x + (to.x - a.x) * e; s.z = a.z + (to.z - a.z) * e; s.face = a.face + Math.atan2(Math.sin(to.face - a.face), Math.cos(to.face - a.face)) * e;
      const moving = k < 1 && Math.hypot(to.x - a.x, to.z - a.z) > 0.6;
      const p = pose(moving ? "bounce" : o.move, beat, i, E), floor = deckAt(s.z);
      this.heights[i] += (floor - this.heights[i]) * (1 - Math.exp(-dt / 0.12));
      if (moving) { const st = Math.sin((beat + i * 0.5) * Math.PI * 2); p.lh = Math.max(0, st) * 0.7; p.rh = Math.max(0, -st) * 0.7; }
      this.write(i + 1, p, s.x, this.heights[i], s.z, s.face, this.shown > 0.03 ? SIZE * 0.96 : 0);
    }

    // --- somebody goes over the top of the crowd, and one of ours jumps off the end of the runway
    if (this.surfer >= 0) {
      this.surfer += dt / 9; const w = this.surfer, x0 = this.surferSeed % 2 ? 1 : -1;
      const x = x0 * (13 - w * 3) + Math.sin(w * 9) * 1.2, z = 44 - w * 31;
      this.lie(this.count + 1, x, 2.12 + Math.sin(beat * Math.PI) * 0.08, z, 0.3 + Math.sin(w * 7) * 0.7, beat, w < 1 ? 0.98 : 0); if (w >= 1) this.surfer = -1;
    } else this.write(this.count + 1, pose("still", 0, 0, 0), 0, 0, 0, 0, 0);
    if (this.diver >= 0) {
      this.diver += dt / 5.5; const w = this.diver, run = Math.min(1, w / 0.6), air = Math.max(0, (w - 0.6) / 0.16), z = 9 + run * (FIELD.islandZ - 5), x = -1.4;
      if (air <= 0) { const p = pose("bounce", beat, 3, 1), st = Math.sin(w * 95); p.pitch = 0.35; p.lh = Math.max(0, st) * 1.1; p.rh = Math.max(0, -st) * 1.1; this.write(this.count + 2, p, x, deckAt(z), z, 0, SIZE); }
      else if (air < 1) { const p = pose("reach", beat, 1, 1); p.pitch = 1.1 * air; this.write(this.count + 2, p, x, 1.45 + 5 * air * (1 - air) + air * 0.6, z + air * 7.5, 0, SIZE); }
      else this.lie(this.count + 2, x + (w - 0.76) * 6, 2.1 + Math.sin(beat * Math.PI) * 0.08, z + 7.5 + (w - 0.76) * 14, 1.4, beat, w < 1 ? 1 : 0);
      if (w >= 1) this.diver = -1;
    } else this.write(this.count + 2, pose("still", 0, 0, 0), 0, 0, 0, 0, 0);
    this.tex.needsUpdate = true;
  }

  /** Flat on their back on everybody's hands. */
  private lie(row: number, x: number, y: number, z: number, face: number, beat: number, size: number): void {
    const p = pose("reach", beat, row, 0.8); p.lh = 0.3 + 0.2 * Math.sin(beat * 2); p.rh = 0.2; p.head = 0.2;
    this.write(row, p, x, y, z, face, size, Math.PI / 2);
  }

  private write(row: number, p: Pose, x: number, y: number, z: number, face: number, size: number, tip = 0): void {
    const M = this.m, r = this.r, hip = p.crouch * 1.15, knee = p.crouch * 2.15;
    const drop = THIGH * (1 - Math.cos(hip)) + SHIN * (1 - Math.cos(knee - hip));
    const turn = (m: THREE.Matrix4, ax: THREE.Vector3, a: number) => m.multiply(r.makeRotationFromQuaternion(this.q.setFromAxisAngle(ax, a)));
    const joint = (to: number, from: number, jx: number, jy: number) => M[to].copy(M[from]).multiply(r.makeTranslation(jx, jy, 0));
    M[0].makeTranslation(x, y, z); turn(M[0], Y, face); if (tip) turn(M[0], X, -tip);
    M[0].multiply(r.makeScale(size, size, size)).multiply(r.makeTranslation(0, (tip ? 0.1 : HIP - drop) + p.y, tip ? 0 : -Math.sin(hip) * 0.05));
    joint(11, 0, 0, 0.05); turn(M[11], X, -p.pitch * 0.2);
    turn(M[0], Y, p.twist * 0.25);
    joint(1, 0, 0, 0.08); turn(M[1], Y, p.twist); turn(M[1], X, p.pitch); turn(M[1], Z, p.roll);
    joint(2, 1, 0, SPINE + 0.06); turn(M[2], X, p.head - p.pitch * 0.35); turn(M[2], Y, -p.twist * 0.5);
    for (const [s, a, arm, fore] of [[1, p.la, 3, 4], [-1, p.ra, 5, 6]] as const) {
      joint(arm, 1, s * 0.215, SPINE - 0.05); turn(M[arm], X, -a[0]); turn(M[arm], Z, s * a[1]);
      joint(fore, arm, 0, -UPPER); turn(M[fore], X, -a[2]);
    }
    for (const [s, l, thigh, shin] of [[1, p.lh, 7, 8], [-1, p.rh, 9, 10]] as const) {
      joint(thigh, 0, s * 0.095, -0.04); turn(M[thigh], Z, s * 0.05); turn(M[thigh], X, -hip - l);
      joint(shin, thigh, 0, -THIGH); turn(M[shin], X, knee + l * 1.25);
    }
    for (let b = 0; b <= BONES; b++) { const e = M[b].elements, o = (row * (BONES + 1) + b) * 12, D = this.data;
      D[o] = e[0]; D[o + 1] = e[4]; D[o + 2] = e[8]; D[o + 3] = e[12]; D[o + 4] = e[1]; D[o + 5] = e[5]; D[o + 6] = e[9]; D[o + 7] = e[13]; D[o + 8] = e[2]; D[o + 9] = e[6]; D[o + 10] = e[10]; D[o + 11] = e[14]; }
  }
  dispose(): void { this.tex.dispose(); }
}
