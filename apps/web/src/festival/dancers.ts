/**
 * Everybody on stage: the performer, the dancers, the giant (the performer again, forty metres tall, making
 * the same moves) and whoever climbs up out of the crowd. Bodies and moves come from Blender; here it is
 * decided who is where, doing what, on which beat. Each kind of body is one draw call.
 */
import * as THREE from "three";
import type { FormationId, MoveId } from "../show/plan";
import { type People, loadPeople, rowAt } from "./assets";
import { deckAt, dive, type Guest, HOLD, invader, INVASION, MARK, place, type Spot, surfer } from "./choreo";
import type { Palette } from "./fixtures";
import { NOISE } from "./glsl";
import { bodyOf, CLOTH, fit, poseTexture, SKIN } from "./people";

/** People on a stage this size need to be a little larger than life to read. */
const SIZE = 1.26;
const enum Role { Lead, Dancer, Guest, Giant }

const VERT = /* glsl */ `
  #define JOINTS 4
  ${SKIN}
  attribute vec4 aAt;    // where they stand, and which way they face
  attribute vec4 aBody;  // size, lying down (1 back, -1 front), who, role
  attribute vec4 aMove;  // the row they are on, the row they are leaving, how far across, what they hold
  varying vec3 vN; varying vec3 vW; varying vec3 vL; flat varying float vMat; varying float vAo; flat varying float vWho; flat varying float vRole;
  void main() {
    vec3 rest = position * uFit.x, P, N; posed(aMove.x, rest, normal, P, N);
    if (aMove.z < 0.999) { vec3 Q, M; posed(aMove.y, rest, normal, Q, M); P = mix(Q, P, aMove.z); N = mix(M, N, aMove.z); }
    float role = aBody.w, a = -aBody.y * 1.5708, ca = cos(a), sa = sin(a); P.y -= 0.95 * abs(aBody.y);
    P.yz = vec2(ca * P.y - sa * P.z, sa * P.y + ca * P.z); N.yz = vec2(ca * N.y - sa * N.z, sa * N.y + ca * N.z);
    float c = cos(aAt.w), s = sin(aAt.w); P.xz = vec2(c * P.x + s * P.z, -s * P.x + c * P.z); N.xz = vec2(c * N.x + s * N.z, -s * N.x + c * N.z);
    vec3 w = P * aBody.x + aAt.xyz; vN = N; vW = w; vL = rest; vMat = aPaint.x; vAo = aPaint.y / 255.0; vWho = aBody.z; vRole = role;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    // nobody stands against the lens: whoever is within arm's reach of the live camera steps out of its picture
    vec3 off = aAt.xyz - cameraPosition;
    if (dropped(aPaint.x, aMove.w) || (role > 0.5 && role < 2.5 && length(off.xz) < 1.8 && abs(off.y) < 2.6)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform float uT, uKick, uLevel, uFlood, uHeat, uStrobe, uSolo, uNova; uniform vec3 uA, uB, uC;
  varying vec3 vN; varying vec3 vW; varying vec3 vL; flat varying float vMat; varying float vAo; flat varying float vWho; flat varying float vRole;
  ${NOISE}
  ${CLOTH}
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n;
    float mat = floor(vMat + 0.5); bool visor = mat == 6.0, trim = mat == 5.0;
    if (vRole > 2.5) {                                       // the giant: a night sky in the shape of a person
      float edge = pow(abs(1.0 - max(0.0, dot(n, v))), 2.4), gas = fbm3(vW * 0.09 + vec3(0.0, -uT * 0.12, 0.0));
      vec3 cell = floor(vW * 1.3); float star = step(0.94, h3(cell)) * smoothstep(0.45, 0.0, length(fract(vW * 1.3) - 0.5)) * (0.5 + 0.5 * sin(uT * 3.0 + h3(cell) * 80.0));
      vec3 k = mix(uA, uB, clamp(vW.y / 40.0, 0.0, 1.0));
      vec3 c = k * (0.015 + pow(abs(gas), 3.0) * 1.5 + edge * (0.5 + uKick * 0.6)) * (0.35 + 0.65 * vAo) + vec3(0.9, 0.9, 1.0) * star * 1.3 + mix(uC, vec3(1.0), 0.3) * (visor ? 0.9 + uKick : trim ? 0.4 : 0.0);
      gl_FragColor = vec4(c * uLevel * 0.9, 1.0); return;
    }
    bool lead = vRole < 0.5, guest = vRole > 1.5;
    float grain = n3(vL * 90.0) - 0.5; n = normalize(n + 0.10 * vec3(grain, n3(vL * 90.0 + 7.0) - 0.5, -grain));   // the weave
    bool cloak = mat == 1.0 || mat == 2.0 || mat == 14.0;    // and the folds it falls in
    if (cloak) { vec3 q = vec3(vL.x * 17.0, vL.y * 5.0, vL.z * 17.0); float f0 = n3(q); n = normalize(n + 0.75 * vec3(n3(q + vec3(0.35, 0.0, 0.0)) - f0, (n3(q + vec3(0.0, 0.35, 0.0)) - f0) * 0.6, n3(q + vec3(0.0, 0.0, 0.35)) - f0)); }
    vec3 cloth = guest ? worn(mat, vWho) * 0.55 : mat < 0.5 ? skinTone(vWho) * 0.55 : mat == 3.0 ? mix(vec3(0.055), uC * 0.06, 0.4) : mat == 7.0 ? vec3(0.05) : mat == 15.0 ? vec3(0.005) : mat == 2.0 ? vec3(0.007) : mat == 4.0 ? vec3(0.008) : mat > 8.5 && mat < 13.5 ? worn(mat, vWho) * 0.6 : lead ? vec3(0.0085, 0.008, 0.0105) : vec3(0.012, 0.012, 0.016);
    float gloss = mat == 14.0 ? 0.28 : mat == 7.0 ? 1.6 : mat < 0.5 ? 0.5 : mat == 11.0 ? 1.5 : 0.07;
    float back = pow(abs(1.0 - max(0.0, dot(n, v))), 2.2), open = vAo * (0.35 + 0.65 * vAo);
    vec3 up = normalize(vec3(0.0, 1.0, -0.9)), side = normalize(vec3(sin(vWho * 2.0) * 0.8, 0.5, 0.6)), front = normalize(vec3(0.2, 0.75, 0.8));
    float key = max(0.0, dot(n, front)) * (1.0 - uFlood * 0.9);
    vec3 lamp = mix(vec3(0.85, 0.88, 1.0), uC, 0.2);
    vec3 c = cloth * (0.25 + key * 3.4 * lamp * (lead ? mix(1.0, 1.4, uSolo) : mix(0.55, 0.05, uSolo))) * open;
    c += cloth * max(0.0, dot(n, side)) * uA * 7.0 * (1.0 - uSolo * 0.7) * open;
    c += lamp * pow(max(0.0, dot(n, normalize(front + v))), 38.0) * gloss * 0.22 * (1.0 - uFlood * 0.9) * (lead ? 1.0 : 1.0 - uSolo * 0.9) * vAo;
    c += mix(uA, uB, 0.5 + 0.5 * n.x) * back * smoothstep(-0.3, 0.6, dot(n, up) + 0.3) * (0.42 + uKick * 0.4 + uFlood * 0.9) * mix(1.0, lead ? 0.8 : 0.1, uSolo) * vAo;
    if (visor) c = uC * (0.45 + uKick * 1.1) * (lead ? 1.0 : 0.6);               // a strip of light instead of a face
    if (trim) c += (uC * 0.34 + 0.02) * (0.25 + key + uKick * 0.7) * (lead ? 1.0 : 0.7);
    c += vec3(1.0, 0.42, 0.12) * (back * 0.8 + 0.10 * max(0.0, 0.5 - n.y)) * uHeat * 0.5 + vec3(0.8, 0.85, 1.0) * (key + back) * uStrobe * 0.35 + vec3(0.55, 0.2, 1.0) * max(0.0, n.y) * uNova * 0.7;
    if (mat == 9.0) c += vec3(1.0, 0.30, 0.05) * smoothstep(0.016, 0.004, distance(vL, EMBER)) * (1.6 + sin(uT * 5.0));
    gl_FragColor = vec4(c * uLevel, 1.0);
  }`;

/** One person: what they are doing, what they were doing, and how far they have run. */
class Actor {
  clip = "still"; private was = "still"; private mix = 1; private far = 0;
  x = 0; y = 0; z = 0; face = 0; size = 0; tip = 0; u = 0; hold = -1;
  constructor(readonly kind: string, readonly who: number, readonly role: Role) {}
  /** Change what they're doing: they get there in about a third of a second. */
  play(clip: string): void { if (clip === this.clip) return; this.was = this.clip; this.clip = clip; this.mix = 0; }
  ran(metres: number): void { this.far += metres; }
  step(dt: number, snap: boolean): void { this.mix = snap ? 1 : Math.min(1, this.mix + dt / 0.3); if (this.mix > 0.5) this.hold = HOLD[this.clip] ?? -1; }
  private row(p: People, clip: string, beat: number): number {
    const m = p.moves[clip] ?? p.moves.still;
    return m.travel ? rowAt(m, (this.far / (m.travel * SIZE)) * m.beats) : rowAt(m, beat, this.u);
  }
  write(p: People, beat: number, at: Float32Array, body: Float32Array, move: Float32Array, i: number): void {
    const o = i * 4, k = this.mix * this.mix * (3 - 2 * this.mix);
    at[o] = this.x; at[o + 1] = this.y; at[o + 2] = this.z; at[o + 3] = this.face; body[o] = this.size; body[o + 1] = this.tip; body[o + 2] = this.who; body[o + 3] = this.role;
    move[o] = this.row(p, this.clip, beat); move[o + 1] = k < 1 ? this.row(p, this.was, beat) : move[o]; move[o + 2] = k; move[o + 3] = this.hold;
  }
  /** Where a point of the resting body is right now, in the world. */
  point(p: People, beat: number, bone: string, rest: [number, number, number]): THREE.Vector3 {
    const [x, y, z] = p.point(this.row(p, this.clip, beat), bone, rest), c = Math.cos(this.face), s = Math.sin(this.face);
    return new THREE.Vector3(this.x + (c * x + s * z) * this.size, this.y + y * this.size, this.z + (-s * x + c * z) * this.size);
  }
}

interface Troupe { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; all: Actor[]; at: THREE.InstancedBufferAttribute; body: THREE.InstancedBufferAttribute; move: THREE.InstancedBufferAttribute }
interface Act { move: string; until: number; x: number; z: number; face: number; from: number }
const GUESTS = 24;

export class Company {
  readonly group = new THREE.Group();
  /** Where the performer is standing, for the lights and cameras. */
  readonly hero = { x: MARK.x as number, y: 2.2, z: MARK.z as number, face: 0 };
  /** Metres the performer's platform is raised, set by the set pieces. */
  lift = 0;
  /** 0..1 how far the giant has risen behind the stage. */
  giant = 0;
  /** A blow landed: on the slab, or on their own head. */
  onBlow: ((where: "wall" | "head") => void) | null = null;
  private people: People | null = null; private troupes: Troupe[] = []; private mat: THREE.ShaderMaterial; private gone = false; private time = 0; private beat = 0;
  private star = new Actor("artist", 0, Role.Lead); private colossus = new Actor("artist", 0, Role.Giant); private dancers: Actor[]; private guests: Actor[];
  private spots: Spot[]; private from: Spot[]; private heights: number[]; private formation: FormationId = "off"; private moveSince = 0; private shown = 0;
  private doing: Act | null = null; private invasion = -1; private invaders = 0; private seed = 1; private surfing: { seed: number; w: number }[] = []; private diver = -1; private lastBlow = -1;

  constructor(readonly count: number, pal: Palette, private detail: 0 | 1 = 0) {
    this.dancers = Array.from({ length: count }, (_, i) => new Actor(i % 4 < 2 ? "dancer" : "dancer2", i + 1, Role.Dancer));
    this.guests = Array.from({ length: GUESTS }, (_, i) => new Actor(`fan${(i % 6) + 1}`, 40 + i * 3, Role.Guest));
    this.spots = Array.from({ length: count }, (_, i) => place("off", i, count, 0)); this.from = this.spots.map((s) => ({ ...s })); this.heights = this.spots.map((s) => deckAt(s.z));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: {
      uPoses: { value: null }, uFit: { value: new THREE.Vector3() }, uA: { value: pal.a }, uB: { value: pal.b }, uC: { value: pal.c }, uKick: { value: 0 }, uLevel: { value: 1 }, uFlood: { value: 0 }, uHeat: { value: 0 }, uStrobe: { value: 0 }, uT: { value: 0 }, uSolo: { value: 0 }, uNova: { value: 0 },
    } });
    void loadPeople().then((p) => { if (!this.gone) this.arrive(p); }).catch((e: unknown) => console.warn("The people didn't load.", e));
  }

  private arrive(p: People): void {
    this.people = p; this.mat.uniforms.uPoses.value = poseTexture(p); (this.mat.uniforms.uFit.value as THREE.Vector3).copy(fit(p));
    const everyone = [this.star, this.colossus, ...this.dancers, ...this.guests];
    for (const kind of new Set(everyone.map((a) => a.kind))) {
      const all = everyone.filter((a) => a.kind === kind), g = bodyOf(p.meshes[`${kind}.${this.detail}`]), attr = () => new THREE.InstancedBufferAttribute(new Float32Array(all.length * 4), 4).setUsage(THREE.DynamicDrawUsage), t = { all, at: attr(), body: attr(), move: attr() };
      g.setAttribute("aAt", t.at); g.setAttribute("aBody", t.body); g.setAttribute("aMove", t.move);
      const mesh = new THREE.Mesh(g, this.mat); mesh.frustumCulled = false; mesh.layers.enable(1); // the live cameras see the company
      this.group.add(mesh); this.troupes.push({ mesh, ...t });
    }
  }

  /** Change formation: they run there over four beats rather than appear. */
  go(f: FormationId, snap = false): void {
    if (f === this.formation && !snap) return;
    this.from = this.spots.map((s) => ({ ...s })); this.formation = f; this.moveSince = snap ? 99 : 0;
  }
  surf(seed: number): void { if (this.surfing.length < 3) this.surfing.push({ seed, w: 0 }); }
  dive(): void { this.diver = 0; }
  get diving(): number { return this.diver; }
  /** They come over the barrier. */
  invade(seed: number, howMany = 20): void { if (this.invasion >= 0) return; this.invasion = 0; this.seed = seed; this.invaders = Math.min(GUESTS - 4, howMany); }
  get invaded(): number { return this.invasion; }
  /** The performer drops everything to go and do this, for so many beats from when they get there. */
  act(move: string, beats: number, at: { x: number; z: number; face: number } = { x: this.hero.x, z: this.hero.z, face: 0 }): void { this.doing = { move, until: beats, from: -1, x: at.x, z: at.z, face: at.face }; }
  /** What the performer is in the middle of, once they've got there. */
  get acting(): string | null { return this.doing && this.doing.from >= 0 ? this.doing.move : null; }
  /** Where the smoke comes from. */
  ember(): THREE.Vector3 | null { return this.people ? this.star.point(this.people, this.beat, "hand.R", [-0.719, 0.889, 0.065]) : null; }
  mouth(): THREE.Vector3 | null { return this.people ? this.star.point(this.people, this.beat, "head", [0, 1.62, 0.13]) : null; }

  update(o: { dt: number; beat: number; beats: number; kick: number; vocal: number; move: MoveId; heroMove: string; heroAt: { x: number; z: number }; level: number; flood: number; heat: number; strobe: number; solo: number; nova: number; snap: boolean }): void {
    const { beat, dt } = o, u = this.mat.uniforms; this.beat = beat;
    u.uKick.value = o.kick; u.uLevel.value = Math.max(0.03, Math.min(1.25, o.level)); u.uFlood.value = o.flood; u.uHeat.value = o.heat; u.uStrobe.value = o.strobe; u.uNova.value = o.nova; u.uT.value = this.time += dt;
    u.uSolo.value += (o.solo - u.uSolo.value) * (1 - Math.exp(-dt / 0.2));

    // --- the performer: walks between marks, runs if it's far, always at a person's pace unless we've just jumped in the song
    if (o.snap) this.doing = null;
    const h = this.hero, s = this.star, act = this.doing, goal = act ?? o.heroAt, dx = goal.x - h.x, dz = goal.z - h.z, d = Math.hypot(dx, dz), speed = d > 3.2 || act ? 5.2 : 2.3, pace = o.snap ? d : Math.min(d, dt * speed);
    if (d > 0.01) { h.x += (dx / d) * pace; h.z += (dz / d) * pace; }
    const walking = d > 0.25 && !o.snap;
    h.y = deckAt(h.z) + (Math.abs(h.z - MARK.z) < 2.4 && Math.abs(h.x) < 2.6 ? this.lift : 0);
    if (act && !walking) { if (act.from < 0) act.from = beat; if (beat - act.from >= act.until || beat < act.from) this.doing = null; }
    const turnTo = walking ? Math.atan2(dx, dz) : act ? act.face : Math.sin(beat * 0.1) * 0.35; h.face += Math.atan2(Math.sin(turnTo - h.face), Math.cos(turnTo - h.face)) * (1 - Math.exp(-dt / (walking ? 0.1 : 0.2)));
    s.play(walking ? (speed > 4 ? "a.run" : "a.walk") : act ? act.move : o.heroMove); if (walking) s.ran(pace);
    s.x = h.x; s.y = h.y; s.z = h.z; s.face = h.face; s.size = SIZE; s.step(dt, o.snap);
    const hit = Math.floor(beat + 0.04);
    if (hit !== this.lastBlow) { this.lastBlow = hit; if (!walking && (s.clip === "a.wall" || s.clip === "a.fists")) this.onBlow?.(s.clip === "a.wall" ? "wall" : "head"); }

    // --- the giant, behind the doors
    const up = this.giant * this.giant * (3 - 2 * this.giant), G = this.colossus;
    G.play(walking ? "a.spread" : s.clip); G.x = 0; G.y = -36 + up * 34; G.z = -29; G.face = h.face * 0.4; G.size = this.giant > 0.01 ? 17.5 : 0; G.step(dt, o.snap); G.hold = s.hold;

    // --- the dancers
    this.moveSince += o.beats;
    const k = Math.min(1, this.moveSince / 4), e = k * k * (3 - 2 * k), off = this.formation === "off";
    this.shown += ((off ? 0 : 1) - this.shown) * (1 - Math.exp(-dt / (off ? 0.8 : 0.15)));
    this.dancers.forEach((a, i) => {
      const to = place(this.formation, i, this.count, beat), f = this.from[i], p = this.spots[i], x0 = p.x, z0 = p.z;
      p.x = f.x + (to.x - f.x) * e; p.z = f.z + (to.z - f.z) * e;
      const gone = Math.hypot(p.x - x0, p.z - z0), moving = k < 0.96 && Math.hypot(to.x - f.x, to.z - f.z) > 0.8;
      const want = moving && gone > 1e-4 ? Math.atan2(p.x - x0, p.z - z0) : to.face; p.face += Math.atan2(Math.sin(want - p.face), Math.cos(want - p.face)) * (o.snap ? 1 : 1 - Math.exp(-dt / 0.13));
      this.heights[i] += (deckAt(p.z) - this.heights[i]) * (1 - Math.exp(-dt / 0.12));
      a.play(moving ? "run" : o.move); a.ran(gone); a.x = p.x; a.y = this.heights[i]; a.z = p.z; a.face = p.face; a.size = this.shown > 0.03 ? SIZE * (0.94 + (i % 3) * 0.02) : 0; a.step(dt, o.snap);
    });

    // --- the ones who aren't supposed to be here: twenty for the stage, three over the top of the crowd, one off the end of the runway
    if (this.invasion >= 0 && (this.invasion += dt) > INVASION) this.invasion = -1;
    this.surfing = this.surfing.filter((x) => (x.w += dt / 9) < 1);
    if (this.diver >= 0 && (this.diver += dt / 6.2) >= 1) this.diver = -1;
    this.guests.forEach((a, i) => {
      const last = GUESTS - 1, n = i - (GUESTS - 4), w = this.surfing[n]; let g: Guest | null = null;
      if (i === last) g = this.diver >= 0 ? dive(this.diver) : null; else if (n >= 0) g = w ? surfer(w.seed + n, w.w) : null; else if (this.invasion >= 0 && i < this.invaders) g = invader(i, this.seed, this.invasion);
      if (!g) { a.size = 0; return; }
      const fresh = a.size === 0; if (g.clip === "run" && !fresh) a.ran(Math.hypot(g.x - a.x, g.z - a.z));
      a.play(g.clip); a.x = g.x; a.y = g.y + (g.tip ? Math.sin(beat * Math.PI) * 0.06 : 0); a.z = g.z; a.tip = g.tip; a.u = g.u; a.size = Math.max(0.001, g.size) * (i === last ? 1.1 : 1.02);
      a.face = fresh ? g.face : a.face + Math.atan2(Math.sin(g.face - a.face), Math.cos(g.face - a.face)) * (1 - Math.exp(-dt / 0.1)); a.step(dt, fresh || o.snap);
    });

    if (!this.people) return;
    for (const t of this.troupes) {
      let n = 0;
      t.all.forEach((a) => { if (a.size > 0.002) a.write(this.people!, beat + (a.role === Role.Dancer && (a.clip === "wave" || a.clip === "circle") ? a.who * 0.25 : 0), t.at.array as Float32Array, t.body.array as Float32Array, t.move.array as Float32Array, n++); });
      t.mesh.geometry.instanceCount = n; t.mesh.visible = n > 0; t.at.needsUpdate = t.body.needsUpdate = t.move.needsUpdate = true;
    }
  }
  dispose(): void { this.gone = true; this.troupes.forEach((t) => t.mesh.geometry.dispose()); this.mat.dispose(); }
}
