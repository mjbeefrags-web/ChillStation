/**
 * Live listening, shared by the lab and the app: finds kicks, locks a tempo, counts bars
 * and guesses sections from loudness (no pre-analysis yet: that's the backend pipeline in
 * doc 02 §4a, which will make drops exact).
 *   drop  = loud with strong bass, right after a quieter stretch
 *   break = clearly quieter than the song's average
 *   build = coming back up from a break, or settling after a drop
 */
import { Bands, emptyState, type Section, type ShowSource, type ShowState } from "./types";

export class LiveAnalysis {
  private bands: Bands | null;
  readonly state: ShowState = emptyState();
  private prevBassDb = -100;
  private flux: number[] = [];
  private intervals: number[] = [];
  private lastKick = -1;
  private beatLen = 60 / 120;
  private beatAnchor = 0;
  private lastBeat = -1;
  private slow = 0.3;
  private fast = 0.3;
  private section: Section = "intro";
  private sectionStartBar = 0;
  private holdUntil = 0;
  private gentleT = 0;

  constructor(analyser: AnalyserNode | null, private time: () => number, private playing: () => boolean) {
    this.bands = analyser ? new Bands(analyser) : null;
  }

  /** Reset tempo and sections (a new song started). */
  reset(): void {
    this.intervals.length = 0;
    this.flux.length = 0;
    this.lastKick = -1;
    this.section = "intro";
    this.sectionStartBar = 0;
    this.holdUntil = 0;
    this.slow = this.fast = 0.3;
  }

  /** Hearing real audio (not the gentle fallback)? */
  get listening(): boolean { return this.bands !== null; }

  setAnalyser(analyser: AnalyserNode | null): void {
    this.bands = analyser ? new Bands(analyser) : null;
  }

  update(dt: number): ShowState {
    const s = this.state;
    const t = this.time();
    const playing = this.playing();
    const ease = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-dt / k));
    s.dt = dt;
    s.t = t;
    s.playing = playing;
    s.onBeat = s.onBar = s.sectionStart = false;

    if (!this.bands) {
      // Gentle: no audio access (iPhone, Calm motion, before the first tap). Breathe, never fake a beat.
      this.gentleT += playing ? dt : 0;
      const breath = 0.5 + 0.5 * Math.sin(this.gentleT * (Math.PI * 2) / 7);
      s.energy = ease(s.energy, playing ? 0.25 + breath * 0.2 : 0.08, 0.5);
      s.bass = ease(s.bass, playing ? 0.2 + breath * 0.15 : 0, 0.5);
      s.mid = s.treble = s.energy * 0.6;
      s.kick *= Math.pow(0.5, dt / 0.11);
      s.beatPhase = (this.gentleT / 2) % 1;
      s.section = playing ? "intro" : "break";
      s.sectionBar = 0;
      s.sectionBars = 8;
      s.toDrop = null;
      return s;
    }

    const live = this.bands.read();
    s.energy = ease(s.energy, live.energy, 0.12);
    s.bass = ease(s.bass, live.bass, 0.05);
    s.mid = ease(s.mid, live.mid, 0.08);
    s.treble = ease(s.treble, live.treble, 0.05);

    // Kicks: a jump in bass level well above the recent jumps.
    const f = Math.max(0, live.bassDb - this.prevBassDb);
    this.prevBassDb = live.bassDb;
    this.flux.push(f);
    if (this.flux.length > 60) this.flux.shift();
    const mean = this.flux.reduce((a, b) => a + b, 0) / this.flux.length;
    const sd = Math.sqrt(this.flux.reduce((a, b) => a + (b - mean) ** 2, 0) / this.flux.length);
    const isKick = playing && f > mean + 1.5 * sd && f > 2.5 && t - this.lastKick > 0.27;
    if (isKick) {
      const gap = t - this.lastKick;
      if (gap > 0.27 && gap < 1.5) {
        this.intervals.push(gap);
        if (this.intervals.length > 16) this.intervals.shift();
        const sorted = [...this.intervals].sort((a, b) => a - b);
        let med = sorted[Math.floor(sorted.length / 2)];
        while (med > 0.6) med /= 2;
        while (med < 0.33) med *= 2;
        if (this.intervals.length >= 6) this.beatLen = this.beatLen * 0.8 + med * 0.2;
      }
      this.lastKick = t;
      // Phase-lock: pull the beat grid toward real kicks.
      const off = (((t - this.beatAnchor) / this.beatLen) % 1 + 1) % 1;
      const err = off > 0.5 ? off - 1 : off;
      if (Math.abs(err) < 0.25) this.beatAnchor += err * this.beatLen * 0.3;
      else this.beatAnchor = t;
    }
    s.kick = isKick ? 1 : s.kick * Math.pow(0.5, dt / 0.11);

    const beatF = Math.max(0, (t - this.beatAnchor) / this.beatLen + 1000);
    const beat = Math.floor(beatF);
    const bar = Math.floor(beat / 4);
    s.bpm = Math.round(60 / this.beatLen);
    s.onBeat = beat !== this.lastBeat && playing;
    s.beat = beat;
    s.beatPhase = beatF - beat;
    s.onBar = s.onBeat && beat % 4 === 0;
    s.bar = bar;
    s.barPhase = beatF / 4 - bar;
    this.lastBeat = beat;

    // Sections from slow vs fast energy.
    const loud = live.energy * 0.6 + live.bass * 0.4;
    this.slow = ease(this.slow, loud, 10);
    this.fast = ease(this.fast, loud, 1.5);
    let next = this.section;
    if (t > this.holdUntil) {
      if (this.fast > this.slow * 1.12 && live.bass > 0.55 && this.section !== "drop") next = "drop";
      else if (this.fast < this.slow * 0.7) next = "break";
      else if (this.section === "break" && this.fast > this.slow * 0.85) next = "build";
      else if (this.section === "drop" && this.fast < this.slow * 0.85) next = "build";
      else if (this.section === "intro" && t > 8) next = "build";
    }
    if (next !== this.section && (s.onBar || next === "drop")) {
      this.section = next;
      this.sectionStartBar = bar;
      this.holdUntil = t + (next === "drop" ? 12 : 4);
      s.sectionStart = true;
    }
    s.section = this.section;
    s.sectionBar = Math.max(0, bar - this.sectionStartBar);
    s.sectionBars = this.section === "drop" ? 16 : 8;
    s.toDrop = null;
    return s;
  }
}

/** A song file from disk (the lab's "Your song" button). */
export class LiveSong implements ShowSource {
  readonly label: string;
  readonly ctx: AudioContext;
  readonly audio: HTMLAudioElement;
  private live: LiveAnalysis;

  constructor(file: File) {
    this.label = file.name.replace(/\.[^.]+$/, "");
    this.ctx = new AudioContext();
    this.audio = new Audio(URL.createObjectURL(file));
    const src = this.ctx.createMediaElementSource(this.audio);
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.35;
    src.connect(analyser).connect(this.ctx.destination);
    this.live = new LiveAnalysis(analyser, () => this.audio.currentTime, () => !this.audio.paused);
  }

  start(): void { void this.ctx.resume(); void this.audio.play(); }
  togglePause(): boolean {
    if (this.audio.paused) { void this.audio.play(); return true; }
    this.audio.pause();
    return false;
  }
  stop(): void { this.audio.pause(); URL.revokeObjectURL(this.audio.src); void this.ctx.close(); }
  update(dt: number): ShowState { return this.live.update(dt); }
}
