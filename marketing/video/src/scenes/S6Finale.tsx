import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT_DISPLAY, FONT_BODY } from "../theme";
import { useLayout, bell } from "../util";
import { Backdrop, hex } from "../components/Backdrop";
import { Particles } from "../components/Particles";
import { Waveform } from "../components/Waveform";

const URL = "mjbeefrags-web.github.io/ChillStation";

export const S6Finale: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { w, h, cx, cy, min, isV } = useLayout();

  const flash = bell(interpolate(f, [0, 16], [0, 1], { extrapolateRight: "clamp" }));
  const logoS = spring({ frame: f - 10, fps, config: { damping: 200, stiffness: 120, mass: 0.8 } });
  const ring = interpolate(f, [10, 55], [0, 1], { extrapolateRight: "clamp" });
  const wordReveal = spring({ frame: f - 30, fps, config: { damping: 200, stiffness: 80 } });
  const tagline = interpolate(f, [60, 80], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ctaS = spring({ frame: f - 92, fps, config: { damping: 200, stiffness: 110 } });
  const breathe = 1 + Math.sin(f / 26) * 0.01;

  const logoSize = min * 0.2;
  const wordSize = min * (isV ? 0.11 : 0.1);
  const trackIn = interpolate(wordReveal, [0, 1], [min * 0.05, min * 0.004]);

  return (
    <AbsoluteFill>
      <Backdrop a={C.purple} b={C.midnight} intensity={1.1} />
      <Particles count={90} color={C.purpleSoft} intensity={0.7} />

      {/* soft radial spotlight */}
      <AbsoluteFill style={{ background: `radial-gradient(45% 45% at 50% ${isV ? 42 : 46}%, ${hex(C.violet, 0.4)} 0%, transparent 65%)` }} />

      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", transform: `scale(${breathe})` }}>
        {/* glow ring */}
        <div style={{ position: "absolute", width: ring * min * 0.9, height: ring * min * 0.9, borderRadius: "50%", border: `2px solid ${hex(C.neon, (1 - ring) * 0.7)}`, transform: `translateY(${isV ? -min * 0.14 : -min * 0.16}px)` }} />

        {/* logo */}
        <div
          style={{
            width: logoSize,
            height: logoSize,
            marginBottom: min * 0.03,
            transform: `scale(${interpolate(logoS, [0, 1], [0.3, 1])}) rotate(${interpolate(logoS, [0, 1], [-30, 0])}deg)`,
            opacity: logoS,
            filter: `drop-shadow(0 0 ${min * 0.06}px ${C.purple})`,
            borderRadius: "28%",
            overflow: "hidden",
          }}
        >
          <Img src={staticFile("brand/icon-512.png")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>

        {/* wordmark */}
        <div
          style={{
            fontFamily: FONT_DISPLAY,
            fontWeight: 700,
            fontSize: wordSize,
            letterSpacing: trackIn,
            color: C.white,
            opacity: wordReveal,
            textShadow: `0 0 50px ${hex(C.purple, 0.9)}`,
            whiteSpace: "nowrap",
          }}
        >
          CHILLSTATION
        </div>

        {/* tagline */}
        <div
          style={{
            marginTop: min * 0.025,
            fontFamily: FONT_DISPLAY,
            fontWeight: 500,
            fontSize: min * (isV ? 0.045 : 0.038),
            letterSpacing: min * 0.006,
            color: C.purpleSoft,
            opacity: tagline,
            transform: `translateY(${(1 - tagline) * min * 0.02}px)`,
            textAlign: "center",
          }}
        >
          YOUR MUSIC. YOUR WORLD.
        </div>

        {/* CTA */}
        <div
          style={{
            marginTop: min * 0.06,
            opacity: ctaS,
            transform: `translateY(${(1 - ctaS) * min * 0.04}px)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: min * 0.02,
          }}
        >
          <div
            style={{
              padding: `${min * 0.022}px ${min * 0.05}px`,
              borderRadius: 999,
              background: `linear-gradient(90deg, ${C.purple}, ${C.magenta})`,
              color: "#fff",
              fontFamily: FONT_DISPLAY,
              fontWeight: 600,
              fontSize: min * (isV ? 0.036 : 0.03),
              letterSpacing: min * 0.003,
              boxShadow: `0 10px 40px ${hex(C.purple, 0.6)}, 0 0 50px ${hex(C.magenta, 0.4)}`,
            }}
          >
            EXPLORE CHILLSTATION
          </div>
          <div style={{ fontFamily: FONT_BODY, fontSize: min * (isV ? 0.03 : 0.024), color: C.fog, letterSpacing: 0.5 }}>{URL}</div>
        </div>
      </AbsoluteFill>

      {/* bottom pulse */}
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", opacity: 0.5 * ctaS }}>
        <div style={{ width: w, opacity: 0.4 }}>
          <Waveform width={w} height={min * 0.1} bars={isV ? 44 : 80} color={C.purple} energy={0.5} mirror={false} />
        </div>
      </AbsoluteFill>

      <AbsoluteFill style={{ background: "#fff", opacity: flash * 0.6, pointerEvents: "none" }} />
    </AbsoluteFill>
  );
};
