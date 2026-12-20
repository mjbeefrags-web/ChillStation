/**
 * The festival behind the whole app (replaces the CSS aura). One WebGL canvas for both
 * modes: Ambient (behind the UI, dimmed, 30 fps, calm camera) and Full (the full-screen
 * player's Festival view: UI hidden, 60 fps, every effect). Three.js loads lazily.
 */
import { useEffect, useRef, useState } from "react";
import { Aura } from "../components/Aura";
import { palette } from "../lib/tint";
import { usePlayer } from "../player/store";
import { useVibe } from "../player/vibe";
import { resolveQuality, setActiveFestival, useFestival, webglAvailable } from "./prefs";

const canWebGL = typeof document !== "undefined" && webglAvailable();

export function FestivalLayer() {
  const mode = useFestival((s) => s.mode);
  const full = useFestival((s) => s.full);
  const quality = useFestival((s) => s.quality);
  const motion = useVibe((s) => s.motion);
  const enabled = canWebGL && (full || (mode !== "off" && motion !== "off"));

  useEffect(() => {
    const root = document.documentElement;
    if (!enabled) delete root.dataset.festival;
    else root.dataset.festival = full ? "full" : "ambient";
    return () => { delete root.dataset.festival; };
  }, [enabled, full]);

  if (!enabled) return <Aura />;
  return <FestivalCanvas key={quality} />;
}

function FestivalCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let raf = 0;
    let cleanup = () => {};

    void Promise.all([import("./festival"), import("./appSource")]).then(([{ Festival }, { AppSource }]) => {
      if (disposed) return;
      const prefs = useFestival.getState();
      const fest = new Festival(canvas, { quality: resolveQuality(prefs.quality), photosafe: prefs.photosafe, ambient: !prefs.full });
      const source = new AppSource();
      setActiveFestival(fest);

      const applyWorld = () => {
        const { world } = useFestival.getState();
        if (world === "album") fest.setColors(palette());
        else fest.setWorld(world);
      };
      applyWorld();
      fest.setArt(usePlayer.getState().current?.art || null);

      const onPalette = () => { if (useFestival.getState().world === "album") applyWorld(); };
      addEventListener("chill:palette", onPalette);
      const unPlayer = usePlayer.subscribe((s, prev) => { if (s.current?.art !== prev.current?.art) fest.setArt(s.current?.art || null); });
      const unPrefs = useFestival.subscribe((s, prev) => {
        if (s.world !== prev.world) applyWorld();
        if (s.photosafe !== prev.photosafe) fest.photosafe = s.photosafe;
        if (s.full !== prev.full) fest.setAmbient(!s.full);
      });
      const onResize = () => fest.resize();
      addEventListener("resize", onResize);

      let last = performance.now();
      let idleFor = 0;
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        const { full } = useFestival.getState();
        // Hidden tab, or the full-screen player covers us with another view (cover, lyrics, visualiser): rest.
        if (document.hidden || (usePlayer.getState().stage && !full)) { last = now; return; }
        const playing = usePlayer.getState().playing;
        idleFor = playing ? 0 : idleFor + (now - last) / 1000;
        // Behind the app: 30 fps while music plays, 8 fps when it's been paused a while. Full screen: every frame.
        const fps = full ? 120 : idleFor > 20 ? 8 : 30;
        if (now - last < 1000 / fps - 2) return;
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        fest.update(source.update(dt));
      };
      raf = requestAnimationFrame(frame);
      setReady(true);

      cleanup = () => {
        cancelAnimationFrame(raf);
        removeEventListener("chill:palette", onPalette);
        removeEventListener("resize", onResize);
        unPlayer();
        unPrefs();
        source.dispose();
        setActiveFestival(null);
        fest.dispose();
      };
    });

    return () => { disposed = true; cleanup(); };
  }, []);

  return (
    <div className={`festivalLayer ${ready ? "isReady" : ""}`} aria-hidden="true">
      <canvas ref={canvasRef} />
      <div className="festivalScrim" />
    </div>
  );
}
