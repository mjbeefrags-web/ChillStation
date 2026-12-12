import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { C, TIMELINE } from "./theme";
import type { Fmt } from "./util";
import { Grain, EdgeGlow } from "./components/Grain";
import { S1Hook } from "./scenes/S1Hook";
import { S2Problem } from "./scenes/S2Problem";
import { S3Experience } from "./scenes/S3Experience";
import { S4LivingPlayer } from "./scenes/S4LivingPlayer";
import { S5Everywhere } from "./scenes/S5Everywhere";
import { S6Finale } from "./scenes/S6Finale";

// Fades a scene in and out at its edges for clean cross-dissolves.
const Fade: React.FC<{ dur: number; children: React.ReactNode; fade?: number }> = ({ dur, children, fade = 14 }) => {
  const f = useCurrentFrame();
  const opacity = interpolate(f, [0, fade, dur - fade, dur], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
};

export const Ad: React.FC<{ format: Fmt }> = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: C.black }}>
      <Sequence from={TIMELINE.hook.from} durationInFrames={TIMELINE.hook.len} name="01 Hook">
        <Fade dur={TIMELINE.hook.len}><S1Hook /></Fade>
      </Sequence>
      <Sequence from={TIMELINE.problem.from} durationInFrames={TIMELINE.problem.len} name="02 Problem">
        <Fade dur={TIMELINE.problem.len}><S2Problem /></Fade>
      </Sequence>
      <Sequence from={TIMELINE.experience.from} durationInFrames={TIMELINE.experience.len} name="03 Experience">
        <Fade dur={TIMELINE.experience.len}><S3Experience /></Fade>
      </Sequence>
      <Sequence from={TIMELINE.player.from} durationInFrames={TIMELINE.player.len} name="04 Living Player">
        <Fade dur={TIMELINE.player.len}><S4LivingPlayer /></Fade>
      </Sequence>
      <Sequence from={TIMELINE.everywhere.from} durationInFrames={TIMELINE.everywhere.len} name="05 Everywhere">
        <Fade dur={TIMELINE.everywhere.len}><S5Everywhere /></Fade>
      </Sequence>
      <Sequence from={TIMELINE.finale.from} durationInFrames={TIMELINE.finale.len} name="06 Finale">
        <Fade dur={TIMELINE.finale.len} fade={10}><S6Finale /></Fade>
      </Sequence>

      {/* global film grain + edge vignette on top of everything */}
      <Grain opacity={0.06} />
      <EdgeGlow />

      {/* original score */}
      <Audio src={staticFile("audio/bed.wav")} />
    </AbsoluteFill>
  );
};
