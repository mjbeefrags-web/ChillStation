import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_DISPLAY, C } from "../theme";

type Props = {
  lines: string[];
  size: number;
  weight?: number;
  color?: string;
  accent?: string; // color for a line index in `accentLines`
  accentLines?: number[];
  delay?: number;
  stagger?: number;
  tracking?: number;
  lineHeight?: number;
  align?: "center" | "left";
  exitAt?: number; // frame (relative) to start fading/rising out
};

// Words rise out of a mask with a spring + settle. The signature motion.
export const KineticText: React.FC<Props> = ({
  lines,
  size,
  weight = 700,
  color = C.white,
  accent = C.purpleSoft,
  accentLines = [],
  delay = 0,
  stagger = 4,
  tracking = -1.5,
  lineHeight = 0.98,
  align = "center",
  exitAt,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = lines.map((l) => l.split(" "));
  let wi = 0;

  const exit = exitAt !== undefined ? interpolate(frame, [exitAt, exitAt + 16], [0, 1], { extrapolateRight: "clamp", extrapolateLeft: "clamp" }) : 0;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: align === "center" ? "center" : "flex-start",
        gap: size * (lineHeight - 0.72),
        fontFamily: FONT_DISPLAY,
        transform: `translateY(${-exit * size * 0.5}px)`,
        opacity: 1 - exit,
      }}
    >
      {words.map((lineWords, li) => (
        <div
          key={li}
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: align === "center" ? "center" : "flex-start",
            gap: size * 0.26,
            overflow: "hidden",
            lineHeight: 1,
            paddingBottom: size * 0.12,
          }}
        >
          {lineWords.map((word, k) => {
            const start = delay + wi * stagger;
            wi += 1;
            const s = spring({ frame: frame - start, fps, config: { damping: 200, stiffness: 120, mass: 0.7 } });
            const y = interpolate(s, [0, 1], [size * 1.1, 0]);
            const blur = interpolate(s, [0, 1], [14, 0]);
            return (
              <span
                key={k}
                style={{
                  display: "inline-block",
                  transform: `translateY(${y}px)`,
                  filter: `blur(${blur}px)`,
                  opacity: s,
                  fontSize: size,
                  fontWeight: weight,
                  letterSpacing: tracking,
                  color: accentLines.includes(li) ? accent : color,
                  textShadow: accentLines.includes(li)
                    ? `0 0 42px ${accent}`
                    : "0 2px 30px rgba(0,0,0,0.5)",
                  whiteSpace: "pre",
                }}
              >
                {word}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};
