/**
 * The festival itself, on one WebGL canvas. It exists only while you're inside it (the full-screen player's
 * Festival view); the rest of the time the app sits on the album's colours (Aura) and three.js isn't running.
 */
import { useEffect, useRef, useState } from "react";
import { Aura } from "../components/Aura";
import { palette } from "../lib/tint";
import { usePlayer } from "../player/store";
import type { Ride } from "./festival";
import { newSong, reduced, resolveQuality, setActiveFestival, useFestival, webglAvailable } from "./prefs";
import { seedOf } from "./setlist";
import type { ShowState } from "./types";

const canWebGL = typeof document !== "undefined" && webglAvailable();

// For troubleshooting from the console: what the show thinks the music is doing right now.
let lastState: ShowState | null = null;
export const showNow = (): ShowState | null => lastState;
if (typeof window !== "undefined") {
  (window as unknown as { chillShow: () => unknown }).chillShow = () => lastState && {
    t: +lastState.t.toFixed(2), bpm: lastState.bpm, bar: lastState.bar, section: lastState.section,
    sectionBar: lastState.sectionBar, sectionBars: lastState.sectionBars, toDrop: lastState.toDrop, scripted: lastState.scripted,
    energy: +lastState.energy.toFixed(2), kick: +lastState.kick.toFixed(2),
  };
}

/** Milliseconds the show stays up behind the closing player, fading. */
const LEAVE = 600;

export function FestivalLayer() {
  const full = useFestival((s) => s.full);
  const quality = useFestival((s) => s.quality);
  const [up, setUp] = useState(false);
  const inside = canWebGL && full;

  useEffect(() => {
    if (inside) { setUp(true); return; }
    const t = setTimeout(() => setUp(false), LEAVE);
    return () => clearTimeout(t);
  }, [inside]);

  useEffect(() => {
    const root = document.documentElement;
    if (inside) root.dataset.festival = "full";
    return () => { delete root.dataset.festival; };
  }, [inside]);

  return (
    <>
      <Aura />
      {(inside || up) && <FestivalCanvas key={quality} leaving={!inside} />}
    </>
  );
}

/** One running festival. The full-screen view has one, and so does the control desk's preview. */
export function FestivalCanvas({ leaving = false, className = "festivalLayer", ride }: { leaving?: boolean; className?: string; ride?: Ride }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let raf = 0;
    let cleanup = () => {};

    void Promise.all([import("./festival"), import("./appSource"), import("../show/live")]).then(([{ Festival }, { AppSource }, { attachShow }]) => {
      if (disposed) return;
      const prefs = useFestival.getState();
      const fest = new Festival(canvas, { quality: resolveQuality(prefs.quality), photosafe: prefs.photosafe, ride: ride ?? prefs.ride, gentle: reduced });
      fest.lyrics = prefs.lyrics;
      fest.surreal = prefs.surreal;
      fest.vice = prefs.vice;
      const source = new AppSource();
      setActiveFestival(fest, source);
      const nowOn = (key: string | undefined) => { if (key) newSong(seedOf(key)); };
      nowOn(usePlayer.getState().current?.key);
      const detach = attachShow(fest);

      const applyWorld = () => {
        const { world } = useFestival.getState();
        if (world === "album") fest.setColors(palette());
        else fest.setWorld(world);
      };
      applyWorld();
      fest.setArt(usePlayer.getState().current?.art || null);

      const onPalette = () => { if (useFestival.getState().world === "album") applyWorld(); };
      addEventListener("chill:palette", onPalette);
      const unPlayer = usePlayer.subscribe((s, prev) => {
        if (s.current?.art !== prev.current?.art) fest.setArt(s.current?.art || null);
        if (s.current?.key !== prev.current?.key) nowOn(s.current?.key);
      });
      const unPrefs = useFestival.subscribe((s, prev) => {
        if (s.world !== prev.world) applyWorld();
        if (s.photosafe !== prev.photosafe) fest.photosafe = s.photosafe;
        if (s.lyrics !== prev.lyrics) fest.lyrics = s.lyrics;
        if (s.surreal !== prev.surreal) fest.surreal = s.surreal;
        if (s.vice !== prev.vice) fest.vice = s.vice;
        if (!ride && s.ride !== prev.ride) fest.ride = s.ride;
      });
      const onResize = () => fest.resize();
      addEventListener("resize", onResize);

      let last = performance.now();
      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        if (document.hidden) { last = now; return; }
        if (now - last < 1000 / 120 - 2) return;
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const state = source.update(dt);
        fest.update(state);
        lastState = state;
      };
      raf = requestAnimationFrame(frame);
      setReady(true);

      cleanup = () => {
        cancelAnimationFrame(raf);
        removeEventListener("chill:palette", onPalette);
        removeEventListener("resize", onResize);
        unPlayer();
        unPrefs();
        detach();
        source.dispose();
        setActiveFestival(null);
        fest.dispose();
        fest.renderer.forceContextLoss(); // hand the graphics memory back now, not whenever it is collected
      };
    });

    return () => { disposed = true; cleanup(); };
  }, [ride]);

  return (
    <div className={`${className} ${ready ? "isReady" : ""} ${leaving ? "isLeaving" : ""}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
