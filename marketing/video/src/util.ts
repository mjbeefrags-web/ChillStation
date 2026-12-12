import { useVideoConfig } from "remotion";

export type Fmt = "h" | "v";

export const useLayout = () => {
  const { width, height } = useVideoConfig();
  const isV = height > width;
  return {
    w: width,
    h: height,
    isV,
    min: Math.min(width, height),
    max: Math.max(width, height),
    cx: width / 2,
    cy: height / 2,
  };
};

// A smooth 0..1..0 bell for pulses.
export const bell = (t: number) => Math.sin(Math.max(0, Math.min(1, t)) * Math.PI);

// Deterministic pseudo-random for stable particle fields.
export const rand = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const COVERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

// Album labels, for authentic captions (real library content).
export const ALBUMS: Record<number, { title: string; artist: string }> = {
  1: { title: "ASTROWORLD", artist: "Travis Scott" },
  2: { title: "Rodeo", artist: "Travis Scott" },
  3: { title: "Birds In The Trap Sing McKnight", artist: "Travis Scott" },
  4: { title: "Static", artist: "Cults" },
  5: { title: "8 Mile", artist: "Eminem" },
  6: { title: "Blue Pill", artist: "Metro Boomin" },
  7: { title: "If You're Reading This", artist: "Drake" },
  8: { title: "HIT ME HARD AND SOFT", artist: "Billie Eilish" },
  9: { title: "HIGHEST IN THE ROOM", artist: "Travis Scott" },
  10: { title: "JACKBOYS 2", artist: "Travis Scott" },
  11: { title: "out west", artist: "mike. & Stevie Daniels" },
  12: { title: "DAYS BEFORE RODEO", artist: "Travis Scott" },
};
