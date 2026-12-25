/** A made-up song for the tests: 140 BPM, 88 bars, two drops. */
import type { ShowScript, SectionLabel } from "../festival/analysis/analyze";

export function song(o: { bpm?: number; parts?: [SectionLabel, number, number][]; level?: number } = {}): ShowScript {
  const bpm = o.bpm ?? 140, beat = 60 / bpm, bar = beat * 4;
  const parts = o.parts ?? [["intro", 4, 0.2], ["verse", 24, 0.6], ["build", 8, 0.4], ["drop", 16, 0.95], ["break", 8, 0.15], ["build", 8, 0.4], ["drop", 16, 1], ["outro", 4, 0.1]];
  const sections: ShowScript["sections"] = [], drops: ShowScript["drops"] = [], energy: number[] = [];
  let at = 0;
  for (const [label, bars, e] of parts) {
    sections.push({ start: at, end: at + bars * bar, label, energy: e });
    if (label === "drop") drops.push({ t: at, strength: e });
    at += bars * bar;
  }
  const n = Math.round(at / bar);
  for (let i = 0; i < at * 16; i++) energy.push(255 * (sections.find((s) => i / 16 < s.end)?.energy ?? 0) * (o.level ?? 1));
  return {
    v: 3, duration: at, bpm,
    beats: Array.from({ length: n * 4 }, (_, i) => i * beat), downbeats: Array.from({ length: n }, (_, i) => i * bar),
    sections, drops, env: { fps: 16, energy, bass: energy, treble: energy, vocal: energy }, accents: [bar * 5.5, bar * 41.5], lufs: -11,
  };
}
