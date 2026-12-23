/**
 * Song analysis → show script. Pure TypeScript, no dependencies, runs in a web worker
 * (or Node for tests). Takes mono PCM and returns the song's plan:
 *   beats + downbeats  (onset envelope → tempo by autocorrelation → dynamic-programming beat tracker)
 *   sections           (bar-level self-similarity novelty + loudness jumps, snapped to phrases)
 *   drops              (a loud, bass-heavy section arriving after a quieter one)
 *   envelopes          (energy / bass / treble / vocal at 20 fps, for devices that can't listen live)
 *   accents            (sudden vocal shouts between the drum hits: ad-libs, for one-shot cues)
 */

export const SHOW_VERSION = 3;

export type SectionLabel = "intro" | "verse" | "chorus" | "build" | "drop" | "break" | "outro";

export interface ScriptSection { start: number; end: number; label: SectionLabel; energy: number }

export interface ShowScript {
  v: number;
  duration: number;
  bpm: number;
  beats: number[];      // seconds
  downbeats: number[];  // seconds (bar starts)
  sections: ScriptSection[];
  drops: { t: number; strength: number }[];
  env: { fps: number; energy: number[]; bass: number[]; treble: number[]; vocal: number[] }; // 0..255
  /** Times of vocal accents (ad-libs and shouts that stand out from the beat). */
  accents: number[];
  /** Integrated loudness, BS.1770-ish K-weighted (mono), in LUFS. −70 = silent/unknown. For loudness matching. */
  lufs: number;
}

const SR = 22050;
const N = 2048;
const HOP = 441; // 50 frames a second
const FPS = SR / HOP;

// ------------------------------------------------------------------ FFT

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

// ------------------------------------------------------------------ frame features

interface Frames {
  count: number;
  onset: Float64Array;   // spectral flux (all bands)
  lowFlux: Float64Array; // flux under 150 Hz (kicks)
  rms: Float64Array;     // dB
  low: Float64Array;     // dB, 30–150 Hz
  high: Float64Array;    // dB, 3–10 kHz
  voc: Float64Array;     // dB, 300 Hz–3.4 kHz (where voices live)
  vocFlux: Float64Array; // spectral flux in 500 Hz–3 kHz
  chroma: Float32Array;  // 12 per frame
}

function frames(pcm: Float32Array): Frames {
  const count = Math.max(1, Math.floor((pcm.length - N) / HOP) + 1);
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const bins = N / 2;
  const hz = SR / N;
  const lowA = Math.round(30 / hz), lowB = Math.round(150 / hz);
  const highA = Math.round(3000 / hz), highB = Math.round(10000 / hz);
  const topBin = Math.round(8000 / hz);
  const vocA = Math.round(300 / hz), vocB = Math.round(3400 / hz), vfA = Math.round(500 / hz), vfB = Math.round(3000 / hz);
  // pitch class for bins in 100 Hz–2 kHz
  const pc = new Int8Array(bins).fill(-1);
  for (let k = Math.round(100 / hz); k < Math.round(2000 / hz); k++) {
    const midi = 69 + 12 * Math.log2((k * hz) / 440);
    pc[k] = ((Math.round(midi) % 12) + 12) % 12;
  }
  const out: Frames = {
    count, onset: new Float64Array(count), lowFlux: new Float64Array(count), rms: new Float64Array(count),
    low: new Float64Array(count), high: new Float64Array(count), chroma: new Float32Array(count * 12),
    voc: new Float64Array(count), vocFlux: new Float64Array(count),
  };
  const re = new Float64Array(N), im = new Float64Array(N);
  let prev = new Float64Array(bins), cur = new Float64Array(bins);
  let prevLow = new Float64Array(bins), curLow = new Float64Array(bins);
  for (let f = 0; f < count; f++) {
    const off = f * HOP;
    let sq = 0;
    for (let i = 0; i < N; i++) {
      const v = pcm[off + i] ?? 0;
      sq += v * v;
      re[i] = v * win[i];
      im[i] = 0;
    }
    fft(re, im);
    let flux = 0, lflux = 0, lowE = 0, highE = 0, vocE = 0, vflux = 0;
    for (let k = 1; k < bins; k++) {
      const mag = Math.hypot(re[k], im[k]);
      const c = Math.log1p(100 * mag);
      cur[k] = c;
      const d = c - prev[k];
      if (d > 0 && k < topBin) flux += d;
      if (d > 0 && k >= vfA && k <= vfB) vflux += d;
      // kicks: linear energy rise in the sub band (a kick dwarfs an off-beat bass note here; log scaling would hide that)
      if (k >= lowA && k <= lowB) { curLow[k] = mag; const dl = mag - prevLow[k]; if (dl > 0) lflux += dl; }
      const p = mag * mag;
      if (k >= lowA && k <= lowB) lowE += p;
      else if (k >= highA && k <= highB) highE += p;
      if (k >= vocA && k <= vocB) vocE += p;
      if (pc[k] >= 0) out.chroma[f * 12 + pc[k]] += mag;
    }
    out.onset[f] = flux;
    out.lowFlux[f] = lflux;
    out.rms[f] = 10 * Math.log10(sq / N + 1e-10);
    out.low[f] = 10 * Math.log10(lowE + 1e-10);
    out.high[f] = 10 * Math.log10(highE + 1e-10);
    out.voc[f] = 10 * Math.log10(vocE + 1e-10);
    out.vocFlux[f] = vflux;
    [prev, cur] = [cur, prev];
    [prevLow, curLow] = [curLow, prevLow];
  }
  return out;
}

// ------------------------------------------------------------------ helpers

function movingAvg(x: Float64Array, half: number): Float64Array {
  const pre = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) pre[i + 1] = pre[i] + x[i];
  const out = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const a = Math.max(0, i - half), b = Math.min(x.length, i + half + 1);
    out[i] = (pre[b] - pre[a]) / (b - a);
  }
  return out;
}

function percentile(values: ArrayLike<number>, p: number): number {
  const a = Array.from(values).filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return 0;
  return a[Math.min(a.length - 1, Math.max(0, Math.round((p / 100) * (a.length - 1))))];
}

function normalizer(values: ArrayLike<number>, lo = 10, hi = 95): (v: number) => number {
  const a = percentile(values, lo), b = percentile(values, hi);
  return (v) => Math.max(0, Math.min(1, (v - a) / (b - a || 1)));
}

// ------------------------------------------------------------------ tempo + beats

function unitScale(x: Float64Array): Float64Array {
  let mean = 0;
  for (const v of x) mean += v;
  mean /= x.length || 1;
  let sd = 0;
  for (const v of x) sd += (v - mean) ** 2;
  sd = Math.sqrt(sd / (x.length || 1)) || 1;
  return x.map((v) => v / sd);
}

/** Onset strength: broadband flux plus kick-drum flux weighted higher, so the grid locks to kicks, not hi-hats. */
function onsetEnvelope(fr: Frames): Float64Array {
  const half = Math.round(FPS * 0.25);
  const broadAvg = movingAvg(fr.onset, half), lowAvg = movingAvg(fr.lowFlux, half);
  const broad = unitScale(fr.onset.map((v, i) => Math.max(0, v - broadAvg[i])));
  const low = unitScale(fr.lowFlux.map((v, i) => Math.max(0, v - lowAvg[i])));
  return broad.map((v, i) => 0.6 * v + 1.4 * low[i]);
}

/** Candidate beat periods (frames): the strongest autocorrelation peaks, nudged toward ~120 BPM. */
function tempoCandidates(env: Float64Array): { lag: number; prior: number }[] {
  const minLag = Math.floor((60 / 200) * FPS), maxLag = Math.ceil((60 / 60) * FPS);
  const ac = new Float64Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = lag; i < env.length; i++) s += env[i] * env[i - lag];
    ac[lag] = s / (env.length - lag);
  }
  const prior = (lag: number) => Math.exp(-0.5 * (Math.log2((60 * FPS) / lag / 120) / 0.9) ** 2);
  const peaks: { lag: number; score: number }[] = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (ac[lag] < ac[lag - 1] || ac[lag] < ac[lag + 1]) continue;
    peaks.push({ lag, score: (ac[lag] + 0.5 * (ac[Math.min(maxLag, lag * 2)] ?? 0)) * prior(lag) });
  }
  peaks.sort((x, y) => y.score - x.score);
  return peaks.slice(0, 5).map(({ lag }) => {
    const a = ac[lag - 1], b = ac[lag], c = ac[lag + 1];
    const d = a - 2 * b + c;
    const refined = lag + (d ? (0.5 * (a - c)) / d : 0);
    return { lag: refined, prior: prior(refined) };
  });
}

/** Onset strength at a (fractional) frame, allowing a frame of slop either side. */
function peakAt(env: Float64Array, f: number): number {
  const i = Math.round(f);
  return Math.max(env[i - 1] ?? 0, env[i] ?? 0, env[i + 1] ?? 0);
}

/**
 * Most produced music sits on a fixed grid (it was made in a DAW). Search tempo ±3% and every
 * phase for the constant grid that lands on the most onset energy across the whole song.
 */
function fixedGrid(env: Float64Array, period: number): { frames: number[]; score: number; contrast: number } {
  let best = { p: period, phase: 0, score: -Infinity };
  for (let p = period * 0.97; p <= period * 1.03; p += period * 0.0005) {
    for (let phase = 0; phase < p; phase += 0.5) {
      let s = 0;
      for (let f = phase; f < env.length; f += p) s += peakAt(env, f);
      if (s > best.score) best = { p, phase, score: s };
    }
  }
  const frames: number[] = [];
  let on = 0, off = 0;
  for (let f = best.phase; f < env.length; f += best.p) {
    frames.push(f);
    on += peakAt(env, f);
    off += (peakAt(env, f + best.p / 3) + peakAt(env, f + (2 * best.p) / 3)) / 2;
  }
  // A true beat grid lands on hits and misses the space between them (thirds catch 4:3 mistakes).
  const contrast = (on - off) / (frames.length || 1);
  return { frames, score: best.score, contrast };
}

/** Dynamic-programming beat tracker (Ellis 2007): beats land on onsets and keep the tempo. */
function trackBeats(env: Float64Array, period: number): number[] {
  const n = env.length;
  const score = new Float64Array(n), back = new Int32Array(n).fill(-1);
  const tight = 300;
  for (let t = 0; t < n; t++) {
    let best = 0, arg = -1;
    const from = Math.max(0, Math.floor(t - 2 * period)), to = Math.floor(t - period / 2);
    for (let p = from; p <= to; p++) {
      const s = score[p] - tight * Math.log((t - p) / period) ** 2;
      if (s > best || arg < 0) { best = s; arg = p; }
    }
    score[t] = env[t] + (arg >= 0 ? Math.max(0, best) : 0);
    back[t] = arg >= 0 && best > 0 ? arg : -1;
  }
  // best end within the last beat
  let end = n - 1;
  for (let t = Math.max(0, Math.floor(n - period)); t < n; t++) if (score[t] > score[end]) end = t;
  const beats: number[] = [];
  for (let t = end; t >= 0; t = back[t]) { beats.push(t); if (back[t] < 0) break; }
  beats.reverse();
  // fill gaps (silence) and extend to the edges with the tempo, so the grid covers the song
  const filled: number[] = [];
  for (let i = 0; i < beats.length; i++) {
    if (i > 0) for (let g = beats[i - 1] + period; g < beats[i] - period * 0.6; g += period) filled.push(g);
    filled.push(beats[i]);
  }
  while (filled.length && filled[0] - period > 0) filled.unshift(filled[0] - period);
  while (filled.length && filled[filled.length - 1] + period < n) filled.push(filled[filled.length - 1] + period);
  return filled;
}

// ------------------------------------------------------------------ sections

interface Bar { start: number; end: number; f0: number; f1: number; loud: number; low: number; high: number; flux: number; chroma: number[] }

function bars(fr: Frames, downbeatFrames: number[], totalFrames: number): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < downbeatFrames.length; i++) {
    const f0 = Math.max(0, Math.round(downbeatFrames[i]));
    const f1 = Math.min(totalFrames, Math.round(downbeatFrames[i + 1] ?? totalFrames));
    if (f1 - f0 < 2) continue;
    let loud = 0, low = 0, high = 0, flux = 0;
    const chroma = new Array(12).fill(0);
    for (let f = f0; f < f1; f++) {
      loud += fr.rms[f]; low += fr.low[f]; high += fr.high[f]; flux += fr.onset[f];
      for (let c = 0; c < 12; c++) chroma[c] += fr.chroma[f * 12 + c];
    }
    const n = f1 - f0;
    const norm = Math.hypot(...chroma) || 1;
    out.push({ start: f0 / FPS, end: f1 / FPS, f0, f1, loud: loud / n, low: low / n, high: high / n, flux: flux / n, chroma: chroma.map((v) => v / norm) });
  }
  return out;
}

function pickDownbeatPhase(fr: Frames, beatFrames: number[]): number {
  // Kicks on the one, and bars where things change (sections start on downbeats).
  let best = 0, bestScore = -Infinity;
  for (let phase = 0; phase < 4; phase++) {
    let kick = 0, change = 0, n = 0;
    for (let i = phase; i < beatFrames.length; i += 4) {
      const f = Math.round(beatFrames[i]);
      let m = 0;
      for (let d = -2; d <= 2; d++) m = Math.max(m, fr.lowFlux[f + d] ?? 0);
      kick += m;
      const a = fr.rms[Math.max(0, f - 25)] ?? 0, b = fr.rms[Math.min(fr.count - 1, f + 25)] ?? 0;
      change += Math.abs(b - a);
      n++;
    }
    const score = kick / (n || 1) + 0.4 * (change / (n || 1));
    if (score > bestScore) { bestScore = score; best = phase; }
  }
  return best;
}

function boundaries(bs: Bar[]): number[] {
  const n = bs.length;
  if (n < 8) return [0];
  const L = normalizer(bs.map((b) => b.loud)), Lo = normalizer(bs.map((b) => b.low)), H = normalizer(bs.map((b) => b.high));
  const F = normalizer(bs.map((b) => b.flux));
  const vec = bs.map((b) => [L(b.loud) * 1.5, Lo(b.low) * 1.5, H(b.high), F(b.flux), ...b.chroma.map((c) => c * 0.8)]);
  const sim = (a: number[], b: number[]) => {
    let d = 0;
    for (let i = 0; i < a.length; i++) d += (a[i] - b[i]) ** 2;
    return Math.exp(-d);
  };
  const W = 4;
  const nov = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    let s = 0;
    for (let a = -W; a < W; a++) for (let b = -W; b < W; b++) {
      const x = i + a, y = i + b;
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const sign = (a < 0) === (b < 0) ? 1 : -1;
      s += sign * sim(vec[x], vec[y]);
    }
    // loudness jump between the 2 bars before and after counts double (drops!)
    const before = (L(bs[i - 1].loud) + L(bs[Math.max(0, i - 2)].loud)) / 2;
    const after = (L(bs[i].loud) + L(bs[Math.min(n - 1, i + 1)].loud)) / 2;
    nov[i] = Math.max(0, s) + 6 * Math.abs(after - before);
  }
  const mean = nov.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(nov.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const peaks: { i: number; v: number }[] = [];
  for (let i = 2; i < n - 1; i++) {
    let isMax = true;
    for (let d = -2; d <= 2; d++) if (d && nov[i + d] !== undefined && nov[i + d] > nov[i]) isMax = false;
    if (isMax && nov[i] > mean + 0.3 * sd) peaks.push({ i, v: nov[i] });
  }
  // Prefer phrase lines: move a boundary by one bar onto a multiple of 4 when that's nearly as strong.
  const snapped = peaks.map(({ i, v }) => {
    if (i % 4 === 0) return { i, v };
    for (const d of [-1, 1]) {
      const j = i + d;
      if (j % 4 === 0 && nov[j] >= v * 0.7) return { i: j, v };
    }
    return { i, v };
  });
  // strongest first, at least 4 bars apart
  snapped.sort((a, b) => b.v - a.v);
  const chosen: number[] = [];
  for (const p of snapped) if (chosen.every((c) => Math.abs(c - p.i) >= 4)) chosen.push(p.i);
  const cuts = [0, ...chosen.sort((a, b) => a - b), n];
  // Real sections rarely run past 16 bars: split long ones at their strongest change, on a phrase line if possible.
  for (let k = 0; k < cuts.length - 1; k++) {
    const a = cuts[k], b = cuts[k + 1];
    if (b - a <= 16) continue;
    let best = -1, bestV = -Infinity;
    for (let j = a + 4; j <= b - 4; j++) {
      const v = nov[j] * ((j - a) % 4 === 0 ? 1.5 : 1);
      if (v > bestV) { bestV = v; best = j; }
    }
    if (best > 0) { cuts.splice(k + 1, 0, best); k--; }
  }
  return cuts.slice(0, -1);
}

function label(bs: Bar[], starts: number[], duration: number): { sections: ScriptSection[]; drops: { t: number; strength: number }[] } {
  const L = normalizer(bs.map((b) => b.loud), 5, 98), Lo = normalizer(bs.map((b) => b.low), 5, 98);
  const segs = starts.map((s, k) => {
    const e = starts[k + 1] ?? bs.length;
    const slice = bs.slice(s, e);
    const loud = slice.reduce((a, b) => a + L(b.loud), 0) / slice.length;
    const low = slice.reduce((a, b) => a + Lo(b.low), 0) / slice.length;
    const half = Math.max(1, Math.floor(slice.length / 2));
    const rise = slice.slice(half).reduce((a, b) => a + L(b.loud), 0) / (slice.length - half || 1)
      - slice.slice(0, half).reduce((a, b) => a + L(b.loud), 0) / half;
    return { s, e, loud, low, rise, label: "verse" as SectionLabel, strength: 0 };
  });
  const louds = segs.map((g) => g.loud);
  const hiCut = percentile(louds, 70), midCut = percentile(louds, 45);
  segs.forEach((g, k) => {
    const prev = segs[k - 1];
    const jump = prev ? g.loud - prev.loud : 0;
    if (g.loud < 0.3 && g.low < 0.45 && k > 0 && k < segs.length - 1) g.label = "break";
    // a drop: loud + bassy after a quieter part, or any huge jump in energy (a beat switch)
    else if (prev && g.low >= 0.6 && ((g.loud >= hiCut && g.loud > 0.5 && jump > 0.1) || (g.loud > 0.5 && jump >= 0.25 && g.low - prev.low >= 0.15))) {
      g.label = "drop";
      g.strength = Math.min(1, jump * 2 + g.low * 0.4);
    } else if (g.loud >= hiCut) g.label = "chorus";
    else if (g.loud >= midCut) g.label = "verse";
    else g.label = k === 0 ? "intro" : k === segs.length - 1 ? "outro" : "verse";
  });
  // Two drops in a row: the quieter, lighter first one was really the build into the second.
  for (let k = 1; k < segs.length; k++) {
    const a = segs[k - 1], b = segs[k];
    if (a.label === "drop" && b.label === "drop") {
      if (b.loud + b.low >= a.loud + a.low) { a.label = "build"; b.strength = Math.max(b.strength, a.strength); }
      else b.label = "chorus";
    }
  }
  // No clear drop? The biggest jump into a loud part still counts (weaker), so every song gets a moment.
  if (!segs.some((g) => g.label === "drop")) {
    let best = -1, bestJump = 0.08;
    segs.forEach((g, k) => { if (k && g.loud >= hiCut && g.loud - segs[k - 1].loud > bestJump) { bestJump = g.loud - segs[k - 1].loud; best = k; } });
    if (best > 0) { segs[best].label = "drop"; segs[best].strength = Math.min(1, bestJump * 1.5); }
  }
  // The section before a drop that rises (or is quieter) is the build.
  segs.forEach((g, k) => {
    const next = segs[k + 1];
    if (next?.label === "drop" && g.label !== "drop" && (g.rise > 0.03 || g.loud < next.loud - 0.15)) g.label = "build";
  });
  if (segs.length > 1 && segs[0].label === "verse" && segs[0].loud < midCut + 0.05) segs[0].label = "intro";
  const last = segs[segs.length - 1];
  if (segs.length > 2 && last.label !== "drop" && last.loud < midCut) last.label = "outro";
  const sections = segs.map((g) => ({
    start: Math.round(bs[g.s].start * 1000) / 1000,
    end: Math.round((g.e < bs.length ? bs[g.e].start : duration) * 1000) / 1000,
    label: g.label,
    energy: Math.round(g.loud * 100) / 100,
  }));
  const drops = segs.filter((g) => g.label === "drop").map((g) => ({ t: bs[g.s].start, strength: g.strength }));
  return { sections, drops };
}

// ------------------------------------------------------------------ vocal accents

/**
 * Ad-libs and shouts: moments where the voice band jumps far above its recent level while
 * the drums are quiet (off the beat grid). No stems needed; good enough to fire one-shot cues.
 */
function accents(fr: Frames, beatFrames: number[]): number[] {
  const x = fr.vocFlux, n = fr.count;
  // how much more the voice band moved than everything else did (drum hits move everything)
  const ratio = new Float64Array(n);
  for (let i = 0; i < n; i++) ratio[i] = x[i] / (fr.onset[i] - x[i] + 1);
  const avg = movingAvg(ratio, FPS * 2);
  let sd = 0;
  for (let i = 0; i < n; i++) sd += (ratio[i] - avg[i]) ** 2;
  sd = Math.sqrt(sd / (n || 1)) || 1;
  const nearBeat = new Uint8Array(n);
  for (const b of beatFrames) for (let d = -3; d <= 3; d++) { const j = Math.round(b) + d; if (j >= 0 && j < n) nearBeat[j] = 1; }
  const loud = percentile(fr.voc, 40);
  const cand: { i: number; v: number }[] = [];
  for (let i = 1; i < n - 1; i++) {
    const v = (ratio[i] - avg[i]) / sd;
    if (v > 3 && ratio[i] >= ratio[i - 1] && ratio[i] >= ratio[i + 1] && !nearBeat[i] && fr.voc[i] > loud) cand.push({ i, v });
  }
  cand.sort((a, b) => b.v - a.v);
  const chosen: number[] = [];
  const minGap = FPS * 1.5, maxCount = Math.ceil(n / (FPS * 4));
  for (const c of cand) {
    if (chosen.length >= maxCount) break;
    if (chosen.every((j) => Math.abs(j - c.i) >= minGap)) chosen.push(c.i);
  }
  return chosen.sort((a, b) => a - b);
}

// ------------------------------------------------------------------ loudness (BS.1770-ish)

interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

/** RBJ high-shelf — stage 1 of ITU-R BS.1770 K-weighting (fc≈1682 Hz, +4 dB). */
function highShelf(fc: number, gainDb: number, q: number, sr: number): Biquad {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * fc) / sr;
  const cos = Math.cos(w0), sin = Math.sin(w0);
  const alpha = sin / (2 * q);
  const ap = A + 1, am = A - 1, tsa = 2 * Math.sqrt(A) * alpha;
  const b0 = A * (ap + am * cos + tsa);
  const b1 = -2 * A * (am + ap * cos);
  const b2 = A * (ap + am * cos - tsa);
  const a0 = ap - am * cos + tsa;
  const a1 = 2 * (am - ap * cos);
  const a2 = ap - am * cos - tsa;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** RBJ high-pass — stage 2 of K-weighting (RLB, fc≈38 Hz). */
function highPass(fc: number, q: number, sr: number): Biquad {
  const w0 = (2 * Math.PI * fc) / sr;
  const cos = Math.cos(w0), sin = Math.sin(w0);
  const alpha = sin / (2 * q);
  const b0 = (1 + cos) / 2, b1 = -(1 + cos), b2 = (1 + cos) / 2;
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

function biquad(x: Float32Array, f: Biquad): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const yi = f.b0 * xi + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1; x1 = xi; y2 = y1; y1 = yi;
    y[i] = yi;
  }
  return y;
}

/**
 * Integrated loudness in LUFS (BS.1770-style: K-weight → 400 ms blocks, 75% overlap →
 * absolute −70 LUFS gate → relative −10 LU gate). Mono, at the analysis rate — not a certified
 * meter, but consistent enough across songs to match their loudness. Returns −70 if effectively silent.
 */
function integratedLoudness(pcm: Float32Array, sr: number): number {
  if (pcm.length < sr * 0.4) return -70;
  const k = biquad(biquad(pcm, highShelf(1681.97, 3.9993, Math.SQRT1_2, sr)), highPass(38.135, 0.5, sr));
  const block = Math.round(sr * 0.4), step = Math.round(block / 4); // 75% overlap
  const loud: number[] = []; // per-block loudness
  const ms: number[] = [];   // per-block mean square (kept for gated re-mean)
  for (let start = 0; start + block <= k.length; start += step) {
    let sq = 0;
    for (let i = start; i < start + block; i++) sq += k[i] * k[i];
    const mean = sq / block;
    ms.push(mean);
    loud.push(-0.691 + 10 * Math.log10(mean + 1e-12));
  }
  if (!loud.length) return -70;
  const absGated = ms.filter((_, i) => loud[i] > -70);
  if (!absGated.length) return -70;
  const absMean = absGated.reduce((a, b) => a + b, 0) / absGated.length;
  const relGate = -0.691 + 10 * Math.log10(absMean + 1e-12) - 10;
  const relGated = ms.filter((_, i) => loud[i] > -70 && loud[i] > relGate);
  const use = relGated.length ? relGated : absGated;
  const mean = use.reduce((a, b) => a + b, 0) / use.length;
  return Math.round((-0.691 + 10 * Math.log10(mean + 1e-12)) * 10) / 10;
}

// ------------------------------------------------------------------ main

/** Analyse mono PCM at 22 050 Hz (resample before calling). */
export function analyze(pcm: Float32Array): ShowScript {
  const duration = pcm.length / SR;
  const fr = frames(pcm);
  const env = onsetEnvelope(fr);
  // Each tempo candidate gets a steady grid; the one that lands cleanest on the hits wins.
  let grid = { frames: [] as number[], score: 0, contrast: -Infinity };
  let period = 0, bestRank = -Infinity;
  for (const c of tempoCandidates(env)) {
    const g = fixedGrid(env, c.lag);
    const rank = g.contrast * Math.pow(c.prior, 0.3);
    if (rank > bestRank) { bestRank = rank; grid = g; period = g.frames.length > 1 ? (g.frames[g.frames.length - 1] - g.frames[0]) / (g.frames.length - 1) : c.lag; }
  }
  if (!period) period = FPS / 2;
  const free = trackBeats(env, period);
  const freeScore = free.reduce((s, f) => s + peakAt(env, f), 0);
  // Prefer the steady grid unless a free-running path (live recordings, tempo changes) clearly fits better.
  const beatFrames = grid.score >= freeScore * 0.92 ? grid.frames : free;
  const phase = pickDownbeatPhase(fr, beatFrames);
  const downFrames = beatFrames.filter((_, i) => i % 4 === phase);
  const bs = bars(fr, downFrames, fr.count);
  const { sections, drops } = bs.length ? label(bs, boundaries(bs), duration) : { sections: [], drops: [] };

  // 20 fps envelopes for script-driven shows (phones without live audio access)
  const step = Math.round(FPS / 20);
  const nE = normalizer(fr.rms, 5, 99), nB = normalizer(fr.low, 5, 99), nT = normalizer(fr.high, 5, 99), nV = normalizer(fr.voc, 20, 99);
  const energy: number[] = [], bass: number[] = [], treble: number[] = [], vocal: number[] = [];
  for (let f = 0; f < fr.count; f += step) {
    let e = 0, b = 0, t = 0, v = 0;
    const end = Math.min(fr.count, f + step);
    for (let g = f; g < end; g++) { e = Math.max(e, nE(fr.rms[g])); b = Math.max(b, nB(fr.low[g])); t = Math.max(t, nT(fr.high[g])); v = Math.max(v, nV(fr.voc[g])); }
    energy.push(Math.round(e * 255)); bass.push(Math.round(b * 255)); treble.push(Math.round(t * 255)); vocal.push(Math.round(v * 255));
  }
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return {
    v: SHOW_VERSION,
    duration: r3(duration),
    bpm: Math.round(((60 * FPS) / period) * 10) / 10,
    beats: beatFrames.map((f) => r3(f / FPS + N / 2 / SR)),
    downbeats: downFrames.map((f) => r3(f / FPS + N / 2 / SR)),
    sections: sections.map((s) => ({ ...s, start: r3(s.start + N / 2 / SR), end: r3(s.end + N / 2 / SR) })),
    drops: drops.map((d) => ({ t: r3(d.t + N / 2 / SR), strength: Math.round(d.strength * 100) / 100 })),
    env: { fps: FPS / step, energy, bass, treble, vocal },
    accents: accents(fr, beatFrames).map((f) => r3(f / FPS + N / 2 / SR)),
    lufs: integratedLoudness(pcm, SR),
  };
}

export const ANALYSIS_RATE = SR;
