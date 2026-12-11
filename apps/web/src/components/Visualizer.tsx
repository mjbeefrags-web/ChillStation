import { useEffect, useRef } from "react";
import * as THREE from "three";
import { getAnalyser } from "../player/engine";

/**
 * A breathing sphere of points that the bass pushes outward, inside a slow ring
 * of particles. The colour follows the album art (--tint). Lazy-loaded: three.js
 * is only downloaded when someone opens the visualiser.
 */
export default function Visualizer({ art }: { art: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const { analyser, context } = getAnalyser();
    if (context.state === "suspended") void context.resume();
    const bins = new Uint8Array(analyser.frequencyBinCount);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    renderer.domElement.className = "visualizer";
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 6.2);

    const tint = new THREE.Color(getComputedStyle(document.body).getPropertyValue("--tint").trim() || "#7a64d8");
    const lamp = new THREE.Color(getComputedStyle(document.body).getPropertyValue("--tint-2").trim() || "#ffb45e");

    // sphere of points
    const base = new THREE.IcosahedronGeometry(1.55, 24);
    const positions = base.getAttribute("position") as THREE.BufferAttribute;
    const original = Float32Array.from(positions.array as Float32Array);
    const count = positions.count;
    const bandOf = new Uint16Array(count);
    for (let i = 0; i < count; i++) {
      const y = original[i * 3 + 1] / 1.55; // -1..1: low notes at the poles, highs at the equator
      bandOf[i] = Math.floor((1 - Math.abs(y)) * 0.55 * bins.length * 0.5);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(original), 3));
    const colors = new Float32Array(count * 3);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const sphere = new THREE.Points(geometry, new THREE.PointsMaterial({
      size: 0.028, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    scene.add(sphere);

    // halo ring
    const ringCount = 900;
    const ringPos = new Float32Array(ringCount * 3);
    const ringSeed = new Float32Array(ringCount);
    for (let i = 0; i < ringCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.5 + Math.random() * 1.2;
      ringPos.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.35, Math.sin(a) * r], i * 3);
      ringSeed[i] = a;
    }
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.BufferAttribute(ringPos, 3));
    const ring = new THREE.Points(ringGeo, new THREE.PointsMaterial({
      size: 0.02, color: tint.clone().lerp(new THREE.Color("#ffffff"), 0.35), transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    ring.rotation.x = 0.42;
    scene.add(ring);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();

    let frame = 0;
    let smoothedBass = 0;
    const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = geometry.getAttribute("color") as THREE.BufferAttribute;
    const tmp = new THREE.Color();
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(bins);
      let bass = 0;
      for (let i = 2; i < 18; i++) bass += bins[i];
      bass /= 16 * 255;
      smoothedBass += (bass - smoothedBass) * 0.18;

      const arr = pos.array as Float32Array;
      const carr = col.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const level = bins[bandOf[i]] / 255;
        const push = 1 + level * 0.34 + smoothedBass * 0.12;
        arr[i * 3] = original[i * 3] * push;
        arr[i * 3 + 1] = original[i * 3 + 1] * push;
        arr[i * 3 + 2] = original[i * 3 + 2] * push;
        tmp.copy(tint).lerp(lamp, Math.min(1, level * 1.25));
        carr[i * 3] = tmp.r; carr[i * 3 + 1] = tmp.g; carr[i * 3 + 2] = tmp.b;
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;

      const speed = reduced ? 0 : 1;
      sphere.rotation.y = t * 0.00012 * speed;
      sphere.rotation.x = Math.sin(t * 0.00008) * 0.25 * speed;
      ring.rotation.y = -t * 0.00005 * speed;
      const scale = 1 + smoothedBass * 0.08;
      ring.scale.set(scale, scale, scale);
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      geometry.dispose(); base.dispose(); ringGeo.dispose();
      (sphere.material as THREE.Material).dispose(); (ring.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [art]);

  return <div ref={host} style={{ position: "absolute", inset: 0 }} aria-label="Music visualiser" role="img" />;
}
