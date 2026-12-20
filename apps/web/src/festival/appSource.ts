/**
 * Drives the festival from the app's own player: the one <audio> element and its Web Audio graph.
 * Live listening gives energy and kicks; the song's show script (analysed once, shared by every
 * device on the station) gives exact beats, bars, sections and drops known in advance.
 */
import { api } from "../api/client";
import { analyserIfReady, audio } from "../player/engine";
import { type Playable, upcoming, usePlayer } from "../player/store";
import { LiveAnalysis } from "./liveSong";
import { type LyricLine, ScriptDriver } from "./scriptDriver";
import { showScriptFor } from "./showScript";
import type { ShowSource, ShowState } from "./types";

export class AppSource implements ShowSource {
  readonly label = "ChillStation player";
  private live = new LiveAnalysis(null, () => audio.currentTime, () => usePlayer.getState().playing && !audio.paused);
  private connected: AnalyserNode | null = null;
  private driver: ScriptDriver | null = null;
  private forKey: string | null = null;
  private unsub: () => void;

  constructor() {
    this.track(usePlayer.getState().current);
    this.unsub = usePlayer.subscribe((s, prev) => {
      if (s.current?.key !== prev.current?.key) {
        this.live.reset(); // a new song: forget the old tempo and sections
        this.track(s.current);
      }
    });
  }

  /** Load (or analyse) the show script for the song now playing, then warm up the next one. */
  private track(t: Playable | null): void {
    this.driver = null;
    this.forKey = t?.key ?? null;
    if (!t) return;
    void showScriptFor(t).then((script) => {
      if (script && this.forKey === t.key) {
        const driver = new ScriptDriver(script);
        this.driver = driver;
        if (typeof t.id === "number") {
          api.lyrics(t.id).then((l) => { if (this.driver === driver && l.synced) driver.setLyrics(parseLrc(l.synced)); }).catch(() => {});
        }
      }
      const st = usePlayer.getState();
      const next = st.upNext[0] ?? upcoming(st)[0]?.track;
      if (next) void showScriptFor(next);
    });
  }

  /** Is a show script driving the show right now? */
  get scripted(): boolean { return this.driver !== null; }

  update(dt: number): ShowState {
    // The vibe engine connects Web Audio after the first tap; pick it up as soon as it exists.
    const graph = analyserIfReady();
    const beat = graph && graph.context.state === "running" ? graph.beat : null;
    if (beat !== this.connected) {
      this.connected = beat;
      this.live.setAnalyser(beat);
    }
    const s = this.live.update(dt);
    if (this.driver) {
      // What we see should match what we hear: subtract the output latency.
      const latency = graph ? (graph.context.outputLatency || 0) + (graph.context.baseLatency || 0) : 0;
      this.driver.apply(s, Math.max(0, audio.currentTime - latency), dt, this.live.listening);
    } else {
      s.scripted = false;
      s.accent = false;
      s.lyric = null;
      s.vocal = s.mid;
    }
    return s;
  }

  dispose(): void { this.unsub(); }
}

/** [mm:ss.xx] lines → timed lines. Bracketed parts like "(Yeah!)" mark ad-libs. */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!tags.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of tags) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text, adlib: /\([^)]+\)/.test(text) });
  }
  return out.sort((a, b) => a.t - b.t);
}
