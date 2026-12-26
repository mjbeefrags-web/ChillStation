/** A show file as something a person can read: the cue sheet. */
import { ACTS } from "./acts";
import { CONCEPT } from "./concepts";
import type { Cue, Lane, ShowPlan } from "./plan";
import type { Transition } from "./transitions";

export const clock = (t: number, fine = false): string => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${fine ? s.toFixed(2).padStart(5, "0") : String(Math.floor(s)).padStart(2, "0")}`; };
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ");
const HEAD: Partial<Record<Lane, string>> = { light: "Light", laser: "Laser", screen: "Screen", sky: "Sky", stage: "Stage", pyro: "Pyro", camera: "Camera", crowd: "Crowd", dancers: "Dancers", fx: "Picture", sound: "Sound", mood: "Feeling" };

export function cueSheet(p: ShowPlan, next?: { title: string; transition: Transition }): string {
  const t = p.treatment, of = (l: Lane) => p.cues.filter((c) => c.lane === l), names = (l: Lane) => [...new Set(of(l).map((c) => c.kind))];
  const act = ACTS[p.act - 1], count = (l: Lane, k: string) => of(l).filter((c) => c.kind === k).length;
  const inside = (l: Lane, a: number, b: number) => of(l).filter((c) => c.t >= a - 0.01 && c.t < b - 0.01);
  const list = (cs: Cue[]) => [...new Set(cs.map((c) => c.kind.replace(":", " ")))].join(", ") || "hold";
  const out: string[] = [];
  out.push(`# ${cell(p.title)}`, "", `**${cell(p.artist)}** · ${t.universe}`, "", t.logline, "");
  out.push("## A. Identity", "", "| Length | Tempo | Energy | Act | Drops |", "|---|---|---|---|---|",
    `| ${clock(p.duration)} | ${p.bpm} BPM | ${p.energy}/10 | ${act.n}, ${act.name} | ${p.drops.map((d) => clock(d.t)).join(", ") || "none"} |`, "",
    `Structure: ${p.sections.map((s) => `${s.label} ${clock(s.start)}`).join(" → ")}`, "");
  out.push("## B. Visual direction", "", `- Colours: ${t.palette.join(", ")}`, `- Sky: ${names("sky").join(" → ")}`, `- Back screen: ${t.screens[0]} in the verses, ${t.screens[1]} only at the peaks, ${t.screens[2]} in the quiet`,
    `- Towers and side screens: live camera, ${t.live} grade`, `- Camera style: ${t.camera}, ${of("camera").length} cuts, ${names("camera").length} angles`, `- Picture effect: ${t.fx}${t.fx === "none" ? "" : ", drops only"}`, "");
  out.push("## C. Lighting", "", `- Language: ${t.light}`, `- States used: ${names("light").join(", ")}`, `- Blackouts: ${count("light", "dark")}, each two beats before a drop`, `- Lasers: ${of("laser").filter((c) => c.kind !== "off").map((c) => `${c.kind} ${clock(c.t)}`).join(", ") || "none in this song"}`, "- Strobe: on the kick inside drops, never more than three flashes a second", "");
  out.push("## D. Audio", "", ...of("sound").map((c) => `- ${clock(c.t, true)} ${c.kind}: ${c.why}`), "");
  out.push("## E. Stage and effects", "", ...p.drops.map((d, i) => `- Drop ${i + 1}, ${clock(d.t, true)}: ${d.concept ? `**${CONCEPT[d.concept].name}.** ${CONCEPT[d.concept].does}` : "played straight, with light, smoke and the crowd. The big ideas are kept for the others."}`),
    ...(!p.drops.length ? of("stage").map((c) => `- ${clock(c.t, true)}: ${CONCEPT[c.kind as keyof typeof CONCEPT]?.does ?? c.why}`) : []),
    `- Fire and smoke: ${of("pyro").map((c) => `${c.kind} ${clock(c.t)}`).join(", ") || "none"}`, `- Dancers: ${names("dancers").map((k) => k.replace(":", " ")).join(", ")}`, "");
  out.push("## F. Timeline", "", "| Time | Part | Bars | Force | Light | Screen | Stage | Dancers | Crowd |", "|---|---|---|---|---|---|---|---|---|",
    ...p.sections.map((s) => `| ${clock(s.start, true)} | ${s.label} | ${s.bars} | ${Math.round(s.intensity * 100)}% | ${list(inside("light", s.start, s.end))} | ${list(inside("screen", s.start, s.end))} | ${list(inside("stage", s.start, s.end))} | ${list(inside("dancers", s.start, s.end))} | ${list(inside("crowd", s.start, s.end))} |`), "");
  if (next) out.push("## Out of this song", "", `Into **${cell(next.title)}**: ${next.transition.kind}, ${next.transition.seconds} s. ${next.transition.look} ${next.transition.why}`, "");
  out.push("## Every cue", "", "| Time | Lane | Cue | Level | Why |", "|---|---|---|---|---|", ...p.cues.filter((c) => c.lane !== "wild").map((c) => `| ${clock(c.t, true)} | ${HEAD[c.lane] ?? c.lane} | ${c.kind.replace(":", " ")} | ${Math.round(c.level * 100)}% | ${cell(c.why)} |`), "");
  return out.join("\n");
}
