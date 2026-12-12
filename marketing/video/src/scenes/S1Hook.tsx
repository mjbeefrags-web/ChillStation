import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C } from "../theme";
import { useLayout, bell } from "../util";
import { Backdrop, hex } from "../components/Backdrop";
import { Waveform } from "../components/Waveform";
import { KineticText } from "../components/KineticText";
import { Particles } from "../components/Particles";

const HIT = 28; // the bass-hit frame

export const S1Hook: React.FC = () => {
  const f = useCurrentFrame();
  const { w, h, cx, cy, min } = useLayout();

  // Before the hit: a single thin line. At the hit: it explodes into a spectrum.
  const lineGrow = interpolate(f, [4, HIT], [0, 1], { extrapolateRight: "clamp", extrapolateLeft: "clamp" });
  const energy = interpolate(f, [HIT, HIT + 10, 120], [0.04, 1, 0.8], { extrapolateRight: "clamp" });
  const flash = bell(interpolate(f, [HIT, HIT + 12], [0, 1], { extrapolateRight: "clamp" }));
  const ring = interpolate(f, [HIT, HIT + 45], [0, 1], { extrapolateRight: "clamp" });
  const bgReveal = interpolate(f, [HIT, HIT + 30], [0, 1], { extrapolateRight: "clamp" });

  const wfW = min * 1.5;
  const wfH = interpolate(f, [4, HIT, HIT + 10], [min * 0.02, min * 0.02, min * 0.34], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ backgroundColor: C.black }}>
      <AbsoluteFill style={{ opacity: bgReveal }}>
        <Backdrop a={C.purple} b={C.blue} intensity={bgReveal} />
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: bgReveal * 0.8 }}>
        <Particles count={70} color={C.purpleSoft} intensity={bgReveal} />
      </AbsoluteFill>

      {/* shock ring on the hit */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: ring * min * 1.6,
            height: ring * min * 1.6,
            borderRadius: "50%",
            border: `2px solid ${hex(C.neon, (1 - ring) * 0.8)}`,
            boxShadow: `0 0 60px ${hex(C.neon, (1 - ring) * 0.5)}`,
          }}
        />
      </AbsoluteFill>

      {/* waveform centerpiece */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: wfW, opacity: 0.4 + lineGrow * 0.6, transform: `translateY(${-min * 0.04}px)` }}>
          <Waveform width={wfW} height={wfH} bars={72} color={C.neon} energy={energy} />
        </div>
      </AbsoluteFill>

      {/* headline */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", transform: `translateY(${min * 0.14}px)` }}>
        <KineticText lines={["YOUR MUSIC."]} size={min * 0.11} delay={HIT + 4} accentLines={[0]} accent={C.white} tracking={-2} exitAt={108} />
      </AbsoluteFill>

      {/* white flash on the hit */}
      <AbsoluteFill style={{ background: C.neon, opacity: flash * 0.28, pointerEvents: "none", mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};
