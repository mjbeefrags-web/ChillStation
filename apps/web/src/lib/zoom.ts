/** App zoom (Ctrl/Cmd +/-/0): scales the whole interface and remembers the level. */
const KEY = "chill:zoom";
const MIN = 0.7;
const MAX = 1.5;
const STEP = 0.1;

const clamp = (z: number) => Math.min(MAX, Math.max(MIN, Math.round(z * 10) / 10));

let zoom = clamp(parseFloat(localStorage.getItem(KEY) ?? "1") || 1);

function apply() {
  // `zoom` scales fixed elements with the layout, unlike a transform, so the
  // dock and panels stay put. Supported in Chromium (Electron) and modern browsers.
  document.documentElement.style.setProperty("zoom", String(zoom));
}

export const getZoom = () => zoom;
export const zoomPercent = () => Math.round(zoom * 100);

export function initZoom(): void {
  apply();
}

export function setZoom(value: number): number {
  zoom = clamp(value);
  localStorage.setItem(KEY, String(zoom));
  apply();
  return zoom;
}

export const zoomBy = (delta: number) => setZoom(zoom + delta);
export const resetZoom = () => setZoom(1);
export const ZOOM_STEP = STEP;
