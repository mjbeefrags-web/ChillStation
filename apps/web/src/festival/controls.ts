/**
 * Moving about in the pit. Keyboard and mouse, or two thumbs: the left half of the screen is a stick
 * that appears where you touch, the right half turns your head. Used by the app and the website.
 */
import type { Festival } from "./festival";

export interface PitActions {
  runBack(): void;
  /** The stick appeared, moved or went away (for drawing it). */
  stick?(at: { x: number; y: number; dx: number; dy: number } | null): void;
  /** First time they move or look. */
  moved?(): void;
}

const REACH = 56;
const HELD: Record<string, [keyof typeof AXES, number]> = {
  KeyW: ["fwd", 1], ArrowUp: ["fwd", 1], KeyS: ["fwd", -1], ArrowDown: ["fwd", -1],
  KeyD: ["strafe", 1], ArrowRight: ["strafe", 1], KeyA: ["strafe", -1], ArrowLeft: ["strafe", -1],
};
const AXES = { fwd: 0, strafe: 0 };

export function bindPit(surface: HTMLElement, fest: () => Festival | null, act: PitActions): () => void {
  const down = new Set<string>();
  let stick: { id: number; x: number; y: number } | null = null;
  let head: { id: number; x: number; y: number } | null = null;

  const walk = () => {
    const f = fest();
    if (!f || stick) return;
    f.keys.fwd = f.keys.strafe = 0;
    for (const code of down) { const [axis, by] = HELD[code]; f.keys[axis] += by; }
  };
  const onKey = (e: KeyboardEvent) => {
    const f = fest();
    if (!f || f.ride === "watch" || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement;
    if (el.closest?.("input, select, textarea, [contenteditable]") || (e.code === "Space" && el.closest?.("button, a"))) return;
    let used = true;
    if (e.type === "keyup") { if (!down.delete(e.code)) return; walk(); return; }
    if (HELD[e.code] && f.ride === "pit") { down.add(e.code); walk(); act.moved?.(); }
    else if (e.code === "Space" && f.ride === "pit") { if (!e.repeat) f.keys.jump = true; }
    else if (e.code === "KeyE" && f.ride === "pit") { if (!e.repeat) f.keys.push = true; }
    else if (e.code === "KeyR") { if (!e.repeat) act.runBack(); }
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); } // the app's own shortcuts wait outside
  };
  const onDown = (e: PointerEvent) => {
    const f = fest();
    if (!f || f.ride === "watch" || (e.pointerType === "mouse" && e.button !== 0)) return;
    const box = surface.getBoundingClientRect();
    surface.setPointerCapture(e.pointerId);
    surface.focus({ preventScroll: true });
    if (e.pointerType !== "mouse" && f.ride === "pit" && !stick && e.clientX - box.left < box.width * 0.45) {
      stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      act.stick?.({ x: e.clientX - box.left, y: e.clientY - box.top, dx: 0, dy: 0 });
    } else if (!head) head = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent) => {
    const f = fest();
    if (!f) return;
    if (stick?.id === e.pointerId) {
      let dx = e.clientX - stick.x, dy = e.clientY - stick.y;
      const l = Math.hypot(dx, dy);
      if (l > REACH) { dx *= REACH / l; dy *= REACH / l; }
      f.keys.strafe = dx / REACH;
      f.keys.fwd = -dy / REACH;
      const box = surface.getBoundingClientRect();
      act.stick?.({ x: stick.x - box.left, y: stick.y - box.top, dx, dy });
      act.moved?.();
    } else if (head?.id === e.pointerId) {
      const per = e.pointerType === "mouse" ? 0.0032 : 0.0052;
      f.turn((e.clientX - head.x) * per, (e.clientY - head.y) * per);
      head.x = e.clientX;
      head.y = e.clientY;
      act.moved?.();
    }
  };
  const onUp = (e: PointerEvent) => {
    if (stick?.id === e.pointerId) {
      stick = null;
      const f = fest();
      if (f) f.keys.fwd = f.keys.strafe = 0;
      act.stick?.(null);
    }
    if (head?.id === e.pointerId) head = null;
  };
  const letGo = () => { down.clear(); walk(); };

  addEventListener("keydown", onKey, true);
  addEventListener("keyup", onKey, true);
  addEventListener("blur", letGo);
  surface.addEventListener("pointerdown", onDown);
  surface.addEventListener("pointermove", onMove);
  surface.addEventListener("pointerup", onUp);
  surface.addEventListener("pointercancel", onUp);
  return () => {
    removeEventListener("keydown", onKey, true);
    removeEventListener("keyup", onKey, true);
    removeEventListener("blur", letGo);
    surface.removeEventListener("pointerdown", onDown);
    surface.removeEventListener("pointermove", onMove);
    surface.removeEventListener("pointerup", onUp);
    surface.removeEventListener("pointercancel", onUp);
    down.clear();
    const f = fest();
    if (f) f.keys.fwd = f.keys.strafe = 0;
  };
}
