/**
 * The crowd. Every person is one instance of a small body (head, torso, arms with elbows, legs) and
 * all the moving happens on the graphics card: jumping, pumping fists, crouching, holding phones up,
 * opening the pit, and stepping aside for you. The CPU only sets a handful of numbers a frame.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { blocked, FIELD, PIT } from "./body";
import type { Palette } from "./fixtures";

const VERT = /* glsl */ `
  attribute vec4 aWho;   // x, z, phase, height
  attribute vec4 aHow;   // keenness 0..1, lag, build, shirt
  attribute float aPart; // 0 body, 1 left arm, 2 right arm, 3 head, 4 left leg, 5 right leg, 6 hair
  uniform float uTime, uBeat, uEnergy, uKick, uHop, uHands, uCrouch, uLights, uSlow;
  uniform vec4 uPit;     // x, z, radius, how violently it turns
  uniform vec3 uYou;     // x, z, radius of the space around you
  uniform vec3 uPush;    // x, z, seconds since the push
  uniform float uLift;   // hands holding you up
  uniform float uWave;   // metres from the stage a wave of hands has reached
  uniform float uOver;   // metres up to the crowd overhead, upside down (0 = the real one)
  varying vec3 vN; varying vec3 vP; varying float vShirt; varying float vPhone; varying float vHead; varying float vUp; varying float vWrist;

  mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
  vec2 clear(vec2 p, vec2 c, float r) { vec2 d = p - c; float l = max(length(d), 0.02); return c + d / l * sqrt(l * l + r * r); }

  void main() {
    float keen = aHow.x, lag = aHow.y, h = aWho.w, ph = aWho.z;
    vec2 at = aWho.xy;
    vec2 home = at;

    // The pit: a hole the crowd backs away from, the rim churning round it.
    float toPit = distance(at, uPit.xy);
    float near = 1.0 - smoothstep(uPit.z * 1.4, uPit.z * 3.2, toPit);
    vec2 opened = clear(at, uPit.xy, uPit.z);
    float turn = uPit.w * near * sin(uTime * 0.9 + toPit) * 0.12;
    opened = uPit.xy + rot(turn) * (opened - uPit.xy);
    at = mix(at, opened, near);
    // A push runs through them like a wave.
    vec2 fromPush = at - uPush.xy;
    float ring = length(fromPush) - uPush.z * 9.0;
    float shoved = exp(-ring * ring * 0.8) * exp(-uPush.z * 2.2);
    at += normalize(fromPush + 0.001) * shoved * 0.9;
    // They make room for you.
    float toYou = distance(at, uYou.xy);
    at = mix(at, clear(at, uYou.xy, uYou.z), 1.0 - smoothstep(uYou.z * 2.0, uYou.z * 4.5, toYou));

    float beat = fract(uBeat - lag + 1.0);
    float bob = pow(max(0.0, sin(beat * 3.14159)), 2.0) * (0.03 + uEnergy * 0.1);
    float roll = fract(uBeat - home.y * 0.006 - lag * 0.6 + 2.0);  // the jump rolls back from the stage
    float hop = uHop * step(0.15, keen) * pow(max(0.0, sin(roll * 3.14159)), 1.4) * (0.22 + keen * 0.42);
    float low = uCrouch * (0.55 + keen * 0.35);
    bool up = keen < uHands;
    float raise = up ? 1.0 : 0.0;
    float phone = step(0.55, fract(ph * 7.31)) * uLights;
    float lift = uLift * (1.0 - smoothstep(1.2, 3.0, toYou));
    raise = max(raise, smoothstep(6.0, 1.0, abs(home.y - uWave)));
    raise = max(raise, max(phone * step(aPart, 1.5), lift));

    vec3 p = position, n = normal;
    float side = aPart == 1.0 ? -1.0 : 1.0;
    if (aPart == 1.0 || aPart == 2.0) {
      vec3 shoulder = vec3(side * 0.2, 1.42, 0.0);
      p -= shoulder;
      float down = clamp(-p.y / 0.62, 0.0, 1.0);      // 0 at the shoulder, 1 at the hand
      float pump = sin(beat * 6.28318) * 0.4 * uEnergy * (1.0 - phone) * (1.0 - lift);
      // elbow first, then the whole arm from the shoulder
      float bend = mix(0.35, up ? 0.35 + pump * 1.2 : 0.35, raise) * smoothstep(0.42, 0.62, down);
      p.yz = rot(-bend) * (p.yz + vec2(0.3 * step(0.42, down), 0.0)) - vec2(0.3 * step(0.42, down), 0.0);
      float ang = mix(0.12 + 0.1 * sin(ph), 2.62 + pump * 0.35 + 0.2 * sin(ph * 3.0), raise);
      p.yz = rot(ang) * p.yz; n.yz = rot(ang) * n.yz;
      p.xy = rot(side * mix(0.1, -0.22 + 0.16 * sin(uTime * 1.6 + ph), raise)) * p.xy;
      p += shoulder;
    }
    bool hair = aPart > 5.5;
    if (hair) {                                       // cropped, short, big, or down their back
      float style = fract(ph * 3.7);
      vec3 q = p - vec3(0.0, 1.62, 0.0);
      q *= style < 0.18 ? 0.93 : style < 0.55 ? 1.0 : style < 0.75 ? 1.24 : 1.06;
      float back = smoothstep(0.0, 0.08, q.z) * smoothstep(0.06, -0.04, q.y);
      if (style > 0.75) { q.y -= back * 0.24; q.z += back * 0.015; }
      p = q + vec3(0.0, 1.62, 0.0);
    }
    if (aPart == 3.0 || hair) {                       // heads nod
      float nod = (0.12 + uKick * 0.25) * pow(max(0.0, sin(beat * 3.14159)), 2.0) * uEnergy;
      p -= vec3(0.0, 1.5, 0.0); p.yz = rot(nod) * p.yz; p += vec3(0.0, 1.5, 0.0);
    }
    if (aPart >= 4.0 && !hair) {                               // knees tuck in the air
      float tuck = hop * 0.9 + low * 0.5;
      float s = aPart == 4.0 ? 1.0 : -1.0;
      p.z -= tuck * (0.9 - p.y) * 0.45 * (0.6 + 0.4 * s * sin(ph));
      p.y += tuck * (0.9 - p.y) * 0.35;
    }
    p.y *= 1.0 - low * 0.42;
    p.z -= low * p.y * 0.28;
    float leanBy = sin(uTime * 1.1 + ph) * 0.05 * uEnergy + shoved * 0.5 + near * uPit.w * 0.12;
    p.xy = rot(leanBy) * p.xy;
    p.xz *= aHow.z;
    // Face the stage, each a bit their own way; near an open pit, face the pit.
    float face = sin(ph * 5.0) * 0.35 + at.x * 0.012 + sin(uTime * 0.6 + ph) * 0.1;
    vec2 toC = uPit.xy - at;
    face = mix(face, atan(-toC.x, -toC.y), near * smoothstep(0.5, 2.0, uPit.z));
    p.xz = rot(-face) * p.xz; n.xz = rot(-face) * n.xz;

    p *= h;
    p.y += (bob * (1.0 - uCrouch) + hop) * uSlow;
    vec3 w = p + vec3(at.x, 0.0, at.y);
    vN = n; vP = w; vShirt = aHow.w; vHead = hair ? 2.0 : aPart == 3.0 ? 1.0 : 0.0; vUp = position.y;
    vPhone = phone * step(0.5, aPart) * step(aPart, 1.5) * step(position.y, 0.83);
    vWrist = step(1.5, aPart) * step(aPart, 2.5) * step(0.85, position.y) * step(position.y, 1.0);
    if (uOver > 0.0) w.y = uOver - w.y;   // lit as if they were standing here with you
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`;

const FRAG = /* glsl */ `
  uniform vec3 uA, uB, uC, uFog; uniform float uFogDensity, uGlow, uFlood, uHeat, uStrobe;
  varying vec3 vN; varying vec3 vP; varying float vShirt; varying float vPhone; varying float vHead; varying float vUp; varying float vWrist;
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
    // cloth and skin are dark at night; what you see is the stage light catching edges
    vec3 cloth = 0.5 + 0.5 * cos(6.28318 * (vec3(vShirt) + vec3(0.0, 0.33, 0.6)));
    vec3 base = cloth * mix(0.02, 0.1, step(0.55, fract(vShirt * 11.0)));       // most people wear dark
    vec3 skin = mix(vec3(0.07, 0.035, 0.025), vec3(0.22, 0.14, 0.11), fract(vShirt * 5.0));
    if (vHead > 0.5) base = skin;
    if (vHead > 1.5) base = mix(vec3(0.008), vec3(0.07, 0.035, 0.015), pow(abs(fract(vShirt * 23.0)), 3.0));
    if (vUp < 1.0 && vHead < 0.5) base *= 0.5;
    base *= 0.35 + 0.65 * smoothstep(0.0, 1.5, vUp);
    vec3 toStage = normalize(vec3(-vP.x * 0.6, 9.0, -vP.z));
    float lit = max(0.0, dot(n, toStage));
    float rim = pow(abs(1.0 - max(0.0, dot(n, v))), 2.6) * smoothstep(-0.2, 0.7, dot(-v, toStage) + 0.55);
    float fall = 26.0 / (20.0 + vP.z);
    vec3 wash = mix(uA, uB, 0.5 + 0.5 * sin(vP.x * 0.09 + vP.z * 0.05));
    vec3 c = base * (0.3 + lit * wash * 2.1 * uGlow * fall);
    c += wash * rim * (0.6 * uGlow * fall + uFlood * 0.95) * smoothstep(0.35, 1.2, vP.y);
    c += vec3(1.0, 0.42, 0.12) * lit * uHeat * fall * 0.6 + vec3(0.8, 0.85, 1.0) * (lit * 0.35 + rim) * uStrobe * 0.5;
    c *= 1.0 - uFlood * 0.55 * (1.0 - rim);
    // everybody has the wristband
    float weave = step(0.856, vUp) * step(vUp, 0.888) * step(0.99, vWrist);
    c = mix(c, mix(uC, uB, step(0.5, fract(vUp * 95.0))) * (0.5 + 0.7 * uGlow), weave);
    c = mix(c, vec3(1.0, 0.96, 0.86) * 1.6, smoothstep(0.5, 1.0, vPhone));
    float d = length(cameraPosition - vP);
    // nobody's back fills the whole screen
    float fogF = 1.0 - exp(-d * d * uFogDensity * uFogDensity);
    gl_FragColor = vec4(mix(c, uFog + wash * 0.03 * uGlow, fogF), 1.0);
  }`;

/** Tag every vertex of a part so the shader knows which joint it hangs from. */
function part(g: THREE.BufferGeometry, id: number): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  g.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(n).fill(id), 1));
  g.deleteAttribute("uv");
  return g.index ? g.toNonIndexed() : g;
}

/** One person, 1.75 m, facing the stage (−z). `d` is how round they are: 1 far away, 2 close up. */
function person(d: 1 | 2): THREE.BufferGeometry {
  const seg = d === 2 ? 10 : 5;
  const parts: THREE.BufferGeometry[] = [];
  // hips, waist, chest, shoulders, collar
  const shape = [[0.02, 0.74], [0.15, 0.78], [0.165, 0.9], [0.148, 1.04], [0.17, 1.2], [0.185, 1.33], [0.165, 1.41], [0.09, 1.465], [0.05, 1.49]];
  const torso = new THREE.LatheGeometry(shape.map(([r, y]) => new THREE.Vector2(r, y)), d === 2 ? 14 : 6);
  torso.scale(1.22, 1, 0.7);
  parts.push(part(torso, 0));
  const neck = new THREE.CylinderGeometry(0.05, 0.066, 0.14, seg, 1, true);
  neck.translate(0, 1.5, 0.01);
  const head = new THREE.SphereGeometry(0.1, d === 2 ? 14 : 6, d === 2 ? 10 : 5);
  head.scale(0.88, 1.2, 1); head.translate(0, 1.63, 0);
  parts.push(part(neck, 3), part(head, 3));
  const hair = new THREE.SphereGeometry(0.11, d === 2 ? 16 : 6, d === 2 ? 9 : 4, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hair.scale(0.92, 1.16, 1.04); hair.rotateX(0.6); hair.translate(0, 1.64, 0.008);
  parts.push(part(hair, 6));
  for (const side of [-1, 1]) {
    // The arm hangs straight down from the shoulder; the shader bends it. It narrows to the wrist.
    const id = side < 0 ? 1 : 2, x = side * 0.215;
    const arm = new THREE.CylinderGeometry(0.056, 0.031, 0.58, d === 2 ? 8 : 4, d === 2 ? 7 : 2, true);
    arm.translate(x, 1.13, 0);
    parts.push(part(arm, id));
    const cap_ = new THREE.SphereGeometry(0.06, d === 2 ? 8 : 4, d === 2 ? 6 : 2);
    cap_.translate(x, 1.415, 0);
    const palm = new THREE.SphereGeometry(0.045, d === 2 ? 8 : 4, d === 2 ? 6 : 3);
    palm.scale(0.95, 1.25, 0.5); palm.translate(x, 0.805, 0);
    parts.push(part(cap_, id), part(palm, id));
    if (d === 2) {
      for (let f = 0; f < 5; f++) {
        const thumb = f === 4, long = thumb ? 0.05 : 0.066 - Math.abs(f - 1.3) * 0.008;
        const finger = new THREE.CylinderGeometry(0.0095, 0.0075, long, 5, 1);
        finger.translate(0, -long / 2, 0);
        finger.rotateZ(thumb ? -side * 0.95 : (f - 1.5) * 0.17);
        finger.translate(x + (thumb ? -side * 0.034 : (f - 1.5) * 0.021), thumb ? 0.81 : 0.768, 0);
        parts.push(part(finger, id));
      }
    }
    const leg = new THREE.CylinderGeometry(0.085, 0.05, 0.84, seg, d === 2 ? 5 : 2, true);
    leg.translate(side * 0.1, 0.42, 0);
    parts.push(part(leg, side < 0 ? 4 : 5));
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((x) => x.dispose());
  return g;
}

export class Crowd {
  readonly group = new THREE.Group();
  readonly mat: THREE.ShaderMaterial;
  /** 0..1 how much of the crowd has its hands up. */
  handsUp = 0;
  lightsOn = 0;
  /** 0..1 everyone gets down low, the last bar before a drop. */
  crouch = 0;
  /** Metres of open floor in the middle of the pit, and how violently its rim turns. */
  pit = 0;
  churn = 0;
  /** A wave of hands, by how far from the stage it is (metres). −99 = none. */
  wave = -99;
  private push = 9;

  constructor(readonly count: number, pal: Palette, fog: THREE.FogExp2) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 }, uBeat: { value: 0 }, uEnergy: { value: 0 }, uKick: { value: 0 }, uHop: { value: 0 }, uHands: { value: 0 },
        uCrouch: { value: 0 }, uLights: { value: 0 }, uSlow: { value: 1 }, uLift: { value: 0 },
        uPit: { value: new THREE.Vector4(PIT.x, PIT.z - 5, 0, 0) }, uYou: { value: new THREE.Vector3(0, -99, 0.1) }, uPush: { value: new THREE.Vector3(0, 0, 9) }, uOver: { value: 0 }, uWave: { value: -99 },
        uA: { value: pal.a }, uB: { value: pal.b }, uC: { value: pal.c }, uFog: { value: fog.color }, uFogDensity: { value: fog.density },
        uGlow: { value: 1 }, uFlood: { value: 0 }, uHeat: { value: 0 }, uStrobe: { value: 0 },
      },
    });
    // The rows around where you stand are close-up people; the rest of the field can be simple.
    const close: number[][] = [], far: number[][] = [];
    const taken = new Set<string>();
    const stand = (x: number, z: number, into: number[][], gap: number) => {
      if (Math.abs(x) < FIELD.halfWidth && z < FIELD.endZ && blocked(x, z)) return;
      const cell = `${Math.round(x / gap)},${Math.round(z / (gap * 1.15))}`; // nobody stands inside anybody
      if (taken.has(cell)) return;
      taken.add(cell);
      into.push([x, z, Math.random() * 40, 0.92 + Math.random() * 0.18, Math.random(), Math.random() * 0.16, 0.9 + Math.random() * 0.28, Math.random()]);
    };
    // shoulder to shoulder around the pit
    const closeMax = Math.min(520, Math.round(count * 0.16));
    const near = Math.min(11, Math.sqrt(closeMax * 0.72 / Math.PI)); // fewer people stand closer, so it's still packed
    for (let i = 0; close.length < closeMax && i < 9000; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * near;
      stand(PIT.x + Math.cos(a) * r, PIT.z - 3 + Math.sin(a) * r, close, 0.56);
    }
    for (let i = 0; close.length + far.length < count && i < count * 14; i++) {
      const z = FIELD.stageZ + 0.6 + Math.pow(Math.random(), 1.7) * (FIELD.endZ + 14 - FIELD.stageZ);
      const x = (Math.random() * 2 - 1) * Math.min(44, 13 + z * 0.5);
      if (Math.hypot(x - PIT.x, z - PIT.z + 3) > near - 0.4) stand(x, z, far, 0.58);
    }
    for (const [people, detail] of [[close, 2], [far, 1]] as const) this.group.add(this.mesh(people, detail));
  }

  private mesh(people: readonly number[][], detail: 1 | 2): THREE.Mesh {
    const src = person(detail);
    const g = new THREE.InstancedBufferGeometry();
    for (const name of ["position", "normal", "aPart"]) g.setAttribute(name, src.getAttribute(name));
    const who = new Float32Array(people.length * 4), how = new Float32Array(people.length * 4);
    people.forEach((p, i) => { who.set(p.slice(0, 4), i * 4); how.set(p.slice(4), i * 4); });
    g.setAttribute("aWho", new THREE.InstancedBufferAttribute(who, 4));
    g.setAttribute("aHow", new THREE.InstancedBufferAttribute(how, 4));
    g.instanceCount = people.length;
    const m = new THREE.Mesh(g, this.mat);
    m.frustumCulled = false;
    return m;
  }

  /** The same field again, hanging upside down over everybody. Shares every number with the real one. */
  overhead(): THREE.Group {
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { ...this.mat.uniforms, uOver: { value: 34 } } });
    const g = new THREE.Group(), far = this.group.children[1] as THREE.Mesh;
    const m = new THREE.Mesh(far.geometry, mat);
    m.frustumCulled = false;
    g.add(m);
    return g;
  }

  /** You shove: everyone near gives, then comes back. */
  shove(x: number, z: number): void {
    (this.mat.uniforms.uPush.value as THREE.Vector3).set(x, z, 0);
    this.push = 0;
  }

  /** Where you are, how much room they give you, and whether they're holding you up. null = you're not in the crowd. */
  you(at: { x: number; z: number; room: number; lift: number } | null): void {
    const u = this.mat.uniforms;
    if (at) (u.uYou.value as THREE.Vector3).set(at.x, at.z, at.room); else (u.uYou.value as THREE.Vector3).set(0, -99, 0.1);
    u.uLift.value = at?.lift ?? 0;
  }

  update(o: { t: number; dt: number; beatPhase: number; energy: number; kick: number; hop: number; slow: number; glow: number; flood: number; heat: number; strobe: number; fog: number }): void {
    const u = this.mat.uniforms;
    u.uTime.value = o.t; u.uBeat.value = o.beatPhase; u.uEnergy.value = o.energy; u.uKick.value = o.kick;
    u.uHop.value += (o.hop - u.uHop.value) * (1 - Math.exp(-o.dt / 0.12));
    u.uHands.value += (this.handsUp - u.uHands.value) * (1 - Math.exp(-o.dt / 0.18));
    u.uCrouch.value = this.crouch; u.uLights.value = this.lightsOn; u.uSlow.value = o.slow; u.uWave.value = this.wave;
    const pit = u.uPit.value as THREE.Vector4;
    pit.z += (this.pit - pit.z) * (1 - Math.exp(-o.dt / (this.pit > pit.z ? 1.1 : 0.12))); // opens slowly, shuts all at once
    pit.w += (this.churn - pit.w) * (1 - Math.exp(-o.dt / 0.5));
    this.push += o.dt;
    (u.uPush.value as THREE.Vector3).z = Math.min(9, this.push);
    u.uGlow.value = o.glow; u.uFlood.value = o.flood; u.uHeat.value = o.heat; u.uStrobe.value = o.strobe; u.uFogDensity.value = o.fog;
  }
}
