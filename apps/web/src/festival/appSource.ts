/** Drives the festival from the app's own player: the one <audio> element and its Web Audio graph. */
import { analyserIfReady, audio } from "../player/engine";
import { usePlayer } from "../player/store";
import { LiveAnalysis } from "./liveSong";
import type { ShowSource, ShowState } from "./types";

export class AppSource implements ShowSource {
  readonly label = "ChillStation player";
  private live = new LiveAnalysis(null, () => audio.currentTime, () => usePlayer.getState().playing && !audio.paused);
  private connected: AnalyserNode | null = null;
  private unsub: () => void;

  constructor() {
    // A new song: forget the old tempo and sections.
    this.unsub = usePlayer.subscribe((s, prev) => { if (s.current !== prev.current) this.live.reset(); });
  }

  update(dt: number): ShowState {
    // The vibe engine connects Web Audio after the first tap; pick it up as soon as it exists.
    const graph = analyserIfReady();
    const beat = graph && graph.context.state === "running" ? graph.beat : null;
    if (beat !== this.connected) {
      this.connected = beat;
      this.live.setAnalyser(beat);
    }
    return this.live.update(dt);
  }

  dispose(): void { this.unsub(); }
}
