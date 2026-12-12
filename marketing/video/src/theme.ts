import { loadFont as loadDisplay } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as loadBody } from "@remotion/google-fonts/Inter";

// Fonts are bundled by Remotion at render time. Fallbacks keep type legible if a
// weight can't be fetched.
const display = loadDisplay("normal", { weights: ["500", "600", "700"], subsets: ["latin"] });
const body = loadBody("normal", { weights: ["400", "500", "600"], subsets: ["latin"] });

export const FONT_DISPLAY = `${display.fontFamily}, "Segoe UI", system-ui, sans-serif`;
export const FONT_BODY = `${body.fontFamily}, "Segoe UI", system-ui, sans-serif`;

// ChillStation brand palette — dark, cinematic, electric.
export const C = {
  black: "#040309",
  ink: "#07060f",
  night: "#0a0a1a",
  midnight: "#0c1442",
  blue: "#1a2b8c",
  purple: "#7a3bff",
  purpleSoft: "#a271ff",
  violet: "#5b21d6",
  neon: "#19e3ff",
  magenta: "#ff2e93",
  amber: "#ffb648",
  white: "#f5f3ff",
  fog: "#9aa0cc",
  haze: "rgba(255,255,255,0.06)",
};

export const FPS = 30;

// The master timeline, in frames @ 30fps. ~42s total.
export const TIMELINE = {
  hook: { from: 0, len: 120 },        // 0–4s
  problem: { from: 118, len: 154 },   // ~4–9s (overlaps for cross-fade)
  experience: { from: 268, len: 274 },// ~9–18s
  player: { from: 538, len: 244 },    // ~18–26s
  everywhere: { from: 778, len: 244 },// ~26–34s
  finale: { from: 1018, len: 242 },   // ~34–42s
};

export const TOTAL = 1260; // 42s @ 30fps
