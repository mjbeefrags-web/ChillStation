import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { useMemo } from "react";
import { rand } from "../util";
import { C } from "../theme";
import { hex } from "./Backdrop";

type Props = {
  count?: number;
  color?: string;
  speed?: number;
  intensity?: number; // overall opacity 0..1
  drift?: number; // how far they rise
};

// A deterministic dust/particle field drifting upward — depth + atmosphere.
export const Particles: React.FC<Props> = ({
  count = 90,
  color = C.purpleSoft,
  speed = 1,
  intensity = 1,
  drift = 0.4,
}) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();

  const dots = useMemo(
    () =>
      new Array(count).fill(0).map((_, i) => ({
        x: rand(i * 1.3) * width,
        y: rand(i * 2.7 + 5) * height,
        r: 1 + rand(i * 3.1) * 3,
        z: 0.3 + rand(i * 4.9) * 1,
        tw: rand(i * 5.5),
      })),
    [count, width, height]
  );

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {dots.map((d, i) => {
        const y = (d.y - f * speed * d.z * (drift * 4)) % (height + 40);
        const yy = y < -20 ? y + height + 40 : y;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(f / 18 + d.tw * 10));
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: d.x,
              top: yy,
              width: d.r * d.z,
              height: d.r * d.z,
              borderRadius: "50%",
              background: color,
              opacity: tw * intensity * d.z * 0.7,
              boxShadow: `0 0 ${6 * d.z}px ${hex(color, 0.8)}`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};
