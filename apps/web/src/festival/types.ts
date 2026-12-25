/** Shared types for the festival engine. */
import type { RunBack, Word } from "./setlist";

export type Section = "intro" | "verse" | "chorus" | "build" | "drop" | "break" | "outro";

/** Everything the show knows about the music this frame. */
export interface ShowState {
  t: number; // seconds into the song
  dt: number; // seconds since the last frame
  playing: boolean;
  bpm: number;
  beat: number; // whole beats since the start
  beatPhase: number; // 0..1 inside the current beat
  bar: number; // whole bars since the start
  barPhase: number; // 0..1 inside the current bar
  section: Section;
  sectionBar: number; // bars into this section
  sectionBars: number; // length of this section in bars (best guess when live)
  toDrop: number | null; // bars until the next drop, when known
  /** true when beats, bars and drops come from a show script (exact), false when guessed live */
  scripted: boolean;
  energy: number; // 0..1 overall loudness
  bass: number; // 0..1
  mid: number; // 0..1
  treble: number; // 0..1
  kick: number; // 0..1, jumps to 1 on a kick and decays
  vocal: number; // 0..1 how much voice is in the mix (from the show script)
  /** The lyric line being sung now (synced lyrics). */
  lyric: string | null;
  /** The same line, word by word, with the moment each is sung. */
  words: Word[] | null;
  // One-frame events
  onBeat: boolean;
  onBar: boolean;
  sectionStart: boolean;
  /** An ad-lib or shout just landed (show script + lyrics). */
  accent: boolean;
}

/** Anything that can drive the show: the demo synth, or a song analysed live. */
export interface ShowSource {
  update(dt: number): ShowState;
  readonly label: string;
  /** "Run it back" from here, if there's a drop to run back. `level` is how many times it's been asked for. */
  runBack?(level: number): RunBack | null;
  /** Do it: the jump happens on the bar line in the plan. */
  jump?(plan: RunBack): void;
}

export function emptyState(): ShowState {
  return {
    t: 0, dt: 0, playing: false, bpm: 126, beat: 0, beatPhase: 0, bar: 0, barPhase: 0,
    section: "intro", sectionBar: 0, sectionBars: 4, toDrop: null, scripted: false,
    energy: 0, bass: 0, mid: 0, treble: 0, kick: 0, vocal: 0, lyric: null, words: null, onBeat: false, onBar: false, sectionStart: false, accent: false,
  };
}

/** Reads bass / mid / treble / energy from an analyser, in a stable 0..1 range. */
export class Bands {
  private freq: Float32Array<ArrayBuffer>;
  private wave: Float32Array<ArrayBuffer>;
  private hz: number;
  constructor(private analyser: AnalyserNode) {
    this.freq = new Float32Array(analyser.frequencyBinCount);
    this.wave = new Float32Array(analyser.fftSize);
    this.hz = analyser.context.sampleRate / analyser.fftSize;
  }
  private avg(fromHz: number, toHz: number): number {
    const a = Math.max(1, Math.floor(fromHz / this.hz));
    const b = Math.max(a + 1, Math.min(this.freq.length, Math.ceil(toHz / this.hz)));
    let s = 0;
    for (let i = a; i < b; i++) s += this.freq[i];
    return s / (b - a);
  }
  read(): { energy: number; bass: number; mid: number; treble: number; bassDb: number } {
    this.analyser.getFloatFrequencyData(this.freq);
    this.analyser.getFloatTimeDomainData(this.wave);
    let sq = 0;
    for (const v of this.wave) sq += v * v;
    const db = 10 * Math.log10(sq / this.wave.length || 1e-12);
    const bassDb = this.avg(40, 160);
    const c = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
    return {
      energy: c((db + 34) / 26),
      bass: c((bassDb + 62) / 38),
      mid: c((this.avg(400, 2500) + 75) / 38),
      treble: c((this.avg(4000, 12000) + 90) / 40),
      bassDb,
    };
  }
}
