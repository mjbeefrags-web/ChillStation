/**
 * The signature detail: the room takes on the colours of whatever is playing.
 * Three tones come out of the album art: --tint (the overall colour), --tint-2 (the strongest
 * other hue, for contrast in the aura) and --tint-3 (a deep shade, for the floor of the room).
 */
export type Palette = [string, string, string];
const cache = new Map<string, Palette>();
const FALLBACK: Palette = ["#4b3f72", "#ffb45e", "#1e1b28"];

export function applyTint(src: string): void {
  if (!src) return setPalette(FALLBACK);
  const known = cache.get(src);
  if (known) return setPalette(known);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 32, 32);
      const palette = paletteOf(ctx.getImageData(0, 0, 32, 32).data);
      cache.set(src, palette);
      setPalette(palette);
    } catch {
      setPalette(FALLBACK); // cross-origin art without CORS
    }
  };
  img.onerror = () => setPalette(FALLBACK);
  img.src = src;
}

function paletteOf(data: Uint8ClampedArray): Palette {
  // Overall colour: favour saturated pixels so a grey border doesn't win.
  let r = 0, g = 0, b = 0, weight = 0;
  // Hue buckets for the accent, and a running "deep" colour from the darker half.
  const buckets = Array.from({ length: 12 }, () => ({ r: 0, g: 0, b: 0, w: 0 }));
  let dr = 0, dg = 0, db = 0, dw = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [pr, pg, pb] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(pr, pg, pb), min = Math.min(pr, pg, pb);
    const sat = max ? (max - min) / max : 0;
    const w = 1 + ((max - min) / 255) * 6;
    r += pr * w; g += pg * w; b += pb * w; weight += w;
    if (sat > 0.25 && max > 60) {
      const bucket = buckets[Math.floor((hue(pr, pg, pb) / 360) * 12) % 12];
      const bw = sat * (max / 255);
      bucket.r += pr * bw; bucket.g += pg * bw; bucket.b += pb * bw; bucket.w += bw;
    }
    if (max < 140) {
      const w2 = 1 + sat * 3;
      dr += pr * w2; dg += pg * w2; db += pb * w2; dw += w2;
    }
  }
  const main = [r / weight, g / weight, b / weight];
  const mainHue = hue(main[0], main[1], main[2]);
  // Accent: the strongest hue bucket that's at least 40° away from the main colour.
  const accent = buckets
    .map((k, i) => ({ ...k, hue: i * 30 + 15 }))
    .filter((k) => k.w > 0 && Math.min(Math.abs(k.hue - mainHue), 360 - Math.abs(k.hue - mainHue)) > 40)
    .sort((a, b) => b.w - a.w)[0];
  const second = accent ? [accent.r / accent.w, accent.g / accent.w, accent.b / accent.w] : rotate(main, 150);
  const deep = dw ? [dr / dw, dg / dw, db / dw].map((v) => v * 0.7) : main.map((v) => v * 0.3);
  return [rgb(main), rgb(second), rgb(deep)];
}

function hue(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** A complementary-ish colour when the art has only one hue. */
function rotate([r, g, b]: number[], degrees: number): number[] {
  const rad = (degrees * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
  const m = [
    [0.299 + 0.701 * c + 0.168 * s, 0.587 - 0.587 * c + 0.33 * s, 0.114 - 0.114 * c - 0.497 * s],
    [0.299 - 0.299 * c - 0.328 * s, 0.587 + 0.413 * c + 0.035 * s, 0.114 - 0.114 * c + 0.292 * s],
    [0.299 - 0.3 * c + 1.25 * s, 0.587 - 0.588 * c - 1.05 * s, 0.114 + 0.886 * c - 0.203 * s],
  ];
  return m.map((row) => Math.max(0, Math.min(255, row[0] * r + row[1] * g + row[2] * b)));
}

const rgb = (c: number[]) => `rgb(${c.map((v) => Math.round(v)).join(" ")})`;

function setPalette([main, second, deep]: Palette) {
  const style = document.body.style;
  style.setProperty("--tint", main);
  style.setProperty("--tint-2", second);
  style.setProperty("--tint-3", deep);
  currentPalette = [main, second, deep];
  dispatchEvent(new CustomEvent<Palette>("chill:palette", { detail: currentPalette }));
}

let currentPalette: Palette = FALLBACK;
/** The colours of what's playing now (the festival lights its show with them). */
export function palette(): Palette { return currentPalette; }
