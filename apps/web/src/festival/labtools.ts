/** Lab only: move the show forward by hand, frame by frame, for checking one moment without waiting for it. */
import type { DemoTrack } from "./demoTrack";
import type { Festival } from "./festival";

export function stepper(fest: () => Festival, source: () => DemoTrack) {
  return (seconds: number, dt = 1 / 30): string => {
    for (let t = 0; t < seconds; t += dt) {
      const src = source() as unknown as { startAt: number; update(dt: number): ReturnType<DemoTrack["update"]> };
      src.startAt -= dt;
      const s = src.update(dt);
      s.energy = s.section === "drop" ? 0.85 : s.section === "build" ? 0.3 + (0.4 * s.sectionBar) / s.sectionBars : 0.3;
      s.bass = s.energy * 0.8;
      fest().update(s);
    }
    return fest().lastCue;
  };
}
