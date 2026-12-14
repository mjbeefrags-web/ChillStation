/**
 * The one <audio> element, wired to the player store. Lives outside React so
 * music keeps playing through navigation, and so media keys, the Windows app's
 * tray/taskbar buttons and the lock screen can drive it.
 */
import { api } from "../api/client";
import { native, type NativeCommand } from "../lib/native";
import { applyTint } from "../lib/tint";
import { fromTrack, usePlayer, type Playable } from "./store";

export const audio = new Audio();
audio.preload = "auto";
audio.crossOrigin = "anonymous"; // previews come from CDNs that send CORS; needed for the visualiser

const STORAGE = "chill.player.v2";
let reported: string | null = null;
let fading = false;

// ------------------------------------------------------------------ controls

export function toggle(): void {
  const s = usePlayer.getState();
  if (!s.current) return;
  usePlayer.setState({ playing: !s.playing });
}

export function play(): void {
  if (usePlayer.getState().current) usePlayer.setState({ playing: true });
}

export function pause(): void {
  usePlayer.setState({ playing: false });
}

export function seek(seconds: number): void {
  if (!isFinite(seconds)) return;
  audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || seconds));
  usePlayer.setState({ time: audio.currentTime });
}

export function skip(by: number): void {
  seek(audio.currentTime + by);
}

export function setVolume(volume: number): void {
  const v = Math.max(0, Math.min(1, volume));
  usePlayer.setState({ volume: v, muted: v === 0 });
}

export function toggleMute(): void {
  usePlayer.setState({ muted: !usePlayer.getState().muted });
}

export async function toggleLikeCurrent(): Promise<void> {
  const current = usePlayer.getState().current;
  if (!current?.id) return;
  const liked = !current.liked;
  usePlayer.getState().markLiked(current.id, liked);
  await api.like(current.id, liked).catch(() => usePlayer.getState().markLiked(current.id!, !liked));
}

/** Analyser for the visualiser. Created on first use, because routing audio through
 *  Web Audio can't be undone for this element. */
interface Graph { context: AudioContext; analyser: AnalyserNode; beat: AnalyserNode; left: AnalyserNode; right: AnalyserNode; gain: GainNode }
let analyser: Graph | null = null;

// ------------------------------------------------------------------ rich playback (enhancer)
// A gentle hi-fi voicing applied on the way out: trim inaudible sub-rumble, add a little
// low-end warmth, a touch of presence and air for clarity, and a soft limiter so nothing
// clips and quiet and loud songs sit closer together. Off = every band flat, limiter bypassed.
const ENHANCER_KEY = "chill.enhancer";
let enhancerOn = (localStorage.getItem(ENHANCER_KEY) ?? "on") !== "off";
let enhancer: { low: BiquadFilterNode; presence: BiquadFilterNode; air: BiquadFilterNode; comp: DynamicsCompressorNode } | null = null;

function applyEnhancer() {
  if (!enhancer) return;
  const on = enhancerOn;
  enhancer.low.gain.value = on ? 1.8 : 0;
  enhancer.presence.gain.value = on ? 1.6 : 0;
  enhancer.air.gain.value = on ? 1.3 : 0;
  // transparent when off: unity ratio, threshold out of the way
  enhancer.comp.threshold.value = on ? -15 : 0;
  enhancer.comp.ratio.value = on ? 2.4 : 1;
  enhancer.comp.knee.value = on ? 26 : 0;
}

export const enhancerEnabled = () => enhancerOn;

export function setEnhancer(on: boolean): void {
  enhancerOn = on;
  localStorage.setItem(ENHANCER_KEY, on ? "on" : "off");
  applyEnhancer();
}

/**
 * Route the audio through Web Audio for the visualiser and the vibe engine.
 * Volume moves to a gain node after the analysers, so they hear the song at full level whatever the volume.
 * Must be first called from a user gesture: a suspended context would silence the song.
 */
export function getAnalyser(): Graph {
  if (analyser) return analyser;
  const context = new AudioContext();
  const source = context.createMediaElementSource(audio);
  const main = context.createAnalyser();
  main.fftSize = 2048;
  main.smoothingTimeConstant = 0.82;
  const beat = context.createAnalyser(); // little smoothing, so kicks stand out
  beat.fftSize = 1024;
  beat.smoothingTimeConstant = 0.35;
  const split = context.createChannelSplitter(2);
  const left = context.createAnalyser();
  const right = context.createAnalyser();
  left.fftSize = right.fftSize = 256;
  const gain = context.createGain();
  // analyser taps read the raw song (pre-enhancer), so the visualiser follows the real mix
  source.connect(main);
  source.connect(beat);
  source.connect(split);
  split.connect(left, 0);
  split.connect(right, 1);

  // audible path: source → sub-rumble filter → warmth → presence → air → soft limiter → volume → out
  const sub = context.createBiquadFilter(); sub.type = "highpass"; sub.frequency.value = 24; sub.Q.value = 0.7;
  const low = context.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 120;
  const presence = context.createBiquadFilter(); presence.type = "peaking"; presence.frequency.value = 3800; presence.Q.value = 0.9;
  const air = context.createBiquadFilter(); air.type = "highshelf"; air.frequency.value = 11000;
  const comp = context.createDynamicsCompressor(); comp.attack.value = 0.006; comp.release.value = 0.22;
  enhancer = { low, presence, air, comp };
  applyEnhancer();
  source.connect(sub); sub.connect(low); low.connect(presence); presence.connect(air); air.connect(comp);
  comp.connect(gain);
  gain.connect(context.destination);
  const current = audio.volume;
  analyser = { context, analyser: main, beat, left, right, gain };
  setOutput(current);
  return analyser;
}

/** The graph if it exists already (never creates it). */
export function analyserIfReady(): Graph | null {
  return analyser;
}

function setOutput(volume: number) {
  if (analyser) {
    audio.volume = 1;
    analyser.gain.gain.value = volume;
  } else audio.volume = volume;
}

function output(): number {
  return analyser ? analyser.gain.gain.value : audio.volume;
}

// ------------------------------------------------------------------ store → audio

function load(track: Playable | null, autoplay: boolean, startAt = 0) {
  reported = null;
  if (!track) {
    audio.removeAttribute("src");
    audio.load();
    return;
  }
  audio.dataset.key = track.key;
  audio.src = track.src;
  if (startAt) audio.addEventListener("loadedmetadata", () => { audio.currentTime = startAt; }, { once: true });
  usePlayer.setState({ time: startAt, duration: track.duration ?? 0, buffering: autoplay });
  if (autoplay) void audio.play().catch(onPlayError);
  applyTint(track.art);
  updateMediaSession(track);
}

function onPlayError(err: unknown) {
  if (err instanceof DOMException && err.name === "NotAllowedError") {
    usePlayer.setState({ playing: false }); // the browser wants a click first
  }
}

usePlayer.subscribe((s, prev) => {
  if (s.current !== prev.current) load(s.current, s.playing);
  else if (s.playing !== prev.playing) {
    if (s.playing) void audio.play().catch(onPlayError);
    else audio.pause();
  }
  if (s.volume !== prev.volume || s.muted !== prev.muted) {
    if (!fading) setOutput(s.volume);
    audio.muted = s.muted;
  }
  document.body.classList.toggle("isPlaying", s.playing);
  if (s.current !== prev.current || s.playing !== prev.playing) pushNative();
  scheduleSave();
});

// ------------------------------------------------------------------ audio → store

let lastTick = 0;
audio.addEventListener("timeupdate", () => {
  const now = performance.now();
  if (now - lastTick < 250) return;
  lastTick = now;
  usePlayer.setState({ time: audio.currentTime });
  maybeReportPlay();
  checkSleep();
});
audio.addEventListener("loadedmetadata", () => {
  if (isFinite(audio.duration)) usePlayer.setState({ duration: audio.duration });
});
audio.addEventListener("playing", () => usePlayer.setState({ buffering: false, playing: true }));
audio.addEventListener("waiting", () => usePlayer.setState({ buffering: true }));
audio.addEventListener("pause", () => {
  if (!audio.ended && usePlayer.getState().playing) usePlayer.setState({ playing: false });
});
audio.addEventListener("ended", () => {
  const s = usePlayer.getState();
  if (s.sleepAfterTrack) {
    usePlayer.setState({ playing: false, sleepAfterTrack: false });
    return;
  }
  s.next(true);
});
audio.addEventListener("error", () => {
  const s = usePlayer.getState();
  if (!s.current || !audio.getAttribute("src")) return;
  window.dispatchEvent(new CustomEvent("chill:toast", {
    detail: { text: `Couldn't play ${s.current.title}. Skipping it.`, tone: "error" },
  }));
  setTimeout(() => s.next(true), 600);
});

function maybeReportPlay() {
  const s = usePlayer.getState();
  const track = s.current;
  if (!track?.id || track.preview || reported === track.key) return;
  const duration = audio.duration || track.duration || 0;
  if (audio.currentTime >= 30 || (duration && audio.currentTime >= duration * 0.5)) {
    reported = track.key;
    void api.played(track.id, track.duration ? undefined : duration).catch(() => undefined);
  }
}

function checkSleep() {
  const { sleepAt } = usePlayer.getState();
  if (!sleepAt || fading) return;
  const left = sleepAt - Date.now();
  if (left > 0) return;
  fading = true;
  const start = output();
  const began = performance.now();
  const step = () => {
    const t = Math.min(1, (performance.now() - began) / 8000);
    setOutput(start * (1 - t));
    if (t < 1) requestAnimationFrame(step);
    else {
      usePlayer.setState({ playing: false, sleepAt: null });
      setOutput(usePlayer.getState().volume);
      fading = false;
    }
  };
  requestAnimationFrame(step);
}

// ------------------------------------------------------------------ media session (lock screen, media keys)

function updateMediaSession(track: Playable) {
  if (!("mediaSession" in navigator)) return;
  const art = track.art ? new URL(track.art, location.href).href : "";
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title, artist: track.artist, album: track.album,
    artwork: art ? [{ src: art, sizes: "600x600" }] : [],
  });
}

if ("mediaSession" in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler("play", play);
  ms.setActionHandler("pause", pause);
  ms.setActionHandler("nexttrack", () => usePlayer.getState().next());
  ms.setActionHandler("previoustrack", () => (audio.currentTime > 3 ? seek(0) : usePlayer.getState().prev()));
  ms.setActionHandler("seekto", (d) => d.seekTime != null && seek(d.seekTime));
  ms.setActionHandler("seekbackward", () => skip(-10));
  ms.setActionHandler("seekforward", () => skip(10));
}

// ------------------------------------------------------------------ Windows app bridge

function pushNative() {
  if (!native) return;
  const s = usePlayer.getState();
  native.setPlayback({
    title: s.current?.title ?? "", artist: s.current?.artist ?? "",
    art: s.current?.art ? new URL(s.current.art, location.href).href : "",
    playing: s.playing, liked: s.current?.liked ?? false, position: audio.currentTime,
    duration: audio.duration || s.current?.duration || 0, hasTrack: Boolean(s.current),
  });
}

export function runCommand(cmd: NativeCommand): void {
  const s = usePlayer.getState();
  switch (cmd) {
    case "toggle": return toggle();
    case "play": return play();
    case "pause": return pause();
    case "next": return s.next();
    case "prev": return audio.currentTime > 3 ? seek(0) : s.prev();
    case "like": void toggleLikeCurrent(); return;
    case "shuffle": return s.toggleShuffle();
    case "repeat": return s.cycleRepeat();
    case "volume-up": return setVolume(s.volume + 0.05);
    case "volume-down": return setVolume(s.volume - 0.05);
    default:
      window.dispatchEvent(new CustomEvent("chill:command", { detail: cmd }));
  }
}

if (native && !native.isMini) {
  native.onCommand(runCommand);
  setInterval(() => usePlayer.getState().playing && pushNative(), 1000);
}

// ------------------------------------------------------------------ remember where you were

let saveTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(save, 400);
}

function save() {
  const s = usePlayer.getState();
  const ids = (list: Playable[]) => list.filter((t) => t.id && !t.preview).map((t) => t.id as number);
  try {
    localStorage.setItem(STORAGE, JSON.stringify({
      context: ids(s.context), order: s.order, position: s.position, upNext: ids(s.upNext),
      current: s.current?.preview ? null : s.current?.id ?? null, time: audio.currentTime || s.time,
      volume: s.volume, muted: s.muted, shuffle: s.shuffle, repeat: s.repeat,
      contextLabel: s.contextLabel, contextUrl: s.contextUrl,
    }));
  } catch { /* private mode */ }
}
window.addEventListener("pagehide", save);
setInterval(() => usePlayer.getState().playing && save(), 5000);

export async function restore(): Promise<void> {
  if (native?.isMini) return;
  let saved: {
    context: number[]; order: number[]; position: number; upNext: number[]; current: number | null; time: number;
    volume: number; muted: boolean; shuffle: boolean; repeat: "off" | "all" | "one"; contextLabel: string; contextUrl: string;
  };
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE) ?? "null");
  } catch {
    return;
  }
  if (!saved) return;
  usePlayer.setState({ volume: saved.volume ?? 0.8, muted: saved.muted ?? false, shuffle: !!saved.shuffle,
    repeat: saved.repeat ?? "off" });
  setOutput(saved.volume ?? 0.8);
  const ids = [...new Set([...(saved.context ?? []), ...(saved.upNext ?? [])])];
  if (!ids.length || !saved.current) return;
  const tracks = await api.tracks(ids).catch(() => []);
  const byId = new Map(tracks.map((t) => [t.id, fromTrack(t)]));
  const context = (saved.context ?? []).map((id) => byId.get(id)).filter(Boolean) as Playable[];
  const current = byId.get(saved.current);
  if (!current || !context.length) return;
  const order = saved.order?.length === context.length ? saved.order : context.map((_, i) => i);
  usePlayer.setState({
    context, order, position: Math.min(saved.position ?? 0, order.length - 1),
    upNext: (saved.upNext ?? []).map((id) => byId.get(id)).filter(Boolean) as Playable[],
    current, playing: false, contextLabel: saved.contextLabel ?? "", contextUrl: saved.contextUrl ?? "",
  });
  load(current, false, saved.time ?? 0);
}
