import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { C } from "../theme";
import { useLayout, rand, COVERS } from "../util";
import { Backdrop } from "../components/Backdrop";
import { Particles } from "../components/Particles";
import { Cover } from "../components/Cover";
import { KineticText } from "../components/KineticText";

export const S2Problem: React.FC = () => {
  const f = useCurrentFrame();
  const { w, h, cx, cy, min, isV } = useLayout();

  const cols = isV ? 3 : 4;
  const rows = Math.ceil(COVERS.length / cols);
  const cell = min * (isV ? 0.26 : 0.19);
  const gap = cell * 0.14;
  const gridW = cols * cell + (cols - 1) * gap;
  const gridH = rows * cell + (rows - 1) * gap;
  const ox = cx - gridW / 2 + cell / 2;
  const oy = cy - gridH / 2 + cell / 2 - min * 0.08;

  const fadeOut = interpolate(f, [138, 154], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill>
      <Backdrop a={C.violet} b={C.midnight} />
      <Particles count={60} color={C.neon} intensity={0.5} />

      <AbsoluteFill style={{ opacity: fadeOut }}>
        {COVERS.map((id, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const tx = ox + col * (cell + gap);
          const ty = oy + row * (cell + gap);

          // scattered origin, far off toward edges
          const ang = rand(i * 9.1) * Math.PI * 2;
          const dist = (0.7 + rand(i * 3.3) * 0.8) * min;
          const sx = cx + Math.cos(ang) * dist;
          const sy = cy + Math.sin(ang) * dist;

          const start = i * 2.5;
          const p = interpolate(f, [start, start + 46], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.out(Easing.cubic),
          });
          const x = interpolate(p, [0, 1], [sx, tx]);
          const y = interpolate(p, [0, 1], [sy, ty]);
          const rot = interpolate(p, [0, 1], [(rand(i * 7.7) - 0.5) * 60, 0]);
          const sc = interpolate(p, [0, 1], [0.4, 1]);
          const park = Math.sin((f - start) / 24 + i) * (1 - p + 0.04) * min * 0.01;

          return (
            <div
              key={id}
              style={{
                position: "absolute",
                left: x - cell / 2,
                top: y - cell / 2 + park,
                transform: `rotate(${rot}deg) scale(${sc})`,
                opacity: p,
              }}
            >
              <Cover id={id} size={cell} glow={C.purple} glowStrength={0.35} />
            </div>
          );
        })}
      </AbsoluteFill>

      <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-end", paddingBottom: isV ? min * 0.4 : min * 0.12, opacity: fadeOut }}>
        <KineticText
          lines={isV ? ["ONE PLACE.", "YOUR ENTIRE", "COLLECTION."] : ["ONE PLACE.", "YOUR ENTIRE COLLECTION."]}
          size={min * (isV ? 0.072 : 0.058)}
          delay={58}
          accentLines={isV ? [0] : [0]}
          accent={C.neon}
          tracking={-1}
          exitAt={136}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
