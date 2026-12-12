import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { C } from "../theme";
import { useLayout } from "../util";
import { Backdrop } from "../components/Backdrop";
import { Particles } from "../components/Particles";
import { PlayerCard } from "../components/PlayerCard";
import { Waveform } from "../components/Waveform";
import { KineticText } from "../components/KineticText";

// Two albums, each recolouring the whole environment to its own art.
const BEATS = [
  { id: 1, a: "#e8a23c", b: "#2e5aa8", title: "STARGAZING" }, // ASTROWORLD — gold
  { id: 8, a: "#3b7fe0", b: "#0b1f52", title: "BIRDS OF A FEATHER" }, // HIT ME HARD AND SOFT — blue
];
const SWITCH = 126;

export const S4LivingPlayer: React.FC = () => {
  const f = useCurrentFrame();
  const { w, h, cx, cy, min, isV } = useLayout();

  const beat = f < SWITCH ? BEATS[0] : BEATS[1];
  const accent = beat.a;
  const intro = interpolate(f, [0, 18], [0, 1], { extrapolateRight: "clamp" });
  const outro = interpolate(f, [228, 244], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // audio-pulse ~82bpm
  const pulse = 0.5 + 0.5 * Math.sin(f / 3.6);
  const cardScale = 1 + pulse * 0.012;
  const cardW = min * (isV ? 0.6 : 0.34);

  // switch flash
  const flash = Math.max(0, 1 - Math.abs(f - SWITCH) / 8);

  return (
    <AbsoluteFill>
      <Backdrop a={beat.a} b={beat.b} intensity={1.1} />

      {/* authentic visualizer footage as a glowing bokeh environment */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: 0.5 * intro }}>
        <Img
          src={staticFile("screens/visualizer.jpg")}
          style={{
            width: min * 1.5,
            height: min * 1.5,
            objectFit: "cover",
            borderRadius: "50%",
            filter: `blur(14px) saturate(1.3) hue-rotate(${f < SWITCH ? 0 : 180}deg)`,
            transform: `scale(${1 + pulse * 0.05}) rotate(${f * 0.1}deg)`,
            mixBlendMode: "screen",
          }}
        />
      </AbsoluteFill>

      <Particles count={70} color={accent} intensity={0.6 * intro} />

      {/* the crisp player card */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: intro * outro }}>
        <div style={{ transform: `scale(${cardScale})` }}>
          <PlayerCard id={beat.id} width={cardW} accent={accent} title={beat.title} progress={interpolate(f, [0, 244], [0.2, 0.8])} />
        </div>
      </AbsoluteFill>

      {/* big reactive spectrum along the bottom */}
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", opacity: 0.8 * intro * outro }}>
        <div style={{ width: w, opacity: 0.6 }}>
          <Waveform width={w} height={min * 0.18} bars={isV ? 48 : 90} color={accent} energy={0.7 + pulse * 0.3} mirror={false} />
        </div>
      </AbsoluteFill>

      {/* headline */}
      <AbsoluteFill style={{ alignItems: isV ? "center" : "flex-start", justifyContent: "flex-start", padding: min * 0.08 }}>
        <KineticText
          lines={isV ? ["LISTEN.", "FEEL.", "EXPERIENCE."] : ["LISTEN.", "FEEL.", "EXPERIENCE."]}
          size={min * (isV ? 0.07 : 0.062)}
          delay={16}
          stagger={26}
          accentLines={[1]}
          accent={accent}
          align={isV ? "center" : "left"}
          tracking={-1}
          exitAt={222}
        />
      </AbsoluteFill>

      <AbsoluteFill style={{ background: "#fff", opacity: flash * 0.3, pointerEvents: "none" }} />
    </AbsoluteFill>
  );
};
