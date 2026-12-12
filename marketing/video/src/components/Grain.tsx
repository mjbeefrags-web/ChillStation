import { AbsoluteFill, useCurrentFrame } from "remotion";

// Subtle moving film grain + a soft top/bottom cinematic letterbox glow.
// Sells the "shot, not rendered" feel the brief asks for.
export const Grain: React.FC<{ opacity?: number }> = ({ opacity = 0.07 }) => {
  const f = useCurrentFrame();
  const seed = f % 20;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "overlay", opacity }}>
      <svg width="100%" height="100%">
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={seed} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};

// A faint chromatic edge glow framing the composition.
export const EdgeGlow: React.FC = () => (
  <AbsoluteFill
    style={{
      pointerEvents: "none",
      boxShadow: "inset 0 0 220px rgba(0,0,0,0.9)",
    }}
  />
);
