/**
 * The sounds a live show has that a record doesn't: the crowd, a riser under the build, a low hit on the
 * drop, and the desk closing the top end for two beats before it. All synthesized here. The song itself is
 * untouched except for that filter, and with live sound off nothing is connected at all.
 */
import type { Cue } from "./plan";

export interface Desk {
  context: AudioContext;
  /** Where extra sounds go in: after the song's own processing, before the volume. */
  out: AudioNode;
  /** Close (0..1) or open (0) the filter on the song over some seconds. */
  shut(amount: number, seconds: number): void;
}

export class LiveSound {
  level = 0.7;
  private noise: AudioBuffer;
  private bus: GainNode;
  private crowd: GainNode;
  private stopBed: () => void;

  constructor(private desk: Desk) {
    const c = desk.context;
    this.noise = c.createBuffer(2, c.sampleRate * 4, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = this.noise.getChannelData(ch); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = b; } }
    this.bus = c.createGain(); this.bus.gain.value = this.level; this.bus.connect(desk.out);
    // the field: noise pushed through the shapes a mouth makes, swelling at different speeds so it never sounds like hiss
    this.crowd = c.createGain(); this.crowd.gain.value = 0; this.crowd.connect(this.bus);
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const lfos: OscillatorNode[] = [];
    for (const [f, q, g, rate] of [[430, 1.6, 0.5, 0.23], [820, 2.2, 0.42, 0.31], [1250, 2.6, 0.24, 0.17], [2600, 2, 0.08, 0.41]]) {
      const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q;
      const a = c.createGain(); a.gain.value = g; const lfo = c.createOscillator(); lfo.frequency.value = rate; const depth = c.createGain(); depth.gain.value = g * 0.4; lfo.connect(depth); depth.connect(a.gain); lfo.start(); lfos.push(lfo);
      src.connect(bp); bp.connect(a); a.connect(this.crowd);
    }
    src.start();
    this.stopBed = () => { src.stop(); lfos.forEach((l) => l.stop()); };
  }

  /** The crowd under the song: louder when it is quiet, and gone when the song stops. */
  bed(level: number): void { this.crowd.gain.setTargetAtTime(level * 0.05, this.desk.context.currentTime, 0.6); }

  play(cue: Cue): void {
    const c = this.desk.context, t = c.currentTime, g = c.createGain(); g.connect(this.bus);
    this.bus.gain.setTargetAtTime(this.level, t, 0.05);
    const hiss = (dur: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.start(t, Math.random() * 3); s.stop(t + dur + 0.1); s.onended = () => g.disconnect(); return s; };
    switch (cue.kind) {
      case "riser": { const f = c.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 2.5; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(5200, t + cue.dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1 * cue.level, t + cue.dur * 0.95); g.gain.linearRampToValueAtTime(0, t + cue.dur); hiss(cue.dur).connect(f); f.connect(g); break; }
      case "sub": { const o = c.createOscillator(); o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(31, t + 0.7); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32 * cue.level, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5); o.connect(g); o.start(t); o.stop(t + 1.6); o.onended = () => g.disconnect(); break; }
      case "roar": { const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 0.7; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.085 * cue.level, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + cue.dur); f.frequency.linearRampToValueAtTime(1300, t + 0.6); f.frequency.linearRampToValueAtTime(700, t + cue.dur); hiss(cue.dur).connect(f); f.connect(g); break; }
      case "hush": g.disconnect(); this.desk.shut(cue.level, cue.dur); break;
      default: g.disconnect();
    }
  }

  dispose(): void { this.stopBed(); this.desk.shut(0, 0); const b = this.bus; b.gain.setTargetAtTime(0, this.desk.context.currentTime, 0.05); setTimeout(() => b.disconnect(), 400); }
}
