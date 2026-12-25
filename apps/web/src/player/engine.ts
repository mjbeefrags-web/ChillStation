/**
 * The one <audio> element, wired to the player store. Lives outside React so
 * music keeps playing through navigation, and so media keys, the Windows app's
 * tray/taskbar buttons and the lock screen can drive it.
 */
import { api } from "../api/client";
import { android, hearAndroid } from "../lib/android";
import { native, type NativeCommand } from "../lib/native";
import { applyTint } from "../lib/tint";
import { fromTrack, upcoming, usePlayer, type Playable } from "./store";
import { useSound, targetLufs } from "./sound";
import { showScriptFor } from "../festival/showScript";
import type { Mix } from "../show/mix";
import type { Desk } from "../show/sound";

export const audio = new Audio();
audio.preload = "auto";
audio.crossOrigin = "anonymous"; // previews come from CDNs that send CORS; needed for the visualiser

// A second element carries the *outgoing* song's tail during a crossfade. `audio` always stays the
// authoritative "current" track (everything else reads it), so this one only ever fades out and stops.
const audioB = new Audio();
audioB.preload = "auto";
audioB.crossOrigin = "anonymous";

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

/** Analyser taps for the visualiser/vibe engine. Created on first use, because routing a media
 *  element through Web Audio can't be undone. The taps read the RAW current song (srcA, pre-chain)
 *  so the Festival always follows the true mix; everything audible hangs off the chain after them. */
interface Graph { context: AudioContext; analyser: AnalyserNode; beat: AnalyserNode; left: AnalyserNode; right: AnalyserNode; gain: GainNode }
let analyser: Graph | null = null;

/** The full "Festi Sound" output chain. Every stage is transparent when its setting is off. */
interface Chain {
  context: AudioContext;
  fadeA: GainNode; fadeB: GainNode;                 // crossfade gains for the two elements
  loud: GainNode;                                   // per-song loudness makeup
  sub: BiquadFilterNode; low: BiquadFilterNode; presence: BiquadFilterNode; air: BiquadFilterNode; // voicing
  splitS: ChannelSplitterNode;                      // where headphone space starts
  wetL: GainNode; wetR: GainNode; rotDepth: GainNode; rotate: StereoPannerNode;  // headphone space
  comp: DynamicsCompressorNode;                     // fallback limiter
  preLimit: GainNode;                               // feeds the active limiter
  limiter: AudioWorkletNode | null;                 // true-peak limiter once the worklet loads
}
let chain: Chain | null = null;
let currentLufs: number | null = null;              // the playing song's measured loudness (LUFS)
let currentEnergy = 0.5;                            // the playing song's overall energy (0..1), for adaptive voicing

// Backward-compatible enhancer on/off — now just the Sound store's tone voicing.
export const enhancerEnabled = () => useSound.getState().voicing !== "off";
export function setEnhancer(on: boolean): void { useSound.getState().set({ voicing: on ? "rich" : "off" }); }

/**
 * Build the analyser taps + the audible chain, once, from a user gesture (a suspended context
 * would silence the song). Volume lives on the final gain so the taps hear the song at full level.
 */
export function getAnalyser(): Graph {
  if (analyser) return analyser;
  const context = new AudioContext();
  const srcA = context.createMediaElementSource(audio);
  const srcB = context.createMediaElementSource(audioB);
  const main = context.createAnalyser(); main.fftSize = 2048; main.smoothingTimeConstant = 0.82;
  const beat = context.createAnalyser(); beat.fftSize = 1024; beat.smoothingTimeConstant = 0.35; // little smoothing, so kicks stand out
  const split = context.createChannelSplitter(2);
  const left = context.createAnalyser(); const right = context.createAnalyser();
  left.fftSize = right.fftSize = 256;
  const gain = context.createGain(); // final volume

  // analyser taps read the raw current song only (srcA), pre-chain — the visualiser follows the real mix
  srcA.connect(main); srcA.connect(beat); srcA.connect(split);
  split.connect(left, 0); split.connect(right, 1);

  // crossfade: each element through its own gain, summed into the chain input
  const fadeA = context.createGain(); fadeA.gain.value = 1;
  const fadeB = context.createGain(); fadeB.gain.value = 0;
  const chainIn = context.createGain();
  srcA.connect(fadeA); fadeA.connect(chainIn);
  srcB.connect(fadeB); fadeB.connect(chainIn);

  // loudness makeup → voicing EQ (sub-rumble trim, warmth, presence, air)
  const loud = context.createGain(); loud.gain.value = 1;
  const sub = context.createBiquadFilter(); sub.type = "highpass"; sub.frequency.value = 24; sub.Q.value = 0.7;
  const low = context.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 120;
  const presence = context.createBiquadFilter(); presence.type = "peaking"; presence.frequency.value = 3800; presence.Q.value = 0.9;
  const air = context.createBiquadFilter(); air.type = "highshelf"; air.frequency.value = 11000;
  chainIn.connect(loud); loud.connect(sub); sub.connect(low); low.connect(presence); presence.connect(air);

  // headphone space: bleed a delayed, low-passed, attenuated copy of each channel into the other (crossfeed),
  // then a slow auto-pan ("wide"). wet/depth at 0 = a straight stereo wire.
  const splitS = context.createChannelSplitter(2);
  const mergeS = context.createChannelMerger(2);
  air.connect(splitS);
  const dL = context.createGain(), dR = context.createGain();
  splitS.connect(dL, 0); dL.connect(mergeS, 0, 0);
  splitS.connect(dR, 1); dR.connect(mergeS, 0, 1);
  const lpL = context.createBiquadFilter(); lpL.type = "lowpass"; lpL.frequency.value = 700;
  const lpR = context.createBiquadFilter(); lpR.type = "lowpass"; lpR.frequency.value = 700;
  const dlL = context.createDelay(0.01); dlL.delayTime.value = 0.00027;
  const dlR = context.createDelay(0.01); dlR.delayTime.value = 0.00027;
  const wetR = context.createGain(); wetR.gain.value = 0; // L bleeds into R
  const wetL = context.createGain(); wetL.gain.value = 0; // R bleeds into L
  splitS.connect(lpL, 0); lpL.connect(dlL); dlL.connect(wetR); wetR.connect(mergeS, 0, 1);
  splitS.connect(lpR, 1); lpR.connect(dlR); dlR.connect(wetL); wetL.connect(mergeS, 0, 0);
  const rotate = context.createStereoPanner();
  mergeS.connect(rotate);
  const rotOsc = context.createOscillator(); rotOsc.type = "sine"; rotOsc.frequency.value = 0.08;
  const rotDepth = context.createGain(); rotDepth.gain.value = 0;
  rotOsc.connect(rotDepth); rotDepth.connect(rotate.pan); rotOsc.start();

  // limiter: a true-peak worklet when it loads, a DynamicsCompressor as the immediate fallback
  const preLimit = context.createGain();
  rotate.connect(preLimit);
  const comp = context.createDynamicsCompressor(); comp.attack.value = 0.003; comp.release.value = 0.12;
  preLimit.connect(comp); comp.connect(gain);
  gain.connect(context.destination);

  chain = { context, fadeA, fadeB, loud, sub, low, presence, air, splitS, wetL, wetR, rotDepth, rotate, comp, preLimit, limiter: null };
  analyser = { context, analyser: main, beat, left, right, gain };

  // Swap the compressor out for the true-peak limiter worklet once it's ready (reconnect is live & safe).
  void context.audioWorklet.addModule(new URL("./limiterWorklet.js", import.meta.url))
    .then(() => {
      if (!chain) return;
      const node = new AudioWorkletNode(context, "true-peak-limiter", { channelCount: 2 });
      chain.preLimit.disconnect();
      chain.comp.disconnect();
      chain.preLimit.connect(node); node.connect(gain);
      chain.limiter = node;
      applySound();
    })
    .catch(() => { /* no worklet support: the compressor stays as the limiter */ });

  setOutput(audio.volume);
  applySound();
  return analyser;
}

/** The graph if it exists already (never creates it). */
export function analyserIfReady(): Graph | null {
  return analyser;
}

// ------------------------------------------------------------------ apply the Sound settings

/** Push the current Sound settings onto the live graph. Cheap; safe to call often. */
export function applySound(): void {
  if (!chain) return;
  const s = useSound.getState();
  const c = chain;

  // voicing: off = flat; rich = a fixed hi-fi curve; adaptive = that curve nudged by the song's energy
  const on = s.voicing !== "off";
  const adapt = s.voicing === "adaptive" ? adaptiveVoicing() : { low: 1.8, presence: 1.6, air: 1.3 };
  c.low.gain.value = on ? adapt.low : 0;
  c.presence.gain.value = on ? adapt.presence : 0;
  c.air.gain.value = on ? adapt.air : 0;

  // loudness makeup (clamped so a very quiet master can't ask for a wild boost)
  setLoudGain();

  // limiter: prefer the worklet; otherwise lean on the compressor. Transparent when off.
  if (c.limiter) c.limiter.port.postMessage({ bypass: !s.limiter, ceiling: Math.pow(10, -1 / 20), release: 0.06 });
  const limitViaComp = s.limiter && !c.limiter;
  c.comp.threshold.value = limitViaComp ? -1.5 : 0;
  c.comp.ratio.value = limitViaComp ? 20 : 1;

  // headphone space
  const wet = s.spatial === "off" ? 0 : 0.5;
  c.wetL.gain.value = wet; c.wetR.gain.value = wet;
  c.rotDepth.gain.value = s.spatial === "wide" ? 0.6 : 0;
}

// ------------------------------------------------------------------ the festival's desk

let desk: Desk | null = null;
/**
 * Where the live show's own sounds go in, and the filter it may close on the song before a drop. The filter is
 * only in the path while a desk is open, so ordinary listening never passes through it.
 */
export function openDesk(): Desk | null {
  if (desk) return desk;
  if (!chain) return null;
  const { context, air, splitS, preLimit } = chain;
  const tone = context.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 20000; tone.Q.value = 0.5;
  air.disconnect(); air.connect(tone); tone.connect(splitS);
  desk = {
    context, out: preLimit,
    shut(amount, seconds) {
      const now = context.currentTime, f = tone.frequency;
      f.cancelScheduledValues(now); f.setValueAtTime(Math.max(200, f.value), now);
      if (amount <= 0 || seconds <= 0) { f.exponentialRampToValueAtTime(20000, now + 0.03); return; }
      f.exponentialRampToValueAtTime(20000 * Math.pow(0.02, amount), now + seconds * 0.96);
      f.exponentialRampToValueAtTime(20000, now + seconds); // wide open exactly on the hit
    },
  };
  return desk;
}
export function closeDesk(): void {
  if (!desk || !chain) return;
  desk = null;
  chain.air.disconnect(); chain.air.connect(chain.splitS);
}

/** Makeup gain to bring the current song to the loudness target, ±12 dB, when normalize is on. */
function setLoudGain(): void {
  if (!chain) return;
  const s = useSound.getState();
  if (!s.normalize || currentLufs == null || currentLufs <= -70) { chain.loud.gain.value = 1; return; }
  const db = Math.max(-12, Math.min(12, targetLufs() - currentLufs));
  chain.loud.gain.value = Math.pow(10, db / 20);
}

/** Adaptive voicing: lean the curve toward what the current song needs, from its measured energy.
 *  Bass-heavy, loud songs get less added low end and a touch more air; gentler songs get more warmth. */
function adaptiveVoicing(): { low: number; presence: number; air: number } {
  const e = currentEnergy;
  return { low: 2.6 - e * 1.6, presence: 1.4 + e * 0.6, air: 1.1 + e * 0.7 };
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

/** The current song's measured loudness and the makeup gain being applied, for the Sound page meter. */
export function songLoudness(): { lufs: number | null; makeupDb: number } {
  const s = useSound.getState();
  if (!s.normalize || currentLufs == null || currentLufs <= -70) return { lufs: currentLufs, makeupDb: 0 };
  return { lufs: currentLufs, makeupDb: Math.max(-12, Math.min(12, targetLufs() - currentLufs)) };
}

// re-apply whenever the Sound settings change
useSound.subscribe(() => applySound());

// ------------------------------------------------------------------ store → audio

// How one song becomes the next. The festival plans this per pair of songs (show/mix.ts); without it, the
// crossfade setting is the whole plan.
export type Mixer = (from: Playable, to: Playable, auto: boolean) => Mix | null;
let mixer: Mixer | null = null;
export function setMixer(m: Mixer | null): void { mixer = m; }

function mixFor(from: Playable, to: Playable, auto: boolean): Mix | null {
  const planned = mixer?.(from, to, auto);
  if (planned) return planned;
  const tail = useSound.getState().crossfade, length = audio.duration;
  if (!(tail > 0) || !isFinite(length) || length < tail * 4) return null;
  return { leave: length - tail, tail, gap: 0, rate: 1 };
}

let leaving = 0;          // timer: the exact moment to start the next song
let leavingAuto = false;  // this change is the song's own ending, not a person pressing next
let primed: string | null = null; // the song already running silently on the second element
let gapTimer = 0;
let easeTimer = 0;

/** Close to the end: get the second element running under the song, then hand over on the exact moment. */
function watchForEnd(): void {
  const s = usePlayer.getState();
  if (leaving || !analyser || !s.playing || !s.current || s.sleepAfterTrack || s.repeat === "one" || audio.seeking) return;
  const next = s.upNext[0] ?? upcoming(s)[0]?.track;
  if (!next || next.key === s.current.key) return;
  const mix = mixFor(s.current, next, true);
  if (!mix || mix.leave == null) return;
  const left = mix.leave - audio.currentTime;
  if (left > 3.2 || left < -1) return;
  const key = s.current.key, at = mix.leave;
  if (mix.tail > 0 && primed !== key) prime(key);
  leaving = window.setTimeout(() => {
    leaving = 0;
    // paused, or somebody moved the needle: it isn't the end any more
    if (audio.paused || usePlayer.getState().current?.key !== key || Math.abs(audio.currentTime - at) > 0.5) { stopTail(); return; }
    leavingAuto = true;
    usePlayer.getState().next(true);
    leavingAuto = false;
  }, Math.max(0, left) * 1000);
}

/** The same song on the second element, silent and in step, so handing over never leaves a hole. */
function prime(key: string): void {
  stopTail();
  primed = key;
  audioB.src = audio.currentSrc;
  audioB.addEventListener("canplay", () => {
    if (primed !== key || audio.dataset.key !== key) return;
    audioB.currentTime = audio.currentTime + 0.03;
    void audioB.play().catch(() => { primed = null; });
  }, { once: true });
}

/** Start at another speed and ease back to the record's own over a few bars. */
function bend(rate: number): void {
  clearInterval(easeTimer);
  audio.preservesPitch = true;
  audio.playbackRate = rate;
  if (rate === 1) return;
  const began = performance.now();
  easeTimer = window.setInterval(() => {
    const u = Math.min(1, Math.max(0, (performance.now() - began) / 1000 - 6) / 8);
    audio.playbackRate = rate + (1 - rate) * u;
    if (u >= 1) clearInterval(easeTimer);
  }, 200);
}

let tailTimer = 0;
/** Stop any crossfade tail on the second element and restore the main song to full. */
function stopTail() {
  clearTimeout(tailTimer);
  primed = null;
  try { audioB.pause(); audioB.removeAttribute("src"); audioB.load(); } catch { /* */ }
  if (chain) {
    const now = chain.context.currentTime;
    chain.fadeB.gain.cancelScheduledValues(now); chain.fadeB.gain.value = 0;
    chain.fadeA.gain.cancelScheduledValues(now); chain.fadeA.gain.value = 1;
  }
}

/** Fade the just-ended song out on the second element while the new one fades in on the main one. */
function startTail(src: string, pos: number, seconds: number, ready = false) {
  if (!chain) return;
  const ctx = chain.context;
  const fade = () => {
    if (!chain) return;
    const now = ctx.currentTime, end = now + seconds;
    chain.fadeB.gain.cancelScheduledValues(now); chain.fadeB.gain.setValueAtTime(1, now); chain.fadeB.gain.linearRampToValueAtTime(0, end);
    chain.fadeA.gain.cancelScheduledValues(now); chain.fadeA.gain.setValueAtTime(0, now); chain.fadeA.gain.linearRampToValueAtTime(1, end);
    tailTimer = window.setTimeout(stopTail, seconds * 1000 + 150);
  };
  if (ready) { primed = null; fade(); return; }
  stopTail();
  audioB.src = src;
  audioB.addEventListener("canplay", () => {
    if (!chain) return;
    try { if (isFinite(pos)) audioB.currentTime = pos; } catch { /* */ }
    void audioB.play().catch(() => {});
    fade();
  }, { once: true });
}

function load(track: Playable | null, autoplay: boolean, startAt = 0, from: Playable | null = null) {
  reported = null;
  clearTimeout(leaving); leaving = 0;
  clearTimeout(gapTimer);
  const s = useSound.getState();
  const prevSrc = audio.currentSrc || audio.getAttribute("src") || "";
  const prevKey = audio.dataset.key;
  const prevPos = audio.currentTime;
  const wasPlaying = !audio.paused && !audio.ended && prevSrc !== "";
  if (!track) {
    stopTail();
    audio.removeAttribute("src");
    audio.load();
    currentLufs = null; currentEnergy = 0.5; setLoudGain();
    return;
  }
  // crossfade: send the outgoing song out on element B while the new one fades in on the main element
  const auto = leavingAuto, moved = Boolean(from && prevKey && prevKey !== track.key);
  const mix = autoplay && analyser && moved ? mixFor(from!, track, auto) : null;
  // pressing next should feel like pressing next: a short overlap, no waiting
  const tail = mix && chain && wasPlaying ? (auto || !mixer ? mix.tail : Math.min(2, mix.tail)) : 0;
  const gap = auto || (moved && !wasPlaying) ? mix?.gap ?? 0 : 0;
  if (tail > 0) startTail(prevSrc, prevPos, tail, primed === prevKey && !audioB.paused);
  else stopTail();
  bend(auto && mix ? mix.rate : 1);
  audio.dataset.key = track.key;
  audio.src = track.src;
  if (startAt) audio.addEventListener("loadedmetadata", () => { audio.currentTime = startAt; }, { once: true });
  usePlayer.setState({ time: startAt, duration: track.duration ?? 0, buffering: autoplay });
  if (autoplay && gap > 0) {
    gapTimer = window.setTimeout(() => {
      const now = usePlayer.getState();
      if (now.playing && now.current?.key === track.key && audio.paused) void audio.play().catch(onPlayError);
    }, gap * 1000);
  } else if (autoplay) void audio.play().catch(onPlayError);
  if (auto && mix && tail > 0) keepInStep(track.key, mix);
  applyTint(track.art);
  updateMediaSession(track);
  // loudness + adaptive voicing from the song's analysis (cached, shared with the Festival)
  currentLufs = null; currentEnergy = 0.5; setLoudGain();
  if (track.id != null && (s.normalize || s.voicing === "adaptive")) {
    void showScriptFor(track).then((script) => {
      if (!script || usePlayer.getState().current?.key !== track.key) return;
      currentLufs = typeof script.lufs === "number" ? script.lufs : null;
      const env = script.env?.energy;
      if (env && env.length) currentEnergy = env.reduce((a, b) => a + b, 0) / env.length / 255;
      applySound();
    }).catch(() => {});
  }
}

/** Loading takes a moment. Once the new song is really running, slide it onto the old one's beat. */
function keepInStep(key: string, mix: Mix): void {
  audio.addEventListener("playing", () => setTimeout(() => {
    if (audio.dataset.key !== key || audioB.paused || mix.leave == null) return;
    const late = (audioB.currentTime - mix.leave) * mix.rate - audio.currentTime;
    if (late > 0.02 && late < 1.5) audio.currentTime += late; // still fading in, so the jump can't be heard
  }, 120), { once: true });
}

function onPlayError(err: unknown) {
  if (err instanceof DOMException && err.name === "NotAllowedError") {
    usePlayer.setState({ playing: false }); // the browser wants a click first
  }
}

usePlayer.subscribe((s, prev) => {
  if (s.current !== prev.current) load(s.current, s.playing, 0, prev.current);
  else if (s.playing !== prev.playing) {
    if (s.playing) void audio.play().catch(onPlayError);
    else { audio.pause(); clearTimeout(gapTimer); if (chain) stopTail(); }
  }
  if (s.volume !== prev.volume || s.muted !== prev.muted) {
    if (!fading) setOutput(s.volume);
    audio.muted = s.muted;
  }
  document.body.classList.toggle("isPlaying", s.playing);
  if (s.current !== prev.current || s.playing !== prev.playing) { pushNative(); pushAndroid(); }
  scheduleSave();
});

// ------------------------------------------------------------------ audio → store

let lastTick = 0;
audio.addEventListener("timeupdate", () => {
  watchForEnd();
  const now = performance.now();
  if (now - lastTick < 250) return;
  lastTick = now;
  usePlayer.setState({ time: audio.currentTime });
  maybeReportPlay();
  checkSleep();
});
audio.addEventListener("loadedmetadata", () => {
  if (isFinite(audio.duration)) usePlayer.setState({ duration: audio.duration });
  pushAndroid();
});
audio.addEventListener("seeked", pushAndroid);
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

// ------------------------------------------------------------------ Android app bridge

function pushAndroid() {
  const s = usePlayer.getState();
  if (!android || !s.current) return;
  android.nowPlaying(JSON.stringify({
    title: s.current.title, artist: s.current.artist, album: s.current.album,
    art: s.current.art ? new URL(s.current.art, location.href).href : "",
    playing: s.playing, position: audio.currentTime, duration: audio.duration || s.current.duration || 0,
  })); // it counts the seconds itself, so it only hears about changes
}

if (android) window.festiCommand = (command) => hearAndroid(command, runCommand, seek);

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
