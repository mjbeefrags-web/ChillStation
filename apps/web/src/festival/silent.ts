/** A song's show without its sound: the saved analysis against a clock you can put anywhere. For the lab and for tests. */
import type { ShowScript } from "./analysis/analyze";
import { ScriptDriver } from "./scriptDriver";
import { emptyState, type ShowSource, type ShowState } from "./types";

export class SilentSong implements ShowSource {
  t = 0;
  playing = true;
  private s = emptyState();
  private driver: ScriptDriver;
  constructor(readonly label: string, readonly script: ShowScript) { this.driver = new ScriptDriver(script); }
  update(dt: number): ShowState {
    if (this.playing) this.t = Math.min(this.script.duration, this.t + dt);
    this.s.dt = dt;
    this.s.playing = this.playing;
    this.driver.apply(this.s, this.t, dt, false);
    return this.s;
  }
  start(): void { this.playing = true; }
  stop(): void { this.playing = false; }
  togglePause(): boolean { return (this.playing = !this.playing); }
}
