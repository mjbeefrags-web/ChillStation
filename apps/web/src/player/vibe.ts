/**
 * The vibe engine: listens to the song as it plays and keeps the room moving with it.
 *
 * Every frame it reads the audio (bass, energy, brightness), finds the kicks, and estimates the tempo.
 * Every few seconds it decides which of four vibes the song is in, and each vibe moves differently:
 *   Drift  — slow and spacious: wide breathing, barely any kick
 *   Glow   — warm and close: soft pulse, warmer colour
 *   Groove — steady and swinging: a clear kick and a side-to-side sway on the beat
 *   Rush   — loud and bright: sharp kicks that fade fast
 *
 * Only the few elements that move get the values (via `ref={alive}`), never the whole page,
 * so the rest of the app doesn't restyle 60 times a second. No full-screen flashing, ever.
 */
import { create } from "zustand";
import { analyserIfReady, audio, getAnalyser } from "./engine";
import { usePlayer } from "./store";

export type Vibe = "drift" | "glow" | "groove" | "rush";
export type Motion = "alive" | "calm" | "off";

export const VIBES: Record<Vibe, { label: string; feel: string; kick: number; halfLife: number }> = {
  drift: { label: "Drift", feel: "slow and spacious", kick: 0.35, halfLife: 0.42 },
  glow: { label: "Glow", feel: "warm and close", kick: 0.6, halfLife: 0.3 },
  groove: { label: "Groove", feel: "steady and swinging", kick: 0.85, halfLife: 0.2 },
  rush: { label: "Rush", feel: "loud and bright", kick: 1, halfLife: 0.12 },
};

const MOTION_KEY = "chill.motion";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
// iPhone and iPad stop Web Audio when the screen locks, which would stop the song too. They get the calm version.
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

interface VibeState {
  vibe: Vibe;
  bpm: number | null;
  /** true while it's reading the real audio; false when it only breathes (iPhone, Calm, no gesture yet). */
  live: boolean;
  motion: Motion;
  setMotion: (motion: Motion) => void;
}

function savedMotion(): Motion {
  const saved = localStorage.getItem(MOTION_KEY);
  if (saved === "alive" || saved === "calm" || saved === "off") return saved;
  return reducedMotion.matches ? "calm" : "alive";
}

export const useVibe = create<VibeState>((set) => ({
  vibe: "glow",
  bpm: null,
  live: false,
  motion: savedMotion(),
  setMotion: (motion) => {
    localStorage.setItem(MOTION_KEY, motion);
    set({ motion });
    document.documentElement.dataset.motion = motion;
    if (motion === "alive") tryConnect();
  },
}));

// ------------------------------------------------------------------ elements that move

const targets = new Set<HTMLElement>();

/** `ref={alive}`: this element gets --beat, --bass, --energy, --treble, --sway and --tempo. */
export function alive(el: HTMLElement | null): (() => void) | void {
  if (!el) return;
  targets.add(el);
  write(el);
  return () => targets.delete(el);
}

const out = { beat: 0, bass: 0, energy: 0, treble: 0, sway: 1, tempo: 0.5 };
const shown = { ...out };

function write(el: HTMLElement) {
  el.style.setProperty("--beat", out.beat.toFixed(3));
  el.style.setProperty("--bass", out.bass.toFixed(3));
  el.style.setProperty("--energy", out.energy.toFixed(3));
  el.style.setProperty("--treble", out.treble.toFixed(3));
  el.style.setProperty("--sway", String(out.sway));
  el.style.setProperty("--tempo", `${out.tempo.toFixed(3)}s`);
}

function flush() {
  // Skip the write when nothing visible changed.
  const changed = (Object.keys(out) as (keyof typeof out)[]).some((k) => Math.abs(out[k] - shown[k]) > 0.004);
  if (!changed) return;
  Object.assign(shown, out);
  for (const el of targets) write(el);
}

// ------------------------------------------------------------------ listening

// Measured in decibels (not the analyser's 0–255 bytes, which clip on loud, modern masters).
let spectrum: Float32Array<ArrayBuffer> | null = null;
let wave: Float32Array<ArrayBuffer> | null = null;
let raf = 0;
let last = 0;
let prevBass = -100;
let lastBeat = 0;
const fluxes: number[] = [];
const intervals: number[] = [];
const kicks: number[] = []; // times of recent kicks, for kicks per minute
let slowLoud = -18; // dBFS, ~4 s memory
let candidate: Vibe | null = null;
let nextDecision = 0;

const avgDb = (from: number, to: number) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += spectrum![i];
  return sum / (to - from);
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Connect to the audio once the browser allows it (inside a click or key press). */
function tryConnect() {
  const s = useVibe.getState();
  if (isIOS || s.motion !== "alive" || analyserIfReady()) return;
  if (navigator.userActivation && !navigator.userActivation.isActive) return;
  try {
    const graph = getAnalyser();
    if (graph.context.state === "suspended") void graph.context.resume();
  } catch {
    /* no Web Audio: keep breathing */
  }
}

function resetSong() {
  intervals.length = 0;
  fluxes.length = 0;
  kicks.length = 0;
  candidate = null;
  nextDecision = performance.now() + 2500;
  useVibe.setState({ bpm: null });
}

function onBeat(now: number, kick: number) {
  const gap = now - lastBeat;
  if (gap < 1500) {
    intervals.push(gap);
    if (intervals.length > 16) intervals.shift();
  }
  lastBeat = now;
  kicks.push(now);
  while (kicks.length && kicks[0] < now - 20000) kicks.shift();
  out.beat = Math.max(out.beat, kick);
  out.sway = -out.sway;
}

/** Beats per minute, but only when the gaps between kicks agree; otherwise no number at all. */
function tempo(): number | null {
  if (intervals.length < 8) return null;
  const sorted = [...intervals].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const spread = sorted[Math.floor(sorted.length * 0.75)] - sorted[Math.floor(sorted.length * 0.25)];
  if (spread / median > 0.12) return null;
  let bpm = 60000 / median;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  return Math.round(bpm);
}

function decide(now: number) {
  if (now < nextDecision) return;
  nextDecision = now + 2500;
  const bpm = tempo();
  // Calibrated on real songs: loud masters with a steady kick (Blinding Lights, STARGAZING) sit near −9 dBFS;
  // hip-hop and R&B mixes near −16; interludes near −18 with far fewer kicks.
  const loud = slowLoud;
  const kpm = kicks.length ? (kicks.length * 60000) / Math.max(10000, now - kicks[0]) : 0;
  let next: Vibe;
  if (loud < -24 || kpm < 35) next = "drift";
  else if (loud > -12.5 && kpm >= 95) next = "rush";
  else if (loud < -17.5 || kpm < 85) next = "glow";
  else next = "groove";
  const state = useVibe.getState();
  // Change only when two readings in a row agree, so the room doesn't flicker between vibes.
  if (next !== state.vibe && next === candidate) {
    useVibe.setState({ vibe: next });
    document.documentElement.dataset.vibe = next;
  }
  candidate = next;
  if (bpm !== state.bpm) useVibe.setState({ bpm });
}

function frame(now: number) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
  last = now;
  const { motion, vibe } = useVibe.getState();
  const playing = usePlayer.getState().playing && !audio.paused;
  const graph = motion === "alive" ? analyserIfReady() : null;
  const live = !!graph && graph.context.state === "running" && playing;
  if (live !== useVibe.getState().live) useVibe.setState({ live });

  let bass = 0, energy = 0, treble = 0;
  if (live && graph) {
    const size = graph.beat.frequencyBinCount;
    if (!spectrum || spectrum.length !== size) { spectrum = new Float32Array(size); wave = new Float32Array(graph.beat.fftSize); }
    graph.beat.getFloatFrequencyData(spectrum);
    graph.beat.getFloatTimeDomainData(wave!);
    let sq = 0;
    for (const v of wave!) sq += v * v;
    const loudDb = 10 * Math.log10(sq / wave!.length || 1e-12);
    // 1024-point FFT at ~48 kHz: ~47 Hz per bin.
    const bassDb = avgDb(1, 4); // ~45–190 Hz: kick and bass
    const trebleDb = avgDb(60, 200); // ~2.8–9.4 kHz: hats, air
    energy = clamp01((loudDb + 30) / 24); // −30 dBFS quiet … −6 dBFS very loud
    bass = clamp01((bassDb + 60) / 36);
    treble = clamp01((trebleDb + 85) / 30);

    // Kick detection: a jump in bass level well above its recent jumps.
    const flux = Math.max(0, bassDb - prevBass);
    prevBass = bassDb;
    fluxes.push(flux);
    if (fluxes.length > 50) fluxes.shift();
    const mean = fluxes.reduce((a, b) => a + b, 0) / fluxes.length;
    const sd = Math.sqrt(fluxes.reduce((a, b) => a + (b - mean) ** 2, 0) / fluxes.length);
    if (flux > mean + 1.5 * sd && flux > 2.5 && now - lastBeat > 270) onBeat(now, VIBES[vibe].kick);

    if (Number.isFinite(loudDb)) slowLoud += (Math.max(-60, loudDb) - slowLoud) * (1 - Math.exp(-dt / 4));
    decide(now);
  } else if (playing && motion !== "off") {
    // Breathing only: a slow swell, no kicks (iPhone, Calm, or before the first tap).
    const breath = 0.5 + 0.5 * Math.sin((now / 1000) * ((Math.PI * 2) / 7));
    bass = 0.25 + breath * 0.2;
    energy = 0.3 + breath * 0.15;
    treble = 0.2;
  }

  // Ease toward the new reading (fast up, slower down) and let the kick fade by the vibe's half-life.
  const ease = (from: number, to: number, up: number, down: number) =>
    from + (to - from) * (1 - Math.exp(-dt / (to > from ? up : down)));
  out.bass = ease(out.bass, bass, 0.05, 0.25);
  out.energy = ease(out.energy, energy, 0.15, 0.6);
  out.treble = ease(out.treble, treble, 0.05, 0.3);
  out.beat *= Math.pow(0.5, dt / VIBES[vibe].halfLife);
  if (out.beat < 0.002) out.beat = 0;
  const bpm = useVibe.getState().bpm;
  out.tempo = bpm ? 60 / bpm : 0.5;
  if (motion === "off") Object.assign(out, { beat: 0, bass: 0, energy: 0, treble: 0 });
  flush();

  // Nothing to animate: stop until something plays.
  if (!playing && out.beat === 0 && out.energy < 0.01 && out.bass < 0.01) stop();
}

function start() {
  if (raf || document.hidden) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function stop() {
  cancelAnimationFrame(raf);
  raf = 0;
}

// ------------------------------------------------------------------ wiring

let started = false;
/** Call once from the main window (not the mini player). */
export function startVibes(): void {
  if (started) return;
  started = true;
  document.documentElement.dataset.vibe = useVibe.getState().vibe;
  document.documentElement.dataset.motion = useVibe.getState().motion;
  usePlayer.subscribe((s, prev) => {
    if (s.current !== prev.current) resetSong();
    if (s.playing) { tryConnect(); start(); }
  });
  // The first tap or key press anywhere unlocks the audio connection (browsers require a gesture).
  const unlock = () => {
    tryConnect();
    if (analyserIfReady()) {
      removeEventListener("pointerdown", unlock, true);
      removeEventListener("keydown", unlock, true);
    }
  };
  addEventListener("pointerdown", unlock, true);
  addEventListener("keydown", unlock, true);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : usePlayer.getState().playing && start()));
  reducedMotion.addEventListener("change", () => {
    if (!localStorage.getItem(MOTION_KEY)) useVibe.setState({ motion: savedMotion() });
  });
  if (usePlayer.getState().playing) start();
}
