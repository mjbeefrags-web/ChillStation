import { useCurrentFrame } from "remotion";
import { C } from "../theme";
import { hex } from "./Backdrop";

type Props = {
  width: number;
  height: number;
  bars?: number;
  color?: string;
  energy?: number; // 0..1 how tall/active
  seedPhase?: number;
  mirror?: boolean;
};

// A music waveform / spectrum. Deterministic per frame so it renders identically.
export const Waveform: React.FC<Props> = ({
  width,
  height,
  bars = 64,
  color = C.neon,
  energy = 1,
  seedPhase = 0,
  mirror = true,
}) => {
  const f = useCurrentFrame();
  const gap = width / bars;
  const bw = gap * 0.42;

  return (
    <svg width={width} height={height} style={{ overflow: "visible" }}>
      {new Array(bars).fill(0).map((_, i) => {
        const n = i / bars;
        // layered sines → organic spectrum; center-weighted
        const centerBoost = 0.4 + 0.6 * Math.sin(n * Math.PI);
        const a = Math.sin(f / 5 + i * 0.5 + seedPhase);
        const b = Math.sin(f / 9 - i * 0.33 + seedPhase * 2);
        const c = Math.sin(f / 3.3 + i * 0.9);
        const amp = (0.5 + 0.5 * (a * 0.5 + b * 0.3 + c * 0.2)) * centerBoost;
        const barH = Math.max(2, amp * height * 0.9 * energy);
        const x = i * gap + (gap - bw) / 2;
        const y = mirror ? height / 2 - barH / 2 : height - barH;
        return (
          <rect
            key={i}
            x={x}
            y={y}
            width={bw}
            height={barH}
            rx={bw / 2}
            fill={color}
            style={{ filter: `drop-shadow(0 0 6px ${hex(color, 0.9)})` }}
            opacity={0.65 + 0.35 * amp}
          />
        );
      })}
    </svg>
  );
};
