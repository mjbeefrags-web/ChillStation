/**
 * Plays the show from a song's show script: exact beats and bars, labelled sections, and
 * drops known in advance, so the director can build tension *before* the drop lands.
 * Energy and kicks come from live listening when we can hear the audio; otherwise from the
 * script's own envelopes (phones, Calm mode, before the first tap).
 */
import type { ScriptSection, ShowScript } from "./analysis/analyze";
import { type Word, wordTimes } from "./setlist";
import type { Section, ShowState } from "./types";

/** How far ahead of a drop the build-up starts: 16 bars, but never more than ~25 s (half-time songs). */
const BUILD_BARS = 16;
const BUILD_SECONDS = 25;

interface Window { start: number; startBar: number; drop: number; dropBar: number }

/** A synced lyric line. adlib = it carries a (bracketed) ad-lib. */
export interface LyricLine { t: number; text: string; adlib: boolean }

/** How long a finished line stays up before the Band goes back to its pattern. */
const LINGER = 8;

export class ScriptDriver {
  private windows: Window[] = [];
  private lastBeat = -1;
  private lastBar = -1;
  private lastKey = "";
  private kick = 0;
  private accents: number[];
  private lastT = -1;
  private lines: LyricLine[] = [];
  private times: number[] = [];
  private words: Word[][] = [];

  constructor(readonly script: ShowScript) {
    this.accents = [...(script.accents ?? [])];
    const db = script.downbeats;
    const dropSections = script.sections.filter((s) => s.label === "drop");
    for (const d of script.drops) {
      const dropBar = nearest(db, d.t);
      // never start a build inside the previous drop
      const prevDropEnd = dropSections.filter((s) => s.end <= d.t + 0.01).reduce((m, s) => Math.max(m, s.end), 0);
      const barLen = db.length > 1 ? (db[db.length - 1] - db[0]) / (db.length - 1) : 2;
      const bars = Math.max(4, Math.min(BUILD_BARS, Math.round(BUILD_SECONDS / barLen)));
      let startBar = Math.max(0, dropBar - bars);
      while (startBar < dropBar && db[startBar] < prevDropEnd - 0.05) startBar++;
      if (dropBar - startBar >= 2) this.windows.push({ start: db[startBar], startBar, drop: d.t, dropBar });
    }
  }

  /** Synced lyrics: the Band shows the current line; bracketed ad-libs become cues too. */
  setLyrics(lines: LyricLine[]): void {
    this.lines = lines;
    this.times = lines.map((l) => l.t);
    this.words = lines.map((l, i) => wordTimes(l.text, l.t, lines[i + 1]?.t ?? l.t + 6));
    const extra: number[] = [];
    lines.forEach((l, i) => {
      if (!l.adlib) return;
      const next = lines[i + 1]?.t ?? l.t + 3;
      extra.push(l.t + Math.min(2.5, (next - l.t) * 0.65)); // ad-libs answer the line, near its end
    });
    this.accents = [...(this.script.accents ?? []), ...extra].sort((a, b) => a - b);
  }

  /** Fill timing + structure into `s` (energy/kick already set by live listening when `live`). */
  apply(s: ShowState, t: number, dt: number, live: boolean): void {
    const { beats, downbeats } = this.script;
    s.scripted = true;
    s.t = t;
    s.onBeat = s.onBar = s.sectionStart = s.accent = false;
    // Ad-lib accents crossed since last frame (not after a seek)
    if (s.playing && this.lastT >= 0 && t > this.lastT && t - this.lastT < 0.5) {
      const i = floorIndex(this.accents, t);
      s.accent = i >= 0 && this.accents[i] > this.lastT;
    }
    this.lastT = t;
    // Current lyric line (hidden in long gaps)
    const li = floorIndex(this.times, t);
    const line = li >= 0 ? this.lines[li] : null;
    const lineEnd = this.lines[li + 1]?.t ?? (line ? line.t + 6 : 0);
    s.lyric = line && line.text && t - line.t < LINGER && t < lineEnd ? line.text : null;
    s.words = s.lyric ? this.words[li] : null;
    {
      const env = this.script.env;
      const arr = env.vocal ?? [];
      const x = t * env.fps, i = Math.floor(x);
      const target = s.playing ? ((arr[i] ?? 0) + ((arr[i + 1] ?? arr[i] ?? 0) - (arr[i] ?? 0)) * (x - i)) / 255 : 0;
      s.vocal += (target - s.vocal) * (1 - Math.exp(-dt / 0.1));
    }
    if (!beats.length) return;

    // Beats: exact positions from the script, extrapolated past the ends.
    const period = beats.length > 1 ? (beats[beats.length - 1] - beats[0]) / (beats.length - 1) : 0.5;
    const bi = floorIndex(beats, t);
    const b0 = bi >= 0 ? beats[bi] : beats[0] - period * Math.ceil((beats[0] - t) / period);
    const b1 = beats[bi + 1] ?? b0 + period;
    const beat = bi >= 0 ? bi : -Math.ceil((beats[0] - t) / period);
    s.beat = beat;
    s.beatPhase = clamp01((t - b0) / (b1 - b0 || period));
    s.bpm = Math.round(60 / (b1 - b0 || period));
    s.onBeat = s.playing && beat !== this.lastBeat && this.lastBeat !== -1;
    this.lastBeat = beat;

    const di = floorIndex(downbeats, t);
    const d0 = di >= 0 ? downbeats[di] : 0;
    const d1 = downbeats[di + 1] ?? d0 + period * 4;
    s.bar = Math.max(0, di);
    s.barPhase = clamp01((t - d0) / (d1 - d0 || period * 4));
    s.onBar = s.playing && di !== this.lastBar && this.lastBar !== -1 && di >= 0;
    this.lastBar = di;

    // Structure: inside a build window the show builds, whatever the label says.
    const w = this.windows.find((x) => t >= x.start && t < x.drop);
    const sec = sectionAt(this.script.sections, t);
    let section: Section;
    let key: string;
    if (w) {
      section = "build";
      s.sectionBar = Math.max(0, di - w.startBar);
      s.sectionBars = w.dropBar - w.startBar;
      key = `build@${w.drop}`;
    } else {
      section = sec ? mapLabel(sec.label) : "intro";
      const startBar = sec ? nearest(downbeats, sec.start) : 0;
      const endBar = sec ? nearest(downbeats, sec.end) : startBar + 8;
      s.sectionBar = Math.max(0, di - startBar);
      s.sectionBars = Math.max(1, endBar - startBar);
      key = `${section}@${sec?.start ?? 0}`;
    }
    s.section = section;
    s.sectionStart = key !== this.lastKey && this.lastKey !== "";
    this.lastKey = key;

    const next = this.script.drops.find((d) => d.t > t);
    const barLen = d1 - d0 || period * 4;
    s.toDrop = next && next.t - t < barLen * 64 ? (next.t - t) / barLen : null;

    // No live audio: drive energy from the script and put a kick on strong beats.
    if (!live) {
      const env = this.script.env;
      const at = (arr: number[]) => {
        const x = t * env.fps, i = Math.floor(x);
        const a = arr[i] ?? 0, b = arr[i + 1] ?? a;
        return (a + (b - a) * (x - i)) / 255;
      };
      const ease = (cur: number, target: number, k: number) => cur + (target - cur) * (1 - Math.exp(-dt / k));
      s.energy = ease(s.energy, s.playing ? at(env.energy) : 0.05, 0.08);
      s.bass = ease(s.bass, s.playing ? at(env.bass) : 0, 0.05);
      s.treble = ease(s.treble, s.playing ? at(env.treble) : 0, 0.05);
      s.mid = (s.energy + s.treble) / 2;
      this.kick *= Math.pow(0.5, dt / 0.11);
      if (s.onBeat && at(env.bass) > 0.45) this.kick = Math.min(1, 0.4 + at(env.bass));
      s.kick = this.kick;
    }
  }
}

/** Outside its build window a "build" section plays like a verse (the window handles the build-up). */
function mapLabel(l: ScriptSection["label"]): Section {
  return l === "build" ? "verse" : l;
}

function sectionAt(sections: ScriptSection[], t: number): ScriptSection | undefined {
  return sections.find((s) => t >= s.start && t < s.end) ?? (t < (sections[0]?.start ?? 0) ? sections[0] : sections[sections.length - 1]);
}

/** Index of the last element <= t, or -1. */
function floorIndex(a: number[], t: number): number {
  let lo = 0, hi = a.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

function nearest(a: number[], t: number): number {
  const i = floorIndex(a, t);
  if (i < 0) return 0;
  return i + 1 < a.length && a[i + 1] - t < t - a[i] ? i + 1 : i;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
