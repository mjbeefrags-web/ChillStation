/** Shader pieces shared by the sky, the water and the screens. All written for Festi. */

export const NOISE = /* glsl */ `
  float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float h3(vec3 p) { return fract(sin(dot(p, vec3(17.1, 113.7, 59.3))) * 43758.5453); }
  mat2 rot2(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * n2(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
  float fbm3(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * n3(p); p = p * 2.02 + 3.7; a *= 0.5; } return v; }
`;

/** Needs NOISE. Coordinates are in units of the hole's own radius. */
export const SPACE = /* glsl */ `
  // rgb: glowing gas. a: how much of what is behind survives.
  vec4 blackHole(vec2 p, float t, vec3 hot, vec3 cool) {
    float r = length(p);
    vec2 q = rot2(0.32) * p;
    float a = atan(q.y, q.x), clear = smoothstep(0.96, 1.02, r);
    float side = 1.0 - 0.6 * clamp(q.x / max(r, 1.0), -1.0, 1.0);          // the half turning toward us is brighter
    vec3 c = vec3(0.0);
    // the far side of the disc, bent up over the top and round underneath
    float h = (r - 1.06) / 0.8;
    float gas = fbm(vec2(a * 2.2 - t * 0.9 / max(r, 0.6), r * 7.0)) ;
    c += mix(cool, hot, exp(-max(h, 0.0) * 1.5)) * smoothstep(0.0, 0.07, h) * exp(-max(h, 0.0) * 2.5) * (0.35 + 1.3 * gas) * side * 1.25;
    // the photon ring
    c += (hot * 0.6 + 0.4) * exp(-pow(abs((r - 1.035) / 0.02), 2.0)) * 1.3;
    // the near side of the disc, passing in front
    vec2 e = vec2(q.x, q.y * 7.0);
    float er = length(e), ea = atan(e.y, e.x);
    float lanes = fbm(vec2(ea * 2.0 - t * 1.6 / pow(max(er, 1.2), 1.5) * 3.0, er * 5.0));
    float disc = smoothstep(1.3, 1.55, er) * exp(-max(er - 1.5, 0.0) * 0.72) * (0.3 + 1.3 * lanes);
    float front = r < 1.0 && q.y > 0.0 ? 0.0 : 1.0;
    c += mix(cool, hot, exp(-max(er - 1.5, 0.0) * 0.6)) * disc * front * side * 1.5;
    return vec4(c, clear * (1.0 - min(0.85, disc * front)));
  }

  // a spiral, face on when tilt is 1
  vec3 spiral(vec2 p, float t, float tilt, vec3 a, vec3 b) {
    p = rot2(0.5) * p; p.y /= tilt;
    float r = length(p), an = atan(p.y, p.x) - t * 0.05;
    if (r > 2.2) return vec3(0.0);
    float w = an * 2.0 + log(r + 0.04) * 4.6;
    float dust = fbm(vec2(cos(an), sin(an)) * r * 6.0 + 3.0);
    float arm = pow(abs(0.5 + 0.5 * cos(w + (dust - 0.5) * 2.2)), 2.4);
    float fall = exp(-r * 2.3);
    vec3 c = mix(a, b, clamp(r * 1.1, 0.0, 1.0)) * arm * fall * (0.5 + 1.4 * dust) * 1.7;
    float spark = step(0.985, h2(floor(p * 90.0))) * arm * fall * 3.0;
    return c + vec3(1.0, 0.9, 0.78) * exp(-r * 9.0) * 1.3 + vec3(1.0, 0.8, 0.95) * spark;
  }

  // u runs 0..1 from the star going up to the shell thinning out
  vec3 supernova(vec2 p, float u, float t) {
    float R = pow(abs(u), 0.42) * 1.15, r0 = length(p);
    vec2 d = p / max(r0, 1e-3);
    float lump = fbm(d * 2.6 + 4.0) - 0.5, r = r0 * (1.0 + lump * 0.55);
    float th = 0.035 + 0.13 * u, shell = exp(-pow(abs((r - R) / th), 2.0));
    float fil = pow(abs(1.0 - abs(fbm(p * (5.0 / (0.25 + R)) + t * 0.05) * 2.0 - 1.0)), 5.0);
    vec3 violet = vec3(0.50, 0.14, 1.0), pink = vec3(1.0, 0.22, 0.72), pale = vec3(0.92, 0.86, 1.0);
    float fade = pow(abs(1.0 - u), 0.8);
    vec3 c = mix(violet, pink, smoothstep(R * 0.4, R, r)) * (shell * (0.7 + 1.6 * fil) + smoothstep(R, 0.0, r) * fil * 0.9) * fade * 1.5;
    c += pale * shell * fil * fade * 0.9;
    float core = exp(-r0 * r0 * mix(60.0, 9.0, smoothstep(0.0, 0.12, u))) * exp(-u * 7.0) * smoothstep(0.0, 0.05, u);
    float rays = pow(abs(0.5 + 0.5 * cos(atan(p.y, p.x) * 6.0)), 18.0) * exp(-r0 * 4.0) * exp(-u * 9.0);
    return c + pale * (core * 2.2 + rays);
  }
`;

/** The whole sky as a function of direction, so the water can mirror it. Needs NOISE and SPACE. */
export const COSMOS = /* glsl */ `
  uniform float uT, uBeatT, uKick, uBass;
  uniform float uStars, uNebula, uGalaxy, uHole, uAurora, uStorm, uEmber, uDawn, uNova, uBolt, uMeteor;
  uniform vec3 uMeteorDir, uTintA, uTintB;
  const vec3 HOLE_AT = vec3(-0.30, 0.47, -0.83);
  const vec3 NOVA_AT = vec3(0.24, 0.60, -0.76);
  const vec3 GALAXY_AT = vec3(0.34, 0.62, -0.71);

  // where a direction lands on the plane facing \`at\`, in radians
  vec2 onto(vec3 d, vec3 at) { vec3 n = normalize(at), r = normalize(cross(vec3(0.0, 1.0, 0.0), n)), u = cross(n, r);
    float c = dot(d, n); return c < 0.05 ? vec2(9.0) : vec2(-dot(d, r), dot(d, u)) / c; }

  float starField(vec3 d) {
    float s = 0.0;
    for (int k = 0; k < 2; k++) {
      float g = k == 0 ? 70.0 : 150.0;
      vec3 q = d * g, i = floor(q), f = fract(q) - 0.5; float h = h3(i + float(k) * 31.0);
      float on = step(k == 0 ? 0.965 : 0.955, h), tw = 0.55 + 0.45 * sin(uT * (0.6 + h * 40.0 - 38.0) + h * 900.0);
      s += on * smoothstep(0.32, 0.0, length(f)) * tw * (k == 0 ? 1.5 : 0.6);
    }
    return s * (0.75 + uKick * 0.6);
  }

  vec3 cosmos(vec3 d) {
    vec3 col = vec3(0.0); float keep = 1.0; vec4 bh = vec4(0.0, 0.0, 0.0, 1.0);
    if (uHole > 0.01) {                                       // gravity bends everything behind it
      float rs = (0.185 + uBass * 0.012) * smoothstep(0.0, 1.0, uHole);
      vec2 p = onto(d, HOLE_AT);
      if (p.x < 8.0) {
        float r = length(p);
        bh = blackHole(p / rs, uT, mix(vec3(1.0, 0.62, 0.3), uTintB, 0.35), mix(vec3(0.7, 0.16, 0.5), uTintA, 0.5));
        bh.rgb *= uHole;
        vec3 n = normalize(HOLE_AT); vec3 away = normalize(d - n * dot(d, n) + 1e-5);
        d = normalize(d - away * min(0.9, rs * rs * 1.7 / max(r, rs * 0.5)));
      }
    }
    float up = clamp(d.y, 0.0, 1.0);
    if (uNebula > 0.01) {
      vec3 q = d * 2.3 + vec3(uT * 0.006, 0.0, uT * 0.004);
      float w = fbm3(q + fbm3(q * 1.7) * 1.5), v = fbm3(q * 2.6 + w * 2.0);
      col += (vec3(0.36, 0.08, 0.85) * pow(abs(w), 3.0) * 2.1 + mix(vec3(0.9, 0.16, 0.6), uTintB, 0.4) * pow(abs(v), 4.2) * 2.6 + uTintA * pow(abs(1.0 - abs(v * 2.0 - 1.0)), 9.0) * 0.4) * uNebula * (0.8 + uBass * 0.35);
      keep *= 1.0 - w * 0.4 * uNebula;
    }
    if (uGalaxy > 0.01) {
      vec2 p = onto(d, GALAXY_AT) / 0.42;
      if (p.x < 8.0) col += spiral(p, uT + uBeatT * 0.35, 0.62, mix(vec3(1.0, 0.85, 0.8), uTintB, 0.3), mix(vec3(0.42, 0.3, 1.0), uTintA, 0.5)) * uGalaxy * (1.1 + uKick * 0.25);
      vec2 e = onto(d, vec3(-0.72, 0.42, -0.55)) / 0.12;
      if (e.x < 8.0) col += spiral(e, uT, 0.35, vec3(1.0, 0.7, 0.8), vec3(0.5, 0.35, 1.0)) * uGalaxy * 0.8;
      vec2 g = onto(d, vec3(0.75, 0.3, 0.6)) / 0.16;
      if (g.x < 8.0) col += spiral(g, -uT, 0.8, vec3(0.8, 0.8, 1.0), vec3(0.3, 0.5, 1.0)) * uGalaxy * 0.7;
    }
    if (uAurora > 0.01) {
      float x = atan(d.x, -d.z) * 3.0; float fold = fbm(vec2(x * 1.3 + uT * 0.05, uT * 0.03)) * 2.0;
      float y = up - 0.22 - 0.16 * fold; float cur = smoothstep(0.0, 0.03, y) * exp(-max(y, 0.0) * 5.5) * (0.35 + 0.9 * n2(vec2(x * 14.0 + fold * 6.0, uT * 0.5)));
      col += mix(mix(vec3(0.1, 1.0, 0.6), uTintA, 0.45), mix(vec3(0.7, 0.2, 1.0), uTintB, 0.4), clamp(y * 3.0, 0.0, 1.0)) * cur * uAurora * (0.8 + uBass * 0.6);
    }
    if (uStorm > 0.01) {
      vec2 q = d.xz / (up + 0.22); float c = fbm(q * 0.8 + vec2(uT * 0.02, uT * 0.035) + fbm(q * 1.6) * 0.8);
      col = mix(col, mix(vec3(0.012, 0.012, 0.02), uTintA * 0.16 + 0.03, pow(abs(c), 1.6)) , uStorm * 0.92);
      col += (uTintB * 0.35 + 0.65) * uBolt * pow(abs(c), 2.5) * exp(-3.0 * length(q - vec2(-0.5, -1.6))) * 2.6 * uStorm;
      keep *= 1.0 - uStorm * 0.95;
    }
    if (uEmber > 0.01) {
      float s = fbm(vec2(atan(d.x, -d.z) * 3.0, up * 5.0 - uT * 0.12));
      col += (vec3(1.0, 0.22, 0.03) * exp(-up * 5.0) * 0.8 + mix(vec3(0.7, 0.05, 0.02), uTintA, 0.3) * pow(abs(s), 2.5) * exp(-up * 2.2) * 1.4) * uEmber * (0.8 + uBass * 0.4);
      keep *= 1.0 - uEmber * 0.55;
    }
    if (uDawn > 0.01) {
      float behind = 0.5 - 0.5 * normalize(vec3(d.x, 0.0, d.z)).z; vec2 sun = onto(d, vec3(0.0, 0.33, -0.94));
      col += (mix(vec3(1.0, 0.47, 0.25), vec3(0.95, 0.35, 0.6), clamp(up * 2.2, 0.0, 1.0)) * exp(-up * 2.4) * (0.25 + 0.75 * behind) * 0.85 + vec3(0.25, 0.3, 0.75) * up * 0.35) * uDawn;
      if (sun.x < 8.0) { float r = length(sun); col += vec3(1.0, 0.85, 0.65) * (smoothstep(0.155, 0.148, r) * 0.9 + exp(-r * 6.0) * 0.5) * uDawn; }
      keep *= 1.0 - uDawn * 0.8;
    }
    if (uStars > 0.01) col += mix(vec3(0.75, 0.75, 1.0), vec3(1.0, 0.8, 0.95), h3(floor(d * 70.0))) * starField(d) * uStars * keep;
    if (uNova > 0.0 && uNova < 1.0) { vec2 p = onto(d, NOVA_AT) / 0.62; if (p.x < 8.0) col += supernova(p, uNova, uT); }
    if (uMeteor > 0.0 && uMeteor < 1.0) {
      vec2 p = onto(d, uMeteorDir); vec2 dir = normalize(vec2(1.0, -0.45)); vec2 q = p - dir * (uMeteor * 1.6 - 0.8);
      float along = -dot(q, dir), off = abs(dot(q, vec2(dir.y, -dir.x)));
      if (p.x < 8.0 && along > 0.0) col += vec3(0.9, 0.95, 1.0) * exp(-along * 7.0) * exp(-off * off * 60000.0 / (1.0 + along * 30.0)) * sin(uMeteor * 3.1416) * 2.0;
    }
    return col * bh.a + bh.rgb;
  }
`;
