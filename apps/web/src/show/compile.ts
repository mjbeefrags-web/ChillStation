/**
 * Song + creative direction → a show file: every cue with its time, taken from the song's own beats, bars,
 * sections and drops. Deterministic. The big moments never move; only the camera work and the small
 * surprises change from night to night (`night`).
 */
import type { SectionLabel, ShowScript } from "../festival/analysis/analyze";
import { ceiling } from "./acts";
import { CONCEPT } from "./concepts";
import { PLAN_VERSION, rng, STATE_LANES, type CameraStyle, type ConceptId, type Cue, type DanceStyle, type Lane, type LightId, type LightStyle, type PlanSection, type ShotId, type ShowPlan, type Treatment } from "./plan";

export interface Song { key: string; title: string; artist: string }
export interface CompileOptions { act: number; /** 0 = the rehearsed night (what the cue sheet prints). */ night: number }

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/** 1..10 from the recording itself: how loud, how much low end, how full, how many drops. */
export function measureEnergy(s: ShowScript): number {
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length / 255 : 0.4);
  const loud = clamp(((s.lufs || -14) + 20) / 9);
  const perMin = s.drops.reduce((n, d) => n + d.strength, 0) / Math.max(1, s.duration / 60);
  const raw = 0.34 * avg(s.env.energy) + 0.22 * avg(s.env.bass) + 0.22 * loud + 0.22 * clamp(perMin / 1.2);
  return Math.round(clamp(1 + 9 * ((raw - 0.34) / 0.52), 1, 10) * 10) / 10;
}

// ------------------------------------------------------------------ the languages

export const LIGHT: Record<LightStyle, Record<Exclude<SectionLabel, "drop">, LightId> & { drop: LightId[] }> = {
  hard: { intro: "single", verse: "sweep", chorus: "fan", build: "converge", break: "low", outro: "low", drop: ["chase", "fan", "pulse", "sweep"] },
  silk: { intro: "low", verse: "wash", chorus: "halo", build: "converge", break: "single", outro: "low", drop: ["fan", "halo", "sweep", "wash"] },
  cage: { intro: "cage", verse: "single", chorus: "cage", build: "converge", break: "single", outro: "low", drop: ["cage", "pulse", "chase", "cage"] },
  backlit: { intro: "silhouette", verse: "silhouette", chorus: "halo", build: "low", break: "silhouette", outro: "silhouette", drop: ["silhouette", "fan", "silhouette", "halo"] },
  search: { intro: "search", verse: "search", chorus: "sweep", build: "converge", break: "search", outro: "search", drop: ["pulse", "search", "chase", "fan"] },
  fire: { intro: "low", verse: "pulse", chorus: "halo", build: "converge", break: "low", outro: "low", drop: ["pulse", "halo", "chase", "pulse"] },
};
/** What each language does when the verse comes round again. */
const AGAIN: Record<LightStyle, LightId> = { hard: "chase", silk: "sweep", cage: "low", backlit: "wash", search: "wash", fire: "wash" };
const AGAIN_CHORUS: Record<LightStyle, LightId> = { hard: "sweep", silk: "fan", cage: "pulse", backlit: "sweep", search: "fan", fire: "fan" };
const DANCE_AGAIN: Record<DanceStyle, string> = { rage: "wedge:bounce", ritual: "ring:kneel", glide: "columns:wave", machine: "line:robot", float: "scatter:wave", none: "off:still" };
const LIGHT_WHY: Record<LightId, string> = {
  dark: "Nothing at all for a moment, so the drop has somewhere to come from.",
  low: "Kept low: the song is holding back and so is the rig.",
  wash: "Slow colour over everybody, so the voice stays in front.",
  single: "One beam on one person. The only thing to look at is who is singing.",
  sweep: "Beams swing across the crowd in time, keeping the verse moving without peaking.",
  fan: "The rig opens like a hand because the song just did.",
  converge: "Every beam climbs and leans to the same point as the tension rises.",
  chase: "Light runs down the truss one lamp per beat, as fast as the drums.",
  silhouette: "All light from behind. The performer and the crowd become shapes.",
  pulse: "The whole rig breathes on the kick, so you see the bass.",
  cage: "Vertical bars of light come down round the stage and shut it in.",
  search: "Two white beams hunt through the crowd. Nobody is only watching.",
  halo: "A ring of beams above the stage holds the chorus together.",
};

export const DANCE: Record<DanceStyle, Record<SectionLabel, string>> = {
  rage: { intro: "off:still", verse: "columns:bounce", chorus: "line:stomp", build: "scatter:reach", drop: "wedge:headbang", break: "off:still", outro: "off:still" },
  ritual: { intro: "altar:kneel", verse: "ring:wave", chorus: "ring:circle", build: "ring:reach", drop: "ring:stomp", break: "altar:kneel", outro: "altar:kneel" },
  glide: { intro: "off:still", verse: "line:wave", chorus: "wedge:wave", build: "columns:float", drop: "wedge:bounce", break: "scatter:float", outro: "line:still" },
  machine: { intro: "columns:still", verse: "columns:robot", chorus: "line:robot", build: "columns:still", drop: "wedge:stomp", break: "columns:still", outro: "columns:still" },
  float: { intro: "off:still", verse: "off:still", chorus: "scatter:float", build: "scatter:reach", drop: "ring:float", break: "scatter:float", outro: "scatter:float" },
  none: { intro: "off:still", verse: "off:still", chorus: "off:still", build: "off:still", drop: "off:still", break: "off:still", outro: "off:still" },
};
const DANCE_PEAK: Record<DanceStyle, string> = { rage: "scatter:jump", ritual: "ring:circle", glide: "runway:wave", machine: "runway:robot", float: "ring:float", none: "off:still" };

export const CROWD: Record<SectionLabel, [string, string]> = {
  intro: ["wait", "They don't know what they're about to see yet."],
  verse: ["bounce", "Small bounce on the beat: saving their legs."],
  chorus: ["hands", "Hands up, everyone knows this part."],
  build: ["rise", "Hands climb with the tension."],
  drop: ["jump", "The whole field leaves the ground on the one."],
  break: ["lights", "Phone lights up in the dark. The quiet belongs to them."],
  outro: ["lights", "What's left is their lights."],
};

/** Which angles suit which moment. Order matters little; the night picks. */
const ANGLES: Record<SectionLabel, ShotId[]> = {
  intro: ["wide", "long", "drone", "behind", "crowd"],
  verse: ["long", "stage", "rail", "side", "dancer", "fisheye", "jib", "behind"],
  chorus: ["jib", "foh", "cable", "crowd", "behind", "orbit", "phone"],
  build: ["cable", "long", "rail", "crowd", "stage", "truss"],
  drop: ["pit", "fisheye", "behind", "heli", "stage", "phone", "dancer", "cable", "foh", "side", "drone", "orbit"],
  break: ["long", "drone", "orbit", "wide", "crowd"],
  outro: ["wide", "drone", "behind", "crowd"],
};
/** Each style's favourite angles come up more often. */
const FAVOUR: Record<CameraStyle, ShotId[]> = {
  broadcast: ["long", "jib", "cable", "foh"],
  handheld: ["stage", "fisheye", "pit", "dancer"],
  fans: ["phone", "crowd", "pit", "rail"],
  cinema: ["orbit", "drone", "wide", "jib"],
  surveillance: ["heli", "truss", "long", "side"],
};
const SHOT_WHY: Record<ShotId, string> = {
  foh: "Front of house: the whole picture, square on.", long: "Long lens on the performer, everything else falls away.", pit: "In it, at eye height, with everybody else.",
  rail: "Low at the barrier, looking up: the performer is huge.", crowd: "Among the crowd, heads and hands in the way.", wide: "From the back of the field, to see how big it is.",
  side: "From the wings, across the stage and into the lights.", stage: "Handheld on the stage, close enough to touch.", behind: "Behind the performer, seeing what they see.",
  jib: "The arm swings up and over the front rows.", cable: "Down the wire over the crowd toward the stage.", drone: "Slow and high, the field laid out below.",
  heli: "Straight down from above: the crowd as a pattern.", fisheye: "Wide glass at the performer's feet.", phone: "Somebody's phone, held up in the fifteenth row.",
  dancer: "In the middle of the dancers.", orbit: "Round and round the performer without a cut.", truss: "From up in the lights, looking down.",
};

const WILD: [string, number, string][] = [
  ["surfer", 0.55, "Somebody goes over the top of the crowd toward the stage."],
  ["flare", 0.6, "Someone in the crowd lights a red flare. It wasn't on the running order."],
  ["balls", 0.45, "Giant inflatables get loose over the field."],
  ["dive", 0.75, "One of the dancers runs the length of the runway and jumps."],
  ["flag", 0.4, "A huge flag comes up in the middle of the crowd."],
  ["water", 0.5, "Water goes up over the front rows and catches the light."],
  ["meteor", 0.3, "Something crosses the sky. Half the crowd misses it."],
  ["search", 0.35, "A searchlight picks one person out and stays on them."],
  ["ring", 0.35, "A smoke ring rolls out over the field."],
  ["invade", 0.7, "They come over the barrier. Twenty of them make it onto the stage."],
  ["slab", 0.75, "The performer puts their head to the slab, and doesn't stop."],
  ["fists", 0.6, "Both fists, their own head, twelve beats."],
  ["wave", 0.5, "A wave starts at the back and comes all the way to the barrier."],
];

// ------------------------------------------------------------------ the compiler

export function compileShow(song: Song, script: ShowScript, t: Treatment, o: CompileOptions): ShowPlan {
  const energy = t.energy ?? measureEnergy(script);
  const bpm = script.bpm || 120, beat = 60 / bpm;
  const duration = script.duration || 180;
  const grid = script.downbeats.length > 1 ? script.downbeats : Array.from({ length: Math.floor(duration / (beat * 4)) }, (_, i) => i * beat * 4);
  const barLen = (grid[grid.length - 1] - grid[0]) / Math.max(1, grid.length - 1) || beat * 4;
  const barAt = (time: number) => { let k = 0; while (k + 1 < grid.length && grid[k + 1] <= time + 0.02) k++; return k; };
  const timeOf = (bar: number) => grid[clamp(bar, 0, grid.length - 1)] ?? 0;
  const cap = ceiling(o.act);

  const sections = segment(script, duration, grid, barLen).map((s): PlanSection => {
    const lift = s.label === "drop" ? 0.3 : s.label === "chorus" ? 0.1 : s.label === "break" || s.label === "outro" ? -0.15 : 0;
    return { ...s, bars: Math.max(1, Math.round((s.end - s.start) / barLen)), intensity: round(clamp((s.energy * 0.75 + lift + 0.1) * (0.62 + energy * 0.04), 0.08) * cap) };
  });

  // --- the big ideas: spread over the drops, the last one saved for the last
  const ideas = [...new Set(t.concepts)].slice(0, 3);
  const drops = script.drops.map((d) => ({ t: d.t, strength: d.strength, concept: null as ConceptId | null }));
  if (drops.length && ideas.length) {
    const used = drops.length >= ideas.length ? ideas : [...ideas.slice(0, drops.length - 1), ideas[ideas.length - 1]];
    used.forEach((c, k) => { drops[used.length === 1 ? drops.length - 1 : Math.round((k * (drops.length - 1)) / (used.length - 1))].concept = c; });
  }

  const cues: Cue[] = [];
  const last = new Map<Lane, string>();
  const ids = new Map<string, number>();
  const add = (lane: Lane, at: number, dur: number, kind: string, level: number, why: string) => {
    if (at >= duration - 0.05) return;
    if (STATE_LANES.has(lane)) { if (last.get(lane) === kind) return; last.set(lane, kind); }
    const base = `${lane}-${kind}-${Math.round(at * 10)}`, n = (ids.get(base) ?? 0) + 1;
    ids.set(base, n);
    cues.push({ id: n > 1 ? `${base}-${n}` : base, lane, t: round(Math.max(0, at)), dur: round(Math.min(dur, duration - at)), kind, level: round(clamp(level, 0.05)), why });
  };

  let turn = 0; // how many times running this part has come round
  const phrase = barLen * 8 > 21 ? 4 : 8; // bars you can look at one thing for: fewer when the song is slow
  sections.forEach((s, i) => {
    turn = sections[i - 1]?.label === s.label ? turn + 1 : 0;
    const again = turn % 2 === 1;
    const from = barAt(s.start), I = s.intensity, drop = s.label === "drop" ? drops.find((d) => Math.abs(d.t - s.start) < barLen * 0.6) : undefined;
    const at = (bar: number) => (bar === 0 ? s.start : timeOf(from + bar));
    const idea = drop?.concept ? CONCEPT[drop.concept] : null;
    const len = s.end - s.start;
    const quiet = s.label === "break" || s.label === "intro" || s.label === "outro";
    const nextDrop = s.label === "build" ? drops.find((d) => Math.abs(d.t - s.end) < barLen * 0.6) : undefined;
    const lastDrop = drop && drop === drops[drops.length - 1];

    // --- light
    if (s.label === "drop") {
      const step = energy >= 8 ? 4 : 8, seq = LIGHT[t.light].drop;
      const lead: LightId | null = drop?.concept === "void" ? "single" : drop?.concept === "ritual" ? "halo" : drop?.concept === "giant" ? "silhouette" : drop?.concept === "afterworld" ? "low" : drop?.concept === "ascension" ? "converge" : null;
      for (let b = 0, k = 0; b < s.bars; b += step, k++) {
        const kind = k === 0 && lead ? lead : seq[k % seq.length];
        add("light", at(b), barLen * step, kind, I, k === 0 && idea ? `${idea.name}: ${LIGHT_WHY[kind]}` : LIGHT_WHY[kind]);
      }
    } else if (s.label === "verse" || s.label === "chorus") {
      const pair = [LIGHT[t.light][s.label], (s.label === "verse" ? AGAIN : AGAIN_CHORUS)[t.light]], step = phrase * 2;
      for (let b = 0, k = again ? 1 : 0; b === 0 || b < s.bars - 2; b += step, k++) add("light", at(b), barLen * step, pair[k % 2], I, k ? `Same ${s.label}, second look. ${LIGHT_WHY[pair[k % 2]]}` : LIGHT_WHY[pair[0]]);
    } else add("light", s.start, len, LIGHT[t.light][s.label], I, LIGHT_WHY[LIGHT[t.light][s.label]]);

    // --- lasers: earned, never constant
    if (s.label === "drop" && I > 0.5 && drop?.concept !== "void" && drop?.concept !== "afterworld") add("laser", s.start, len, I > 0.85 ? "burst" : "fan", I, "Lasers cut over the crowd's heads for the drop only.");
    else if (s.label === "chorus" && I > 0.6) add("laser", s.start, len, "sheet", I * 0.6, "A flat sheet of light over the crowd: a ceiling to jump at.");
    else if (s.label === "build" && I > 0.35 && s.bars >= 4) { add("laser", s.start, len, "off", 0.05, "Lasers off, so they can come back."); add("laser", at(Math.floor(s.bars / 2)), len / 2, "tunnel", I * 0.7, "Lasers narrow to a tunnel as the drop gets close."); }
    else add("laser", s.start, len, "off", 0.05, "No lasers here. The next ones will count for more.");

    // --- screens
    const [calm, big, still] = t.screens;
    if (s.label === "drop") {
      add("screen", s.start, len, drop?.concept === "portal" ? "petals" : big, I, drop?.concept === "portal" ? "The screen opens into the tunnel everybody falls through." : `${t.universe} at full size: this picture is only ever used when the song peaks.`);
      for (let b = 8, k = 0; b < s.bars; b += 8, k++) add("screen", at(b), barLen * 8, k % 2 ? big : "live", I, k % 2 ? "Back to the big picture before anyone gets used to the camera." : "The live camera goes up on the screens: the crowd sees itself.");
    } else if (s.label === "chorus") {
      add("screen", s.start, len, big === "live" ? calm : big, I, "The song opens up, so the picture does too.");
      if (s.bars >= phrase * 1.5) add("screen", at(phrase), len, "live", I, "Faces. The live camera takes over for the second half.");
    } else if (quiet) add("screen", s.start, len, still, I, "A still picture for a still part.");
    else {
      if (s.label === "verse" && again && still !== "cover") add("screen", s.start, len, still, I, "The verse comes round again, so the quiet picture gets a turn.");
      else add("screen", s.start, len, calm, I, s.label === "build" ? "The same picture as before, tightening." : `${t.universe}: the home picture of the song.`);
      if (s.label === "verse" && s.bars >= phrase * 2 - 1) for (let b = phrase, k = 0; b < s.bars - 2; b += phrase, k++) add("screen", at(b), barLen * phrase, k % 2 ? calm : "live", I, k % 2 ? "Back to the home picture." : "Long verse: cut to the performer so it stays about them.");
    }

    // --- sky
    if (idea?.sky) add("sky", s.start, len, idea.sky, I, `${idea.name}: ${idea.why}`);
    else add("sky", s.start, len, s.label === "intro" && i === 0 ? "night" : t.sky, quiet ? I * 0.7 : I, i === 0 ? "An ordinary night sky first, so it can change." : `${t.universe} is this song's sky.`);

    // --- stage
    if (drop?.concept && idea) add("stage", drop.t, Math.min(len, idea.bars * barLen), drop.concept, Math.max(0.6, I), idea.why);
    else if (s.label === "chorus" && I > 0.6 && s.bars >= 8) add("stage", s.start, len, "lift", I, "The platform goes up a couple of metres so the back of the field can see.");

    // --- fire, smoke, paper: by how hard this part hits, and never in the quiet
    if (s.label === "drop") {
      add("pyro", s.start, 1.5, "co2", I, "Cold smoke on the hit: you feel the air move.");
      if (I > 0.62 && !idea?.noFire) {
        add("pyro", s.start, 1.5, "flames", I, "Flames on the first beat. The heat arrives with the bass.");
        for (let b = 8; b < s.bars; b += 8) add("pyro", at(b), 1.5, "flames", I * 0.8, "Flames again at the turn, to push the second half.");
      }
      if (I > 0.8 && !idea?.noFire && s.bars >= 8) add("pyro", at(4), 3, "fireworks", I, "Fireworks behind the stage once the eyes have adjusted.");
      if (lastDrop && I > 0.55) add("pyro", at(Math.min(8, s.bars >> 1)), 5, "confetti", I, "The last drop of the song, and the only confetti in it.");
    } else if (s.label === "chorus" && I > 0.78) for (let b = 0; b < s.bars; b += 8) add("pyro", at(b), 1.5, "sparks", I * 0.7, "A row of sparks along the lip to mark the chorus.");

    // --- crowd and dancers
    add("crowd", s.start, len, CROWD[s.label][0], I, CROWD[s.label][1]);
    if (s.label === "drop" && s.bars >= 8 && energy >= 6 && drop?.concept !== "void") add("crowd", at(4), len, "pit", I, "The pit opens now that everyone has landed.");
    const calmIdea = drop?.concept === "void";
    add("dancers", s.start, len, calmIdea ? "off:still" : drop?.concept === "ritual" ? "ring:circle" : drop?.concept === "ascension" ? "scatter:float" : s.label === "verse" && again ? DANCE_AGAIN[t.dance] : DANCE[t.dance][s.label], I, danceWhy(s.label, calmIdea));
    if (s.label === "drop" && s.bars >= 12 && !calmIdea) add("dancers", at(8), len, DANCE_PEAK[t.dance], I, "The formation breaks for the second half of the drop.");

    // --- the last bar before the drop
    if (nextDrop) {
      const bar = Math.min(barLen, len);
      add("crowd", nextDrop.t - bar, bar, "down", 1, "Everybody gets down low for one bar.");
      add("light", nextDrop.t - beat * 2, beat * 2, "dark", 0.05, LIGHT_WHY.dark);
      add("sound", nextDrop.t - Math.min(len, barLen * 4), Math.min(len, barLen * 4), "riser", 0.35 + I * 0.4, "A rising noise under the song tells the body before the ears.");
      add("sound", nextDrop.t - beat * 2, beat * 2, "hush", 0.8, "The top end is shut for two beats. The drop opens it again.");
    }
    if (drop) {
      add("sound", drop.t, 1.6, "sub", 0.5 + I * 0.5, "A low hit under the first beat, felt more than heard.");
      add("sound", drop.t + beat, 4, "roar", I, "The crowd goes up a beat after the drop, the way crowds do.");
      if (t.fx !== "none") {
        // a mirror over the whole picture would hide the big idea, so it waits until that has been seen
        const wait = (t.fx === "kaleido" || t.fx === "thermal") && s.bars >= 8, bars = energy >= 7 ? 4 : 2;
        add("fx", wait ? at(4) : drop.t, Math.min(len, barLen * bars), t.fx, I, wait ? "This song's one picture effect, held back until the big idea has been seen." : "This song's one picture effect, only on the drop.");
      }
    }
    if (s.label === "break") add("sound", s.start, len, "murmur", 0.4, "You can hear the field when the song gets quiet.");
    if (i > 0 && s.label === "outro") add("sound", Math.max(s.start, duration - 7), 6, "roar", 0.6, "Applause under the last bars.");
  });

  // a song with no drop still gets its one big idea, on its biggest part
  if (!drops.length && ideas.length && sections.length) {
    const best = sections.reduce((a, b) => (b.intensity > a.intensity ? b : a));
    const c = CONCEPT[ideas[0]];
    add("stage", best.start, Math.min(best.end - best.start, c.bars * barLen), ideas[0], Math.max(0.6, best.intensity), `No drop in this song, so its biggest part carries it. ${c.why}`);
  }

  cameras(sections, drops, t, energy, o.night, song.key, { barAt, timeOf, barLen, duration }, add);
  surprises(sections, o.night, song.key, { barAt, timeOf }, add);
  cues.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  return { v: PLAN_VERSION, key: song.key, title: song.title, artist: song.artist, duration: round(duration), bpm, energy, act: o.act, treatment: t, sections, drops, cues };
}

type Add = (lane: Lane, at: number, dur: number, kind: string, level: number, why: string) => void;
interface Bars { barAt(t: number): number; timeOf(b: number): number; barLen: number; duration: number }

/** The vision mixer: long shots early, faster cuts as it gets louder, and the drop is shot the way its idea was designed. */
function cameras(sections: PlanSection[], drops: ShowPlan["drops"], t: Treatment, energy: number, night: number, key: string, g: Bars, add: Add): void {
  const r = rng(hash(key) + night * 7919);
  let prev: ShotId | null = null, before: ShotId | null = null;
  const pick = (pool: ShotId[]): ShotId => {
    const bag = pool.filter((x) => x !== prev && (x !== before || pool.length < 4)).flatMap((x) => (FAVOUR[t.camera].includes(x) ? [x, x, x] : [x]));
    return bag[Math.floor(r() * bag.length)];
  };
  for (const s of sections) {
    const drop = s.label === "drop" ? drops.find((d) => Math.abs(d.t - s.start) < g.barLen * 0.6) : undefined;
    const from = g.barAt(s.start);
    const pool = ANGLES[s.label].filter((x) => x !== "dancer" || t.dance !== "none");
    for (let b = 0; b < s.bars;) {
      const every = s.label === "drop" ? (b === 0 ? 2 : energy >= 8 ? 1 : 2) : s.label === "chorus" ? 4 : s.label === "build" ? (s.bars - b > 8 ? 4 : s.bars - b > 2 ? 2 : 1) : s.label === "verse" ? (energy >= 7 ? 4 : 8) : 8;
      const bars = Math.max(1, Math.ceil(1.6 / g.barLen), Math.min(every, Math.floor(14 / g.barLen) || 1)); // nothing shorter than you can read, nothing you get bored of
      let shot = b === 0 && drop?.concept ? CONCEPT[drop.concept].shot : pick(pool);
      if (shot === prev) shot = pick(pool);
      before = prev; prev = shot;
      const at = b === 0 ? s.start : g.timeOf(from + b);
      add("camera", at, bars * g.barLen, shot, 1, SHOT_WHY[shot]);
      b += bars;
    }
  }
}

/** Things nobody planned. They change every night and stay out of the way of the last bar before a drop. */
function surprises(sections: PlanSection[], night: number, key: string, g: { barAt(t: number): number; timeOf(b: number): number }, add: Add): void {
  const r = rng(hash(key) * 3 + night * 104729 + 11);
  let at = 12 + r() * 14, prev = "";
  const end = sections.at(-1)?.end ?? 0;
  while (at < end - 8) {
    const s = sections.find((x) => at >= x.start && at < x.end);
    const t = g.timeOf(g.barAt(at));
    if (s && !(s.label === "build" && s.end - t < 5)) {
      const fits = WILD.filter(([k, need]) => k !== prev && need <= s.intensity + 0.12);
      if (fits.length) { const [kind, , why] = fits[Math.floor(r() * fits.length)]; add("wild", t, 6, kind, Math.max(0.4, s.intensity), why); prev = kind; }
    }
    at += 14 + r() * (s && s.intensity > 0.7 ? 12 : 26);
  }
}

/** The song's sections, with the run-up to every drop marked as a build (up to 16 bars or 25 seconds). */
function segment(s: ShowScript, duration: number, grid: number[], barLen: number): { start: number; end: number; label: SectionLabel; energy: number }[] {
  const src = s.sections.length ? s.sections : [{ start: 0, end: duration, label: "verse" as SectionLabel, energy: 0.5 }];
  const out: { start: number; end: number; label: SectionLabel; energy: number }[] = [];
  let free = 0;
  const runs = s.drops.map((d) => {
    const bars = Math.max(4, Math.min(16, Math.round(25 / barLen)));
    const k = nearest(grid, d.t);
    const start = Math.max(free, grid[Math.max(0, k - bars)] ?? 0);
    free = src.find((x) => x.label === "drop" && Math.abs(x.start - d.t) < barLen * 0.6)?.end ?? d.t;
    return { start, end: d.t };
  }).filter((x) => x.end - x.start >= barLen * 1.5);
  for (const x of src) {
    const run = x.label !== "drop" ? runs.find((q) => q.start < x.end - 0.05 && q.end > x.start + 0.05) : undefined;
    const label: SectionLabel = x.label === "build" ? "verse" : x.label;
    if (!run) { out.push({ ...x, label }); continue; }
    const cut = run.start - x.start < barLen * 2 ? x.start : run.start; // no scraps of a bar or two
    if (cut > x.start) out.push({ ...x, label, end: cut });
    const prev = out.at(-1);
    if (prev?.label === "build" && Math.abs(prev.end - cut) < 0.05) prev.end = x.end;
    else out.push({ ...x, label: "build", start: cut });
  }
  return out;
}

function danceWhy(l: SectionLabel, off: boolean): string {
  if (off) return "The dancers leave. One person is enough.";
  return { intro: "Held back, so their entrance is an event.", verse: "Behind the performer, keeping time.", chorus: "All of them together, square to the crowd.", build: "Pulling upward with the build.", drop: "They hit the first beat with everything.", break: "Nearly nothing: stillness reads from the back row too.", outro: "Whatever shape they end in, they hold." }[l];
}

function nearest(a: number[], t: number): number { let b = 0; for (let i = 1; i < a.length; i++) if (Math.abs(a[i] - t) < Math.abs(a[b] - t)) b = i; return b; }
const round = (v: number) => Math.round(v * 1000) / 1000;
export function hash(key: string): number { let h = 7; for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0; return Math.abs(h); }
