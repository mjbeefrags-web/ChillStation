import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C } from "../theme";

type Props = {
  a?: string; // primary glow
  b?: string; // secondary glow
  intensity?: number; // 0..1
};

// The cinematic environment behind every scene: deep black with two slowly
// drifting radial glows (brand purple + midnight blue by default).
export const Backdrop: React.FC<Props> = ({ a = C.purple, b = C.blue, intensity = 1 }) => {
  const f = useCurrentFrame();
  const dx = Math.sin(f / 90) * 8;
  const dy = Math.cos(f / 110) * 8;
  const dx2 = Math.sin(f / 70 + 2) * 10;
  const dy2 = Math.cos(f / 95 + 1) * 10;
  const pulse = 0.85 + 0.15 * Math.sin(f / 40);

  return (
    <AbsoluteFill style={{ backgroundColor: C.black }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(60% 55% at ${50 + dx}% ${38 + dy}%, ${hex(a, 0.45 * intensity * pulse)} 0%, transparent 60%),
             radial-gradient(55% 60% at ${22 + dx2}% ${80 + dy2}%, ${hex(b, 0.5 * intensity)} 0%, transparent 62%),
             radial-gradient(50% 50% at ${82 - dx}% ${70 - dy}%, ${hex(C.violet, 0.3 * intensity)} 0%, transparent 60%),
             linear-gradient(180deg, ${C.black} 0%, ${C.ink} 100%)`,
        }}
      />
      {/* fine vignette */}
      <AbsoluteFill
        style={{
          background: "radial-gradient(75% 75% at 50% 50%, transparent 55%, rgba(0,0,0,0.65) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

export const hex = (c: string, alpha: number) => {
  // c is #rrggbb
  const r = parseInt(c.slice(1, 3), 16);
  const g = parseInt(c.slice(3, 5), 16);
  const b = parseInt(c.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
};
