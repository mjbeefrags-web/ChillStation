/** How one song becomes the next. Pure. */
import { tempoGap } from "./acts";

export type TransitionKind = "beatmatch" | "silence" | "afterglow" | "tunnel" | "blackout" | "ember";
export interface Transition { kind: TransitionKind; seconds: number; why: string; look: string }

const LOOKS: Record<TransitionKind, Omit<Transition, "kind">> = {
  beatmatch: { seconds: 6, why: "The tempos agree, so the beat never stops and the crowd never lands.", look: "The new song's colours wash in over the old picture on the bar line." },
  silence: { seconds: 3.5, why: "What comes next is much harder. A breath of nothing makes it hit.", look: "Everything off. One light on the runway. Then the first bar." },
  afterglow: { seconds: 8, why: "The last song was heavy. Let it ring in the smoke before anything soft begins.", look: "Beams stop where they are and fade, haze stays lit, phones come up." },
  tunnel: { seconds: 5, why: "The two songs share nothing, so the room travels: out of one world and into the other.", look: "The screens open into a tunnel drawn in the next song's shapes, and the camera goes through it." },
  blackout: { seconds: 2.5, why: "An act ends here. A full stop, not a comma.", look: "Hard cut to black on the last hit." },
  ember: { seconds: 9, why: "A new act, and it opens hard. Make them wait in the dark for it.", look: "Black. Two red lamps come up on nobody. The screens catch fire, and the whole stage burns up out of the dark." },
};

export function pickTransition(from: { bpm: number; energy: number; act: number }, to: { bpm: number; energy: number; act: number }): Transition {
  const kind: TransitionKind =
    from.act !== to.act ? (to.energy >= 8 ? "ember" : "blackout")
    : to.energy - from.energy >= 3 ? "silence"
    : from.energy - to.energy >= 3 ? "afterglow"
    : tempoGap(from.bpm, to.bpm) < 0.045 ? "beatmatch"
    : "tunnel";
  return { kind, ...LOOKS[kind] };
}
