import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT_DISPLAY, FONT_BODY } from "../theme";
import { useLayout } from "../util";
import { Backdrop } from "../components/Backdrop";
import { Particles } from "../components/Particles";
import { DeviceFrame } from "../components/DeviceFrame";
import { Cover } from "../components/Cover";
import { KineticText } from "../components/KineticText";

export const S5Everywhere: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { w, h, cx, cy, min, isV } = useLayout();

  const outro = interpolate(f, [228, 244], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const s1 = spring({ frame: f - 4, fps, config: { damping: 200, stiffness: 90 } });
  const s2 = spring({ frame: f - 16, fps, config: { damping: 200, stiffness: 90 } });
  const float = (k: number) => Math.sin(f / 30 + k) * min * 0.012;

  const deskW = isV ? min * 0.86 : min * 0.6;
  const phoneW = isV ? min * 0.42 : min * 0.26;

  return (
    <AbsoluteFill>
      <Backdrop a={C.purple} b={C.midnight} />
      <Particles count={60} color={C.purpleSoft} intensity={0.5} />

      <AbsoluteFill style={{ perspective: 1600, opacity: outro }}>
        {/* desktop */}
        <div
          style={{
            position: "absolute",
            left: isV ? cx - deskW / 2 : cx - deskW * 0.78,
            top: isV ? cy - min * 0.42 : cy - deskW * 0.31 + float(0),
            transform: `translateY(${interpolate(s1, [0, 1], [min * 0.3, 0])}px) rotateY(${isV ? 0 : 12}deg) rotateX(4deg) scale(${interpolate(s1, [0, 1], [0.85, 1])})`,
            opacity: s1,
            filter: "drop-shadow(0 40px 60px rgba(0,0,0,0.5))",
          }}
        >
          <DeviceFrame kind="desktop" src="screens/home.jpg" width={deskW} accent={C.purple} />
        </div>

        {/* phone */}
        <div
          style={{
            position: "absolute",
            left: isV ? cx - phoneW * 0.5 : cx + deskW * 0.12,
            top: isV ? cy + min * 0.02 : cy - phoneW * 1.0 + float(2),
            transform: `translateY(${interpolate(s2, [0, 1], [min * 0.4, 0])}px) rotateY(${isV ? 0 : -14}deg) rotateX(3deg) scale(${interpolate(s2, [0, 1], [0.85, 1])})`,
            opacity: s2,
          }}
        >
          <DeviceFrame kind="phone" src="screens/discover.jpg" width={phoneW} accent={C.neon} />
        </div>

        {/* floating mini-player chip (global controls) */}
        <MiniPlayer f={f} min={min} x={isV ? cx - min * 0.34 : cx - deskW * 0.82} y={isV ? cy + min * 0.55 : cy + deskW * 0.34 + float(4)} />
      </AbsoluteFill>

      <AbsoluteFill style={{ alignItems: "center", justifyContent: isV ? "flex-start" : "flex-end", paddingTop: isV ? min * 0.08 : 0, paddingBottom: isV ? 0 : min * 0.08, opacity: outro }}>
        <KineticText
          lines={isV ? ["YOUR MUSIC.", "WHEREVER", "YOU ARE."] : ["YOUR MUSIC.", "WHEREVER YOU ARE."]}
          size={min * (isV ? 0.066 : 0.056)}
          delay={40}
          accentLines={[isV ? 2 : 1]}
          accent={C.neon}
          tracking={-1}
          exitAt={224}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const MiniPlayer: React.FC<{ f: number; min: number; x: number; y: number }> = ({ f, min, x, y }) => {
  const s = Math.max(0, Math.min(1, (f - 46) / 16));
  const wBar = min * 0.34;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: wBar,
        opacity: s,
        transform: `translateY(${(1 - s) * min * 0.06}px)`,
        display: "flex",
        alignItems: "center",
        gap: wBar * 0.05,
        padding: wBar * 0.045,
        borderRadius: wBar * 0.09,
        background: "rgba(14,12,26,0.9)",
        border: "1px solid rgba(255,255,255,0.12)",
        boxShadow: "0 20px 60px rgba(0,0,0,0.6), 0 0 50px rgba(122,59,255,0.3)",
        backdropFilter: "blur(8px)",
        fontFamily: FONT_BODY,
      }}
    >
      <div style={{ width: wBar * 0.12, height: wBar * 0.12, borderRadius: wBar * 0.03, overflow: "hidden", flex: "none" }}>
        <Cover id={2} size={wBar * 0.12} border={false} glowStrength={0} radius={wBar * 0.03} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: wBar * 0.055, color: C.white, whiteSpace: "nowrap" }}>GOOSEBUMPS</div>
        <div style={{ fontSize: wBar * 0.042, color: C.fog }}>Travis Scott</div>
      </div>
      {[0.5, 1, 0.7].map((o, i) => (
        <div key={i} style={{ width: wBar * 0.035, height: wBar * 0.035, borderRadius: "50%", background: C.white, opacity: o }} />
      ))}
    </div>
  );
};
