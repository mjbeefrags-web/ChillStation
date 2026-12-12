import { AbsoluteFill, interpolate, useCurrentFrame, Easing, useVideoConfig } from "remotion";
import { C, FONT_DISPLAY } from "../theme";
import { useLayout, COVERS } from "../util";
import { Backdrop } from "../components/Backdrop";
import { DeviceFrame } from "../components/DeviceFrame";
import { Cover } from "../components/Cover";

const SCREENS = ["screens/discover.jpg", "screens/home.jpg", "screens/album.jpg"];
const CAPTIONS = ["DISCOVER", "YOUR LIBRARY", "EVERY ALBUM, YOURS"];
const XF = 18;

export const S3Experience: React.FC = () => {
  const f = useCurrentFrame();
  const { durationInFrames: len } = useVideoConfig();
  const { w, h, cx, cy, min, isV } = useLayout();
  const seg = len / 3;

  const intro = interpolate(f, [0, 20], [0, 1], { extrapolateRight: "clamp" });
  const outro = interpolate(f, [len - 16, len], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // Three equal segments; each screen/caption cross-fades, the last one holds.
  const segOpacity = (i: number) => {
    const a = i * seg;
    const b = (i + 1) * seg;
    if (i === 0) return interpolate(f, [0, 12, b, b + XF], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    if (i === SCREENS.length - 1) return interpolate(f, [a, a + XF, len, len + 1], [0, 1, 1, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    return interpolate(f, [a, a + XF, b, b + XF], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  };

  const deviceW = isV ? min * 0.98 : min * 1.12;
  const kenBurns = interpolate(f, [0, len], [1.0, 1.06]); // continuous, no resets

  return (
    <AbsoluteFill>
      <Backdrop a={C.blue} b={C.violet} />

      {/* parallax cover wall behind */}
      <AbsoluteFill style={{ opacity: 0.16 * intro }}>
        {[0, 1].map((rowI) => {
          const y = cy + (rowI === 0 ? -min * 0.44 : min * 0.44);
          const dir = rowI === 0 ? 1 : -1;
          const size = min * 0.24;
          const shift = (f * dir * 0.6) % (size * 1.2);
          return (
            <div key={rowI} style={{ position: "absolute", top: y - size / 2, left: 0, display: "flex", gap: size * 0.2, transform: `translateX(${-shift}px)` }}>
              {[...COVERS, ...COVERS, ...COVERS].map((id, i) => (
                <Cover key={i} id={id} size={size} glow={C.purple} glowStrength={0.15} border={false} />
              ))}
            </div>
          );
        })}
      </AbsoluteFill>
      {/* dark scrim so the hero device pops off the wall */}
      <AbsoluteFill style={{ background: "radial-gradient(45% 50% at 50% 50%, rgba(0,0,0,0.55) 0%, transparent 75%)" }} />

      {/* foreground device with cross-fading real screens */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: intro * outro }}>
        <div style={{ position: "relative", transform: `scale(${interpolate(intro, [0, 1], [0.92, 1]) * kenBurns})` }}>
          {SCREENS.map((s, i) => (
            <div key={s} style={{ position: "absolute", inset: 0, opacity: segOpacity(i), display: "grid", placeItems: "center" }}>
              <DeviceFrame kind="desktop" src={s} width={deviceW} accent={C.purple} />
            </div>
          ))}
          <div style={{ opacity: 0 }}>
            <DeviceFrame kind="desktop" src={SCREENS[0]} width={deviceW} />
          </div>
        </div>
      </AbsoluteFill>

      {/* cycling eyebrow caption */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: isV ? "flex-start" : "flex-end", paddingTop: isV ? min * 0.2 : 0, paddingBottom: isV ? 0 : min * 0.09 }}>
        <div style={{ position: "relative", height: min * 0.12, width: "100%", display: "grid", placeItems: "center" }}>
          {CAPTIONS.map((cap, i) => {
            const op = segOpacity(i);
            const ty = interpolate(op, [0, 1], [min * 0.025, 0], { easing: Easing.out(Easing.cubic) });
            return (
              <div
                key={cap}
                style={{
                  position: "absolute",
                  opacity: op * outro,
                  transform: `translateY(${ty}px)`,
                  fontFamily: FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: min * 0.05,
                  letterSpacing: min * 0.004,
                  color: C.white,
                  textShadow: `0 0 30px ${C.purple}`,
                  display: "flex",
                  alignItems: "center",
                  gap: min * 0.02,
                  whiteSpace: "nowrap",
                }}
              >
                <span style={{ width: min * 0.03, height: 2, background: C.neon, boxShadow: `0 0 10px ${C.neon}` }} />
                {cap}
                <span style={{ width: min * 0.03, height: 2, background: C.neon, boxShadow: `0 0 10px ${C.neon}` }} />
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
