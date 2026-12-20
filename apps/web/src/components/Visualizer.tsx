import { useEffect, useRef } from "react";
import * as THREE from "three";
import { getAnalyser } from "../player/engine";

/**
 * A psychedelic, music-reactive field: a kaleidoscopic, domain-warped plasma that
 * flows with the song. Bass pushes the warp and opens rings, treble adds shimmer,
 * each kick flares the light, and the whole thing is painted in the album's colours
 * (--tint / --tint-2 / --tint-3). One full-screen fragment shader, lazy-loaded with
 * three.js — only downloaded when someone opens the visualiser.
 */

const VERT = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform vec2 uRes;
  uniform float uTime, uBass, uMid, uTreble, uBeat, uEnergy;
  uniform vec3 uA, uB, uC; // deep base, main tint, accent

  float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p){
    float v = 0.0, amp = 0.5;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) { v += amp * noise(p); p = m * p; amp *= 0.5; }
    return v;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
    float r = length(uv);
    float ang = atan(uv.y, uv.x);

    // kaleidoscope fold (6-way), slowly turning
    float seg = 6.0;
    float a2 = ang + uTime * 0.05;
    float k = mod(a2, 6.28318 / seg);
    k = abs(k - 3.14159 / seg);
    vec2 ku = vec2(cos(k), sin(k)) * r;

    // never fully still or black, even in a quiet intro
    float pulse = 0.5 + 0.5 * sin(uTime * 0.7);
    float life = max(uEnergy, 0.22 + pulse * 0.1);

    float t = uTime * (0.07 + life * 0.12);
    vec2 p = ku * 2.8;

    // domain warp — bass deepens it
    vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, -t)));
    vec2 w = p + (0.55 + uBass * 1.3) * q;
    float n = fbm(w * 1.3 + vec2(-t * 1.4, t));

    // rings breathing out from the centre on the bass (a gentle accent, not the whole image)
    float rings = 0.5 + 0.5 * sin(r * 14.0 - uTime * 1.6 - uBass * 9.0);
    float veins = fbm(w * 2.4 - vec2(t * 2.0, -t));
    float m = n + rings * 0.14 + veins * 0.3 + uBass * 0.3;

    // a flowing cyclic palette (deep → tint → accent → deep) so the fractal reads as
    // colour bands rather than flooding one hue; louder music adds more bands.
    vec3 base = mix(uA, uB, 0.16);
    float phase = fract(m * 0.85 + t * 0.2) * (2.2 + life * 1.8);
    float frac = fract(phase);
    vec3 col;
    if (phase < 1.0) col = mix(base, uB, frac);
    else if (phase < 2.0) col = mix(uB, uC, frac);
    else col = mix(uC, base, frac);

    // lift with energy (never below a visible floor), flare on each kick
    col *= 0.95 + life * 0.85;
    col += uBeat * 0.55 * uC;

    // treble shimmer
    float spark = smoothstep(0.82, 1.0, fbm(w * 6.0 + uTime * 1.3));
    col += spark * uTreble * 0.55 * (uB + uC);

    // tight centre glow + vignette
    col += uB * 0.035 / (r * 2.8 + 0.3) * (0.5 + uBass);
    col *= smoothstep(1.5, 0.08, r);

    // make the album colours sing: saturate, lift midtones, keep a soft floor
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma), col, 1.3);
    col = pow(max(col, 0.0), vec3(0.86)) * 1.05;
    col = max(col, base * 0.45 * smoothstep(1.4, 0.3, r));

    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Parse "#rrggbb" or "rgb(r g b)" / "rgb(r,g,b)" into a THREE.Color. */
function readColor(name: string, fallback: string): THREE.Color {
  const raw = getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;
  const c = new THREE.Color();
  const rgb = raw.match(/rgba?\(([^)]+)\)/i);
  if (rgb) {
    const [r, g, b] = rgb[1].split(/[\s,]+/).map(Number);
    c.setRGB((r || 0) / 255, (g || 0) / 255, (b || 0) / 255, THREE.SRGBColorSpace);
  } else {
    try { c.set(raw); } catch { c.set(fallback); }
  }
  return c;
}

export default function Visualizer({ art }: { art: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { analyser, context } = getAnalyser();
    if (context.state === "suspended") void context.resume();
    const bins = new Uint8Array(analyser.frequencyBinCount);

    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    el.appendChild(renderer.domElement);
    renderer.domElement.className = "visualizer";
    const scene = new THREE.Scene();
    const camera = new THREE.Camera();

    const uniforms = {
      uRes: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uBass: { value: 0 }, uMid: { value: 0 }, uTreble: { value: 0 },
      uBeat: { value: 0 }, uEnergy: { value: 0 },
      uA: { value: readColor("--tint-3", "#1e1b28") },
      uB: { value: readColor("--tint", "#4b3f72") },
      uC: { value: readColor("--tint-2", "#ffb45e") },
    };
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    scene.add(quad);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      renderer.setSize(w, h, false);
      const dpr = Math.min(devicePixelRatio, 1.5);
      uniforms.uRes.value.set(w * dpr, h * dpr);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();

    // re-read the album colours when the track (and so --tint) changes, easing toward them
    const targetA = readColor("--tint-3", "#1e1b28");
    const targetB = readColor("--tint", "#4b3f72");
    const targetC = readColor("--tint-2", "#ffb45e");
    const syncColors = () => {
      targetA.copy(readColor("--tint-3", "#1e1b28"));
      targetB.copy(readColor("--tint", "#4b3f72"));
      targetC.copy(readColor("--tint-2", "#ffb45e"));
    };
    const colorTimer = window.setInterval(syncColors, 500);

    let frame = 0;
    let bass = 0, mid = 0, treble = 0, energy = 0, beat = 0, prevBass = 0;
    const start = performance.now();

    const draw = () => {
      frame = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(bins);
      const n = bins.length;
      let b = 0, md = 0, tr = 0;
      for (let i = 2; i < 22; i++) b += bins[i];
      for (let i = 22; i < 90; i++) md += bins[i];
      for (let i = 90; i < Math.min(360, n); i++) tr += bins[i];
      b /= 20 * 255; md /= 68 * 255; tr /= 270 * 255;
      // a loudness reading weighted to where music lives, so it isn't diluted by empty highs
      const all = Math.min(1, b * 0.85 + md * 1.5 + tr * 1.1);

      // smooth: quick to rise, gentle to fall
      bass += (b - bass) * (b > bass ? 0.5 : 0.12);
      mid += (md - mid) * 0.2;
      treble += (tr - treble) * (tr > treble ? 0.5 : 0.2);
      energy += (all - energy) * (all > energy ? 0.25 : 0.08);
      // kick onset → a flare that decays
      const onset = Math.max(0, bass - prevBass);
      prevBass = bass;
      if (onset > 0.04) beat = Math.min(1, beat + onset * 6);
      beat *= 0.90;

      uniforms.uBass.value = bass;
      uniforms.uMid.value = mid;
      uniforms.uTreble.value = treble;
      uniforms.uEnergy.value = energy;
      uniforms.uBeat.value = beat;
      uniforms.uTime.value = reduced ? 0 : (performance.now() - start) / 1000;
      (uniforms.uA.value as THREE.Color).lerp(targetA, 0.05);
      (uniforms.uB.value as THREE.Color).lerp(targetB, 0.05);
      (uniforms.uC.value as THREE.Color).lerp(targetC, 0.05);

      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      clearInterval(colorTimer);
      observer.disconnect();
      quad.geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [art]);

  return <div ref={host} style={{ position: "absolute", inset: 0 }} aria-label="Music visualiser" role="img" />;
}
