import { Img, staticFile } from "remotion";
import { C } from "../theme";

type Props = {
  id: number;
  size: number;
  radius?: number;
  glow?: string;
  glowStrength?: number;
  border?: boolean;
};

// A single real album cover, framed like premium product art.
export const Cover: React.FC<Props> = ({ id, size, radius, glow = C.purple, glowStrength = 0.5, border = true }) => {
  const r = radius ?? size * 0.08;
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: r,
        overflow: "hidden",
        position: "relative",
        boxShadow: `0 ${size * 0.06}px ${size * 0.14}px rgba(0,0,0,0.6), 0 0 ${size * 0.3}px rgba(${rgb(glow)},${glowStrength})`,
        border: border ? `1px solid rgba(255,255,255,0.1)` : "none",
        flex: "none",
      }}
    >
      <Img src={staticFile(`covers/${id}.jpg`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "linear-gradient(180deg, rgba(255,255,255,0.08) 0%, transparent 30%, transparent 70%, rgba(0,0,0,0.25) 100%)",
        }}
      />
    </div>
  );
};

const rgb = (c: string) => {
  const r = parseInt(c.slice(1, 3), 16);
  const g = parseInt(c.slice(3, 5), 16);
  const b = parseInt(c.slice(5, 7), 16);
  return `${r},${g},${b}`;
};
