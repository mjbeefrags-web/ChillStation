/** The real festival, running on the front page with a synthesised demo set. Loaded only when someone walks in. */
import { bindPit } from "../../web/src/festival/controls";
import { DemoTrack } from "../../web/src/festival/demoTrack";
import { Festival } from "../../web/src/festival/festival";
import { Encore } from "../../web/src/festival/setlist";

export async function enter(hero: HTMLElement, left: () => void): Promise<void> {
  const find = <T extends HTMLElement>(sel: string) => hero.querySelector<T>(sel)!;
  const pad = find(".heroPad"), bar = find(".roomBar"), stick = find(".roomStick"), how = find("[data-room-how]");
  const again = find<HTMLButtonElement>("[data-run-back]"), carry = find<HTMLButtonElement>("[data-carry]");
  // A canvas keeps its graphics context for life, so every visit gets a new one.
  const old = find<HTMLCanvasElement>(".heroRoom"), canvas = old.cloneNode() as HTMLCanvasElement;
  old.replaceWith(canvas);
  const thumbs = matchMedia("(pointer: coarse)").matches;
  const gentle = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const parts = [canvas, pad, bar];

  parts.forEach((el) => { el.hidden = false; });
  document.body.classList.add("isInside");
  const stop = new AbortController();
  let fest: Festival | null = null;
  let raf = 0;
  let unbind = () => {};
  let demo: DemoTrack | null = null;

  const leave = () => {
    cancelAnimationFrame(raf);
    stop.abort();
    unbind();
    demo?.stop();
    fest?.dispose();
    parts.forEach((el) => { el.hidden = true; });
    stick.hidden = true;
    document.body.classList.remove("isInside");
    left();
  };

  try {
    fest = new Festival(canvas, { quality: thumbs ? "low" : "high", world: "Main Stage", ride: gentle ? "watch" : "pit", gentle });
    demo = new DemoTrack();
  } catch (err) {
    leave();
    throw err;
  }
  const show = fest, set = demo, encore = new Encore();
  set.start();
  show.newSong(3);

  const runBack = () => {
    const last = set.runBack(0);
    if (!last) return;
    const plan = set.runBack(encore.levelFor(last))!;
    set.jump(plan);
    show.level = encore.took(plan);
  };
  unbind = bindPit(pad, () => show, {
    runBack,
    moved: () => { how.style.opacity = "0"; },
    stick: (at) => {
      stick.hidden = !at;
      if (!at) return;
      stick.style.translate = `${at.x}px ${at.y}px`;
      (stick.firstElementChild as HTMLElement).style.translate = `${at.dx}px ${at.dy}px`;
    },
  });
  how.style.opacity = "1";
  how.textContent = gentle ? "Your device asks for less motion, so this is the steady view"
    : thumbs ? "Left thumb walks, right thumb looks round" : "W A S D to walk, drag to look, Space to jump, E to push, R to run it back";
  carry.hidden = gentle;
  carry.setAttribute("aria-pressed", "false");
  pad.focus({ preventScroll: true });

  const on = (el: EventTarget, type: string, run: (e: Event) => void) => el.addEventListener(type, run, { signal: stop.signal });
  on(find("[data-leave]"), "click", leave);
  on(window, "keydown", (e) => { if ((e as KeyboardEvent).key === "Escape") leave(); });
  on(again, "click", runBack);
  on(carry, "click", () => {
    show.ride = show.ride === "carry" ? "pit" : "carry";
    carry.setAttribute("aria-pressed", String(show.ride === "carry"));
  });
  for (const key of ["jump", "push"] as const) {
    on(find(`[data-${key}]`), "pointerdown", () => { show.keys[key] = true; });
  }
  on(window, "resize", () => show.resize());
  on(document, "visibilitychange", () => { if (document.hidden) void set.ctx.suspend(); else void set.ctx.resume(); });

  if (import.meta.env.DEV) Object.assign(window, { room: { show, set } }); // for stepping through it by hand
  let last = performance.now(), ticks = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    show.update(set.update(dt));
    if (ticks++ % 20 === 0) again.disabled = !set.runBack(0);
  };
  raf = requestAnimationFrame(frame);
}
