/** Drawing the people Blender made: their shapes as geometry, every pose of every move in one texture, and the shader code that bends one to the other. */
import * as THREE from "three";
import type { People, Shape } from "./assets";

/** The table of poses is folded into columns this tall: phones have a limit on how tall a texture can be. */
const TALL = 2048;

/** Skin a point: `posed(row, ...)` for a row that may lie between two poses. JOINTS bones a point (4 close up, 2 far away). */
export const SKIN = /* glsl */ `
  attribute vec4 aBone; attribute vec4 aWeight; attribute vec4 aPaint;
  uniform highp isampler2D uPoses; uniform vec3 uFit; /* metres, metres of shift, bones */
  vec3 turned(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
  void posed(float row, vec3 p, vec3 n, out vec3 P, out vec3 N) {
    int r = int(row); float f = row - float(r); int wide = int(uFit.z) * 2;
    ivec2 a = ivec2((r / ${TALL}) * wide, r % ${TALL}), b = ivec2(((r + 1) / ${TALL}) * wide, (r + 1) % ${TALL});
    P = vec3(0.0); N = vec3(0.0); float sum = 0.0;
    for (int i = 0; i < JOINTS; i++) {
      float w = aWeight[i]; if (w < 0.004) continue; int k = int(aBone[i] + 0.5) * 2; sum += w;
      vec4 q = normalize(mix(vec4(texelFetch(uPoses, a + ivec2(k, 0), 0)), vec4(texelFetch(uPoses, b + ivec2(k, 0), 0)), f));
      vec3 t = mix(vec3(texelFetch(uPoses, a + ivec2(k + 1, 0), 0).xyz), vec3(texelFetch(uPoses, b + ivec2(k + 1, 0), 0).xyz), f) * (uFit.y / 32767.0);
      P += w * (turned(q, p) + t); N += w * turned(q, n);
    }
    P /= sum; N /= sum;
  }
  /* Things in people's hands: only the one they are using. */
  bool dropped(float mat, float hold) { bool thing = mat == 7.0 || (mat > 8.5 && mat < 13.5) || mat == 16.0 || mat > 18.5; return thing && abs(mat - hold) > 0.5; }`;

/** What each material looks like before any light falls on it. */
export const CLOTH = /* glsl */ `
  float rnd(float n) { return fract(sin(n * 91.345) * 47453.5453); }
  vec3 skinTone(float s) { return mix(vec3(0.050, 0.024, 0.016), vec3(0.27, 0.165, 0.12), rnd(s + 3.0)); }
  /* what somebody in the crowd wears: mostly black, some of it not */
  vec3 worn(float mat, float s) {
    vec3 dye = 0.5 + 0.5 * cos(6.28318 * (vec3(rnd(s)) + vec3(0.0, 0.33, 0.6)));
    if (mat < 0.5) return skinTone(s);
    if (mat < 1.5) return rnd(s + 1.0) < 0.52 ? vec3(0.014) + dye * 0.012 : rnd(s + 1.0) < 0.72 ? vec3(0.22, 0.21, 0.20) : dye * 0.16;
    if (mat < 2.5) return rnd(s + 5.0) < 0.6 ? vec3(0.013) : rnd(s + 5.0) < 0.85 ? vec3(0.022, 0.032, 0.062) : vec3(0.09, 0.08, 0.06);
    if (mat < 3.5) return rnd(s + 6.0) < 0.5 ? vec3(0.30) : vec3(0.02);
    if (mat < 4.5) return rnd(s + 7.0) < 0.75 ? vec3(0.010, 0.008, 0.007) : rnd(s + 7.0) < 0.9 ? vec3(0.09, 0.045, 0.02) : dye * 0.25;
    if (mat < 8.5) return dye.zxy * 0.42;
    if (mat < 9.5) return vec3(0.5, 0.46, 0.36);
    if (mat < 10.5) return vec3(0.42, 0.02, 0.02);
    if (mat < 11.5) return vec3(0.03, 0.12, 0.05);
    if (mat < 13.5) return vec3(0.45, 0.5, 0.55);
    if (mat == 19.0) return vec3(0.36, 0.015, 0.012);
    if (mat > 19.5) return 0.10 + 0.42 * dye;
    return vec3(0.012);
  }
  const vec3 FLARE_TIP = vec3(-0.733, 0.892, 0.120);
  const vec3 EMBER = vec3(-0.719, 0.889, 0.065);  /* the lit end of what somebody is smoking, on the resting body */`;

let table: { of: People; tex: THREE.DataTexture } | null = null;
export function poseTexture(p: People): THREE.DataTexture {
  if (table?.of === p) return table.tex;
  const wide = p.bones.length * 2, cols = Math.ceil(p.rows / TALL), data = new Int16Array(wide * cols * TALL * 4);
  for (let r = 0; r < p.rows; r++) data.set(p.poses.subarray(r * wide * 4, (r + 1) * wide * 4), ((r % TALL) * cols + Math.floor(r / TALL)) * wide * 4);
  const tex = new THREE.DataTexture(data, wide * cols, TALL, THREE.RGBAIntegerFormat, THREE.ShortType);
  tex.internalFormat = "RGBA16I"; tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.unpackAlignment = 1; tex.needsUpdate = true;
  table = { of: p, tex }; return tex;
}
export const fit = (p: People): THREE.Vector3 => new THREE.Vector3(p.scale, p.shift, p.bones.length);

/** One body, ready to have a crowd's worth of instances hung on it. */
export function bodyOf(s: Shape): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(s.position, 4, true)); g.setAttribute("normal", new THREE.BufferAttribute(s.normal, 4, true));
  g.setAttribute("aBone", new THREE.BufferAttribute(s.bone, 4)); g.setAttribute("aWeight", new THREE.BufferAttribute(s.weight, 4, true)); g.setAttribute("aPaint", new THREE.BufferAttribute(s.paint, 4));
  g.setIndex(new THREE.BufferAttribute(s.index, 1)); g.instanceCount = 0; return g;
}
