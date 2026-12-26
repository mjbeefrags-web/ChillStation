/** Festival Lab: a stand-alone page to build and tune the show (apps/web/festival-lab.html, dev only). */
import { bindPit } from "./controls";
import { DemoTrack } from "./demoTrack";
import { Festival, WORLDS, type Cue, type Quality, type Ride, type Shot } from "./festival";
import { SHOTS } from "../show/plan";
import { openSong, settle } from "./labtools";
import { LiveSong } from "./liveSong";
import { SilentSong } from "./silent";
import { emptyState, type ShowSource } from "./types";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("stage");
const params = new URLSearchParams(location.search);
let quality = (params.get("q") as Quality) || (matchMedia("(max-width: 700px)").matches ? "medium" : "high");
let festival = new Festival(canvas, { quality, world: "Main Stage", ride: "pit" });
let source: (ShowSource & { togglePause(): boolean; stop(): void; start(): void }) | null = null;
const idle = emptyState();

// ------------------------------------------------------------------ controls

const world = $<HTMLSelectElement>("world");
world.innerHTML = Object.keys(WORLDS).map((w) => `<option>${w}</option>`).join("");
world.onchange = () => festival.setWorld(world.value);
$("shot").innerHTML = ["auto", ...SHOTS].map((s) => `<option>${s}</option>`).join("");
$<HTMLSelectElement>("quality").value = quality;
$<HTMLSelectElement>("quality").onchange = (e) => {
  quality = (e.target as HTMLSelectElement).value as Quality;
  festival.dispose();
  festival = new Festival(canvas, { quality, world: world.value, photosafe: $<HTMLInputElement>("safe").checked, ride: festival.ride });
  festival.setShot($<HTMLSelectElement>("shot").value as Shot);
};
$<HTMLSelectElement>("shot").onchange = (e) => festival.setShot((e.target as HTMLSelectElement).value as Shot);
$<HTMLInputElement>("safe").onchange = (e) => {
  const on = (e.target as HTMLInputElement).checked;
  if (!on && !confirm("Turn off Photosafe? Strobes can then flash faster than 3 times a second, which can trigger seizures in people with photosensitive epilepsy.")) {
    (e.target as HTMLInputElement).checked = true;
    return;
  }
  festival.photosafe = on;
};
document.querySelectorAll<HTMLButtonElement>("[data-cue]").forEach((b) => (b.onclick = () => festival.cue(b.dataset.cue as Cue)));

function useSource(next: typeof source) {
  source?.stop();
  source = next;
  source?.start();
  document.getElementById("start")?.remove();
  $("play").textContent = "⏯ Pause";
  $<HTMLButtonElement>("toDrop").disabled = !(source instanceof DemoTrack);
}
$("demo").onclick = () => useSource(new DemoTrack());
for (const id of ["file", "file2"]) {
  $<HTMLInputElement>(id).onchange = (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) useSource(new LiveSong(f));
  };
}
$("play").onclick = () => { if (source) $("play").textContent = source.togglePause() ? "⏯ Pause" : "⏯ Play"; };
$("toDrop").onclick = () => { if (source instanceof DemoTrack) source.jumpToDrop(); };
$("hide").onclick = () => document.body.classList.toggle("clean");
addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement).tagName === "SELECT") return;
  if (e.key === "h" || e.key === "H") document.body.classList.toggle("clean");
  if (e.key === " " && festival.ride === "watch") { e.preventDefault(); $("play").click(); }
  if (e.key === "d" || e.key === "D") $("toDrop").click();
  const pads: Cue[] = ["pyro", "fireworks", "confetti", "lasers", "co2", "blackout"];
  const n = Number(e.key);
  if (n >= 1 && n <= 6) festival.cue(pads[n - 1]);
});
addEventListener("resize", () => festival.resize());
$<HTMLSelectElement>("ride").onchange = (e) => { festival.ride = (e.target as HTMLSelectElement).value as Ride; };
function runBack() {
  const plan = source?.runBack?.(festival.level);
  if (plan) { source!.jump!(plan); festival.level++; }
}
$("runBack").onclick = runBack;
canvas.tabIndex = 0;
bindPit(canvas, () => festival, { runBack });
// from the console, for checking one moment: await lab.song(1); lab.at(63); lab.fest.setShot("heli")
const song = async (id: string | number, over = {}, part?: "open" | "close" | null) => { useSource(await openSong(festival, String(id), over, part)); };
Object.assign(window, { lab: { get fest() { return festival; }, get source() { return source; }, song, at: (t: number, run?: number) => settle(festival, source as SilentSong, t, run) } });
if (params.get("song")) void song(params.get("song")!);

// ------------------------------------------------------------------ loop

let last = performance.now();
let frames = 0, fpsAt = last, fps = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  let s;
  if (source) s = source.update(dt);
  else { idle.dt = dt; idle.t += dt; idle.energy = 0.25; idle.beatPhase = (idle.t * 2.1) % 1; s = idle; }
  festival.update(s);
  frames++;
  if (now - fpsAt > 500) { fps = Math.round((frames * 1000) / (now - fpsAt)); frames = 0; fpsAt = now; }
  hud(s);
}
requestAnimationFrame(frame);

let lastHud = 0;
function hud(s: ReturnType<typeof emptyState>) {
  const now = performance.now();
  if (now - lastHud < 100) return;
  lastHud = now;
  const sec = $("sec");
  sec.className = `sec ${s.section}`;
  sec.textContent = (s.section === "build" && s.toDrop !== null ? `Build · drop in ${Math.ceil(s.toDrop)}` : s.section) + (s.scripted ? " · scripted" : "");
  $("pos").textContent = `${source?.label ?? "idle"} · bar ${s.bar} · ${s.bpm} BPM`;
  $("meters").textContent = `energy ${s.energy.toFixed(2)} · bass ${s.bass.toFixed(2)} · kick ${"█".repeat(Math.round(s.kick * 8)).padEnd(8, "·")}`;
  $("cue").textContent = festival.lastCue;
  $("perf").textContent = `${fps} fps · ${quality} · ${festival.pixelRatio.toFixed(2)}x`;
}
