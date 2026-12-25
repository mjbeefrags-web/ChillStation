/**
 * A synthesized festival track (no samples, no copyrighted audio) so the show can be tested
 * with perfect sync: the music and the lights both read the same AudioContext clock.
 *
 * Arrangement (bars): intro 4 · build 8 · DROP 16 · break 8 · build 8 · DROP 16 → loops.
 */
import { type RunBack, runBackPlan, wordTimes } from "./setlist";
import { Bands, emptyState, type Section, type ShowSource, type ShowState } from "./types";

const BPM = 126;
const BEAT = 60 / BPM;
const SIXTEENTH = BEAT / 4;
const PLAN: [Section, number][] = [["intro", 4], ["build", 8], ["drop", 16], ["break", 8], ["build", 8], ["drop", 16]];
/** Words for the Band, by section: [bar inside the section, line]. */
const LINES: Partial<Record<Section, [number, string][]>> = {
  intro: [[0, "come in, it's open"]],
  build: [[0, "find a spot"], [2, "a bit closer"], [4, "everybody get low"], [6, "wait for it"]],
  drop: [[0, "now"], [4, "run it back"], [8, "hands where the lights are"], [12, "one more time"]],
  break: [[0, "hold your lights up"], [4, "look how many of us there are"]],
};
const LOOP_BARS = PLAN.reduce((a, [, n]) => a + n, 0);
// A minor-ish progression, one root per bar (Hz, bass octave).
const ROOTS = [55, 43.65, 65.41, 49];
const CHORDS = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];

export function sectionAtBar(bar: number): { section: Section; into: number; len: number } {
  let b = ((bar % LOOP_BARS) + LOOP_BARS) % LOOP_BARS;
  for (const [section, len] of PLAN) {
    if (b < len) return { section, into: b, len };
    b -= len;
  }
  return { section: "intro", into: 0, len: 4 };
}

export class DemoTrack implements ShowSource {
  readonly label = "Demo set, 126 BPM";
  readonly ctx: AudioContext;
  readonly analyser: AnalyserNode;
  private master: GainNode;
  private noise: AudioBuffer;
  private startAt = 0;
  private scheduledUntil = 0; // in 16ths since start
  private timer = 0;
  private state: ShowState = emptyState();
  private bands: Bands;
  private lastBeat = -1;
  private lastBar = -1;
  private lastSection: Section | null = null;
  private pausedAt: number | null = null;

  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.4;
    this.master.connect(comp).connect(this.analyser).connect(this.ctx.destination);
    this.bands = new Bands(this.analyser);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  start(): void {
    void this.ctx.resume();
    this.startAt = this.ctx.currentTime + 0.15;
    this.scheduledUntil = 0;
    this.pausedAt = null;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  togglePause(): boolean {
    if (this.pausedAt === null) {
      this.pausedAt = this.ctx.currentTime;
      void this.ctx.suspend();
      return false;
    }
    this.pausedAt = null;
    void this.ctx.resume();
    return true;
  }

  stop(): void {
    clearInterval(this.timer);
    void this.ctx.close();
  }

  runBack(level: number): RunBack | null {
    const now = this.ctx.currentTime - this.startAt, bars = Math.ceil(now / (BEAT * 4)) + 2;
    const downbeats = Array.from({ length: bars }, (_, i) => i * 4 * BEAT);
    const drops = downbeats.filter((_, i) => { const s = sectionAtBar(i); return s.section === "drop" && s.into === 0; }).map((t) => ({ t }));
    return runBackPlan(downbeats, drops, now, level);
  }

  jump(plan: RunBack): void {
    // The notes are scheduled ahead of time, so just move the clock's zero when the line arrives.
    const wait = plan.at - (this.ctx.currentTime - this.startAt);
    window.setTimeout(() => {
      this.startAt += plan.at - plan.to;
      this.scheduledUntil = Math.ceil((this.ctx.currentTime - this.startAt) / SIXTEENTH);
    }, Math.max(0, wait * 1000 - 40));
  }

  /** Skip so the next drop lands in ~2 bars (handy when testing). */
  jumpToDrop(): void {
    const now = this.ctx.currentTime - this.startAt;
    const bar = Math.floor(now / (BEAT * 4));
    let b = bar + 1;
    while (sectionAtBar(b).section !== "drop" || sectionAtBar(b).into !== 0) b++;
    const target = (b - 2) * 4 * BEAT;
    this.startAt = this.ctx.currentTime - target;
    this.scheduledUntil = Math.ceil(target / SIXTEENTH);
  }

  // ------------------------------------------------------------------ music

  private schedule(): void {
    const ahead = this.ctx.currentTime + 0.12;
    while (this.startAt + this.scheduledUntil * SIXTEENTH < ahead) {
      const step = this.scheduledUntil++;
      this.playStep(step, this.startAt + step * SIXTEENTH);
    }
  }

  private playStep(step: number, when: number): void {
    if (when < this.ctx.currentTime - 0.05) return;
    const s16 = step % 16;
    const bar = Math.floor(step / 16);
    const { section, into, len } = sectionAtBar(bar);
    const root = ROOTS[bar % 4];
    const lastBar = into === len - 1;
    const progress = (into + s16 / 16) / len;

    const kick = section === "drop" || (section === "build" && !(lastBar && s16 >= 8)) || (section === "intro" && s16 % 8 === 0);
    if (kick && s16 % 4 === 0) this.kick(when, section === "drop" ? 1 : 0.8);
    if (section !== "break" && section !== "intro" && s16 % 4 === 2) this.hat(when, 0.18, section === "drop" ? 0.05 : 0.03);
    if (section === "drop" && s16 % 2 === 1) this.hat(when, 0.07, 0.02);
    if (section === "drop" && (s16 === 4 || s16 === 12)) this.clap(when, 0.5);
    if (section === "drop" && s16 % 4 !== 0) this.bass(when, root * (s16 % 4 === 2 ? 2 : 1), SIXTEENTH * 0.9, 0.5);
    if (section === "drop" && [0, 3, 6, 10, 12].includes(s16)) this.stab(when, CHORDS[bar % 4], 0.12);
    if ((section === "break" || section === "intro" || section === "build") && s16 === 0) this.pad(when, CHORDS[bar % 4], BEAT * 4, section === "build" ? 0.07 : 0.1);
    if (section === "build") {
      // Snare roll that speeds up toward the drop.
      const every = progress < 0.5 ? 8 : progress < 0.75 ? 4 : progress < 0.9 ? 2 : 1;
      if (s16 % every === 0 && !(lastBar && s16 >= 12)) this.clap(when, 0.15 + progress * 0.35);
      if (into === 0 && s16 === 0) this.riser(when, len * 4 * BEAT);
    }
    if (section === "drop" && into === 0 && s16 === 0) this.impact(when);
  }

  private env(when: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
    g.connect(this.master);
    return g;
  }

  private kick(when: number, vel: number): void {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(160, when);
    o.frequency.exponentialRampToValueAtTime(42, when + 0.11);
    o.connect(this.env(when, vel, 0.002, 0.38));
    o.start(when);
    o.stop(when + 0.45);
  }

  private noiseHit(when: number, type: BiquadFilterType, freq: number, q: number, peak: number, decay: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(this.env(when, peak, 0.001, decay));
    src.start(when, Math.random());
    src.stop(when + decay + 0.05);
  }

  private hat(when: number, peak: number, decay: number): void { this.noiseHit(when, "highpass", 7500, 0.7, peak, decay); }
  private clap(when: number, peak: number): void { this.noiseHit(when, "bandpass", 1600, 0.8, peak, 0.16); }

  private bass(when: number, freq: number, dur: number, peak: number): void {
    const o = this.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = freq;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(900, when);
    f.frequency.exponentialRampToValueAtTime(180, when + dur);
    o.connect(f).connect(this.env(when, peak, 0.005, dur));
    o.start(when);
    o.stop(when + dur + 0.05);
  }

  private stab(when: number, chord: number[], peak: number): void {
    for (const hz of chord) {
      const o = this.ctx.createOscillator();
      o.type = "square";
      o.frequency.value = hz * 2;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 3200;
      o.connect(f).connect(this.env(when, peak / chord.length, 0.004, 0.16));
      o.start(when);
      o.stop(when + 0.25);
    }
  }

  private pad(when: number, chord: number[], dur: number, peak: number): void {
    for (const hz of chord) for (const detune of [-8, 8]) {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz;
      o.detune.value = detune;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 1100;
      o.connect(f).connect(this.env(when, peak / 6, dur * 0.3, dur * 0.7));
      o.start(when);
      o.stop(when + dur + 0.1);
    }
  }

  private riser(when: number, dur: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 2;
    f.frequency.setValueAtTime(300, when);
    f.frequency.exponentialRampToValueAtTime(9000, when + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.22, when + dur * 0.97);
    g.gain.linearRampToValueAtTime(0, when + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(when);
    src.stop(when + dur);
  }

  private impact(when: number): void {
    this.noiseHit(when, "lowpass", 400, 0.5, 0.6, 1.2);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(90, when);
    o.frequency.exponentialRampToValueAtTime(30, when + 1);
    o.connect(this.env(when, 0.7, 0.005, 1.1));
    o.start(when);
    o.stop(when + 1.2);
  }

  // ------------------------------------------------------------------ show state

  update(dt: number): ShowState {
    const s = this.state;
    const t = Math.max(0, (this.pausedAt ?? this.ctx.currentTime) - this.startAt - (this.ctx.outputLatency || 0));
    const beatF = t / BEAT;
    const beat = Math.floor(beatF);
    const bar = Math.floor(beat / 4);
    const sec = sectionAtBar(bar);
    const live = this.bands.read();
    s.t = t;
    s.dt = dt;
    s.playing = this.pausedAt === null && this.startAt > 0;
    s.bpm = BPM;
    s.beat = beat;
    s.beatPhase = beatF - beat;
    s.bar = bar;
    s.barPhase = (beatF / 4) - bar;
    s.section = sec.section;
    s.sectionBar = sec.into;
    s.sectionBars = sec.len;
    s.toDrop = sec.section === "build" ? sec.len - sec.into - s.barPhase : null;
    s.scripted = true; // the demo knows its own plan
    const ease = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-dt / k));
    s.energy = ease(s.energy, live.energy, 0.12);
    s.bass = ease(s.bass, live.bass, 0.05);
    s.mid = ease(s.mid, live.mid, 0.08);
    s.treble = ease(s.treble, live.treble, 0.05);
    s.onBeat = beat !== this.lastBeat;
    s.onBar = bar !== this.lastBar;
    s.sectionStart = s.onBar && (this.lastSection !== sec.section || sec.into === 0);
    const kickNow = s.onBeat && (sec.section === "drop" || (sec.section === "build" && !(sec.into === sec.len - 1 && beat % 4 >= 2)) || (sec.section === "intro" && beat % 2 === 0));
    s.kick = kickNow ? 1 : s.kick * Math.pow(0.5, dt / 0.11);
    const line = LINES[sec.section]?.filter(([b]) => b <= sec.into).at(-1);
    s.lyric = line && sec.into - line[0] < 2 ? line[1] : null;
    if (!s.lyric) s.words = null;
    else if (s.onBar || !s.words) { const from = (bar - sec.into + line![0]) * 4 * BEAT; s.words = wordTimes(s.lyric, from, from + BEAT * 6); }
    this.lastBeat = beat;
    this.lastBar = bar;
    this.lastSection = sec.section;
    return s;
  }
}
