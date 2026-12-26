/**
 * Song + creative direction → a show file: every cue with its time, taken from the song's own beats, bars,
 * sections and drops. Deterministic. The big moments never move; only the camera work and the small
 * surprises change from night to night (`night`).
 */
import type { SectionLabel, ShowScript } from "../festival/analysis/analyze";
import { ceiling } from "./acts";
import { CONCEPT } from "./concepts";
import { type JumpId, plungeFor } from "../festival/jumps";
import { type Feeling, feelings, turnBar, weaves } from "./feeling";
import { stepsFor } from "./steps";
import { PLAN_VERSION, rng, STATE_LANES, type CameraStyle, type ConceptId, type Cue, type DanceStyle, type InShow, type Lane, type LightId, type LightStyle, type PlanSection, type ShotId, type ShowPlan, type Treatment } from "./plan";

export interface Song { key: string; title: string; artist: string }
export interface CompileOptions { act: number; /** 0 = the rehearsed night (what the cue sheet prints). */ night: number; /** Which moves are this song's own (steps.ts). Left out: worked out from the key. */ slot?: number; /** Its place in an album played as one show. */ show?: InShow | null }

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
const DANCE_AGAIN: Record<DanceStyle, string> = { rage: "crews:march", ritual: "ring:kneel", glide: "crews:reach", machine: "crews:march", float: "crews:wave", none: "off:still" };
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
  rage: { intro: "off:still", verse: "crews:bounce", chorus: "crews:stomp", build: "crews:reach", drop: "crews:headbang", break: "crews:float", outro: "off:still" },
  ritual: { intro: "altar:kneel", verse: "crews:wave", chorus: "crews:circle", build: "ring:reach", drop: "ring:stomp", break: "altar:kneel", outro: "altar:kneel" },
  glide: { intro: "off:still", verse: "crews:float", chorus: "crews:wave", build: "crews:reach", drop: "crews:bounce", break: "crews:float", outro: "line:still" },
  machine: { intro: "columns:still", verse: "crews:robot", chorus: "crews:stomp", build: "line:still", drop: "crews:march", break: "columns:still", outro: "columns:still" },
  float: { intro: "off:still", verse: "crews:float", chorus: "crews:wave", build: "crews:reach", drop: "ring:float", break: "crews:float", outro: "scatter:float" },
  none: { intro: "off:still", verse: "off:still", chorus: "off:still", build: "off:still", drop: "off:still", break: "off:still", outro: "off:still" },
};
const DANCE_PEAK: Record<DanceStyle, string> = { rage: "crews:jump", ritual: "ring:circle", glide: "crews:circle", machine: "crews:robot", float: "ring:float", none: "off:still" };

export const CROWD: Record<SectionLabel, [string, string]> = {
  intro: ["wait", "They don't know what they're about to see yet."],
  verse: ["bounce", "Small bounce on the beat: saving their legs."],
  chorus: ["hands", "Hands up, everyone knows this part."],
  build: ["rise", "Hands climb with the tension."],
  drop: ["jump", "The whole field leaves the ground on the one."],
  break: ["lights", "Phone lights up in the dark. The quiet belongs to them."],
  outro: ["lights", "What's left is their lights."],
};

const FEEL_WHY: Record<Feeling, string> = {
  calm: "Neither yet: the song is telling you something.", rage: "Rage. Everything is hard, low and red, and the floor belongs to the pit.",
  euphoria: "It opens. Gold instead of red, slow instead of fast, and nobody's feet are on the ground.", both: "Both at once: the pit is still going under a sky that has opened.",
};
const CROWD_FEEL: Record<Feeling, string> = { calm: "Watching.", rage: "Back into the pit.", euphoria: "Arms open, heads back, strangers holding on to each other.", both: "Half of them are fighting and half of them are flying." };
/** Light for when it opens: wide and slow. */
const OPEN_LIGHT: LightId[] = ["halo", "fan", "wash"];

/** Which angles suit which moment. Order matters little; the night picks. */
const ANGLES: Record<SectionLabel, ShotId[]> = {
  intro: ["wide", "long", "drone", "behind", "crowd", "flyover", "reveal"],
  verse: ["long", "stage", "rail", "side", "dancer", "fisheye", "jib", "behind", "close", "crew", "skim", "toys", "crowd", "swoop", "orbit", "surfcam"],
  chorus: ["jib", "foh", "cable", "crowd", "behind", "orbit", "phone", "faces", "close", "flyover", "crew", "toys", "flares", "swoop", "skim", "surfcam"],
  build: ["cable", "long", "rail", "crowd", "stage", "truss", "faces", "flares", "skim", "crew", "mosh", "reveal"],
  drop: ["pit", "fisheye", "behind", "heli", "stage", "phone", "dancer", "cable", "foh", "side", "drone", "orbit", "faces", "close", "rail", "wide", "flyover", "reveal", "skim", "swoop", "mosh", "flares", "toys", "surfcam", "crew", "crowd"],
  break: ["long", "drone", "orbit", "wide", "crowd", "flyover", "flares", "reveal"],
  outro: ["wide", "drone", "behind", "crowd", "reveal", "flyover"],
};
/** Each style's favourite angles come up more often. */
const FAVOUR: Record<CameraStyle, ShotId[]> = {
  broadcast: ["long", "jib", "cable", "flyover", "faces"],
  handheld: ["stage", "fisheye", "mosh", "crew", "close"],
  fans: ["phone", "surfcam", "pit", "toys"],
  cinema: ["orbit", "swoop", "reveal", "jib"],
  surveillance: ["heli", "truss", "skim", "side"],
};
/** In a drop the cuts go round: all of it, the people in it, the performer, right up close. */
const ALL_OF_IT: ShotId[] = ["foh", "wide", "cable", "heli", "drone", "flyover", "reveal", "skim"], THE_CROWD: ShotId[] = ["faces", "pit", "phone", "mosh", "flares", "toys", "surfcam", "crowd"], ON_STAGE: ShotId[] = ["stage", "rail", "fisheye", "behind", "side", "dancer", "orbit", "swoop", "crew"];
export const RALLY: ShotId[][] = [ALL_OF_IT, THE_CROWD, ON_STAGE, THE_CROWD, ["close", "swoop", "stage", "rail"], ALL_OF_IT, THE_CROWD, ON_STAGE];
const SHOT_WHY: Record<ShotId, string> = {
  foh: "Front of house: the whole picture, square on.", long: "Long lens on the performer, everything else falls away.", pit: "In it, at eye height, with everybody else.",
  rail: "Low at the barrier, looking up: the performer is huge.", crowd: "Among the crowd, heads and hands in the way.", wide: "From the back of the field, to see how big it is.",
  side: "From the wings, across the stage and into the lights.", stage: "Handheld on the stage, close enough to touch.", behind: "Behind the performer, seeing what they see.",
  jib: "The arm swings up and over the front rows.", cable: "Down the wire over the crowd toward the stage.", drone: "Slow and high, the field laid out below.",
  heli: "Straight down from above: the crowd as a pattern.", fisheye: "Wide glass at the performer's feet.", phone: "Somebody's phone, held up in the fifteenth row.",
  dancer: "In the middle of the dancers.", orbit: "Round and round the performer without a cut.", truss: "From up in the lights, looking down.", faces: "Turned round on the front row: what it does to them.", close: "Head and shoulders, so near you can see them breathe.",
  soar: "Slow, close and going up with them. Nothing else matters for eight bars.", flyover: "A drone comes in low over everybody and climbs as it reaches the stage.", reveal: "A drone lets go of the performer and backs away until the whole field is in it.",
  skim: "A drone runs sideways just over the hands.", swoop: "A drone drops out of the lights and stops in front of the performer.", mosh: "On the edge of the pit, looking down into it.", flares: "Through a long lens at the flares in the middle of the crowd.",
  toys: "What people brought with them: flares, foam hands, hammers, flags.", surfcam: "On their backs, on everybody's hands.", crew: "In close on one of the three crews, doing what the other two aren't.",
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
  ["edge", 0.45, "Down at the lip of the stage, a hand along everybody's hands in the front row."],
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
  const cap = ceiling(o.act), steps = stepsFor(o.slot ?? hash(song.key)), weave = weaves(song.artist), show = o.show ?? null;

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

  const rises: number[] = [], soft: { from: number; to: number }[] = [];
  /** The song's own move, in whatever shape they were going to stand in. */
  const own = (kind: string, move: string) => { const [f] = kind.split(":"); return f === "off" ? kind : `${f}:${move}`; };
  const up = (from: number, dur: number, level: number, why: string) => { rises.push(from); add("stage", from, dur, "lift", level, why); };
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

    // --- how it feels: where this part is rage, where it is euphoria, and where it is both
    const flies = !!drop && I > 0.45 && drop.concept !== "ascension" && drop.concept !== "void" && (drop.concept === "rebirth" || drop.concept === "infinite" || drop.concept === "afterworld" || (!drop.concept && drops.indexOf(drop) % 2 === 1));
    const feel = drop?.concept === "void" ? [{ bar: 0, kind: "calm" as Feeling }] : feelings({ label: s.label, bars: s.bars, turn: s.label === "drop" ? turnBar(script, at, s.bars) : 4, flies: flies || drop?.concept === "ascension", weave, loud: energy >= 6 && I > 0.5, again: turn % 2 === 1 });
    const feelAt = (b: number): Feeling => feel.filter((f) => f.bar <= b).at(-1)!.kind;
    feel.forEach((f, k) => { const to = k + 1 < feel.length ? at(feel[k + 1].bar) : s.end; add("mood", at(f.bar), to - at(f.bar), f.kind, I, FEEL_WHY[f.kind]); if (f.kind === "euphoria") soft.push({ from: at(f.bar), to }); });
    const loudPart = s.label === "drop" || s.label === "chorus";

    // --- light
    if (s.label === "drop") {
      const step = energy >= 8 ? 4 : 8, seq = LIGHT[t.light].drop;
      const lead: LightId | null = drop?.concept === "void" ? "single" : drop?.concept === "ritual" ? "halo" : drop?.concept === "giant" ? "silhouette" : drop?.concept === "afterworld" ? "low" : drop?.concept === "ascension" ? "converge" : null;
      const looks = [...new Set([...Array.from({ length: Math.ceil(s.bars / step) }, (_, n) => n * step), ...feel.map((f) => f.bar)])].sort((a, b) => a - b);
      looks.forEach((b, k) => {
        const kind = k === 0 && lead ? lead : feelAt(b) === "euphoria" ? OPEN_LIGHT[k % OPEN_LIGHT.length] : seq[k % seq.length];
        add("light", at(b), barLen * step, kind, I, k === 0 && idea ? `${idea.name}: ${LIGHT_WHY[kind]}` : LIGHT_WHY[kind]);
      });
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
    if (s.label === "drop" && drop?.concept !== "void") for (const f of feel.slice(1)) add("sky", at(f.bar), len, f.kind === "euphoria" ? ((idea?.sky ?? t.sky) === "aurora" ? "dawn" : "aurora") : idea?.sky ?? t.sky, I, f.kind === "euphoria" ? "The sky opens when the song does." : `${t.universe} comes back over them.`);

    // --- stage
    if (drop?.concept && idea) add("stage", drop.t, Math.min(len, idea.bars * barLen), drop.concept, Math.max(0.6, I), idea.why);
    else if (s.label === "chorus" && I > 0.5 && s.bars >= 8) up(s.start, len, I, "The song opens up, so the platform takes the performer nine metres into the air.");
    if (s.label === "drop" && I > 0.45 && drop?.concept !== "ascension" && drop?.concept !== "void") { // the euphoric ones go up straight away; the hard ones earn it halfway through
      if (flies) up(s.start, Math.min(len, barLen * 8), I, "The part everybody came for: the performer leaves the ground and hangs there over the field.");
      else { const o1 = feel.findIndex((f) => f.kind === "euphoria"), b = feel[o1]?.bar ?? 0; if (o1 > 0 && s.bars - b >= (weave ? 6 : 8)) up(at(b), Math.min(s.end - at(b), Math.max(barLen * 8, 9)), I, "Where the song opens, it goes up instead of harder: the performer rises out of the middle of the rage."); }
    }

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
    if (s.label === "drop" && drop?.concept !== "void") {
      const beats: [number, string, string][] = feel.filter((f) => f.bar > 0 || f.kind === "euphoria").map((f) => [f.bar, f.kind === "euphoria" ? "bliss" : f.kind === "both" ? "both" : "pit", CROWD_FEEL[f.kind]]);
      if (s.bars >= 8 && energy >= 6 && feelAt(4) === "rage") beats.push([4, "pit", "The pit opens now that everyone has landed."]);
      for (const [b, kind, why] of beats.sort((a, b) => a[0] - b[0])) add("crowd", at(b), len, kind, I, why);
    } else if (s.label === "chorus" || s.label === "verse") for (const f of feel) if (f.kind === "both" || (f.kind === "rage" && f.bar) || (f.kind === "euphoria" && weave)) add("crowd", at(f.bar), len, f.kind === "both" ? "both" : f.kind === "euphoria" ? "bliss" : "jump", I, CROWD_FEEL[f.kind]);
    const calmIdea = drop?.concept === "void";
    const base = calmIdea ? "off:still" : drop?.concept === "ritual" ? "ring:circle" : drop?.concept === "ascension" ? "scatter:float" : s.label === "verse" && again ? DANCE_AGAIN[t.dance] : DANCE[t.dance][s.label];
    add("dancers", s.start, len, loudPart && !calmIdea && drop?.concept !== "ascension" ? own(base, steps.signature) : base, I, loudPart && !calmIdea ? "This song's own move: nobody else on the record gets it." : danceWhy(s.label, calmIdea));
    if (s.label === "drop" && !calmIdea) {
      const turns: [number, string, string][] = feel.slice(1).map((f) => f.kind === "euphoria" ? [f.bar, own("crews:x", steps.soft), "It opens out: the same crews, all softness."] : [f.bar, own("crews:x", steps.signature), "Back to the song's own move, now that everybody knows it."]);
      if (s.bars >= 12 && !turns.some(([b]) => b === 8)) turns.push([8, own(DANCE_PEAK[t.dance], steps.second), "The formation breaks for the second half of the drop."]);
      if (t.dance !== "none") for (const [b, kind, why] of turns.sort((a, b) => a[0] - b[0])) add("dancers", at(b), len, kind, I, why);
    } else if (s.label === "verse" && s.bars >= 12 && t.dance !== "none") { add("dancers", at(8), barLen * 4, own(DANCE[t.dance].verse, steps.signature), I, "A taste of the move that belongs to this song."); add("dancers", at(12), len, DANCE[t.dance].verse, I, danceWhy("verse", false)); }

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

  cameras(sections, drops, t, energy, o.night, song.key, { barAt, timeOf, barLen, duration, rises: [...rises, ...drops.filter((d) => d.concept === "ascension").map((d) => d.t)], soft }, add);
  // the last two bars before every other drop, and before the biggest: a black hole takes everything, and lets go on the beat
  const most = drops.reduce<(typeof drops)[number] | null>((x, d) => { const I = (q: typeof d) => sections.find((s) => Math.abs(s.start - q.t) < barLen * 0.6)?.intensity ?? 0; return !x || I(d) >= I(x) ? d : x; }, null);
  drops.forEach((d, i) => {
    const run = sections.find((s) => s.label === "build" && Math.abs(s.end - d.t) < barLen * 0.6); if (!run || (i % 2 === 0 && d !== most)) return;
    const len = Math.min(run.end - run.start, Math.max(2, Math.ceil(3 / barLen)) * barLen); add("wild", d.t - len, len, "blackhole", 1, "A black hole opens over the stage, swallows the lights, the crowd and the sky, and lets go on the drop.");
  });
  surprises(sections, o.night, song.key, { barAt, timeOf }, add);
  const dive = goesIn(sections, cues, steps, { barAt, timeOf }, energy, show?.part === "close", o.slot ?? hash(song.key));
  if (dive) { for (let i = cues.length - 1; i >= 0; i--) if (cues[i].lane === "wild" && ["edge", "slab", "fists", "dive"].includes(cues[i].kind) && cues[i].t > dive.t - 8 && cues[i].t < dive.t + dive.dur) cues.splice(i, 1); add("wild", dive.t, dive.dur, "plunge", dive.level, "The performer goes off the stage into everybody's hands, and is carried round and back."); }
  if (show) {
    add("wild", 0.2, 8, "title", 1, `${show.no} of ${show.of}: the song says its name.`);
    if (show.part === "open") add("wild", 0, 9, "open", 1, "The first song of the album. Nothing but dark, two lamps, and then fire.");
    if (show.part === "close") {
      const end = sections.at(-1)!, big = [...sections].reverse().find((x) => x.label === "drop" || x.label === "chorus"), at = end.label === "outro" ? end.start : Math.max(end.start, timeOf(barAt(duration) - 8));
      add("wild", Math.max(1, Math.min(at - 16, big ? timeOf(barAt(big.start) + Math.min(4, big.bars >> 1)) : Infinity)), 6, "invade", 1, "The last song: everybody who can climb is on the stage.");
      const goodnight: [Lane, string, string][] = [["dancers", "line:bow", "The whole company in one line, and a bow."], ["light", "halo", "Every lamp they have, on the people who did it."], ["mood", "euphoria", "The last feeling of the night."], ["sky", "aurora", "And the sky stays open."], ["crowd", "bliss", "Nobody wants to go home."]];
      for (let i = cues.length - 1; i >= 0; i--) if (goodnight.some(([l]) => l === cues[i].lane) && cues[i].t >= at - 0.01) cues.splice(i, 1);
      for (const [l, kind, why] of goodnight) { last.delete(l); add(l, at, duration - at, kind, 1, why); }
      add("wild", at, Math.min(16, duration - at), "bow", 1, "The performer bows with them.");
      for (let k = 0; k < 3; k++) add("pyro", at + k * barLen * 2, 3, "fireworks", 1, "The last thing you see of the night is over your head.");
    }
  }
  cues.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  return { v: PLAN_VERSION, key: song.key, title: song.title, artist: song.artist, duration: round(duration), bpm, energy, act: o.act, treatment: t, sections, drops, cues, steps, show };
}

/** The one time in a song the performer jumps in themself: on the ground, in a loud part, with time to get back before they are needed. */
function goesIn(sections: PlanSection[], cues: Cue[], steps: { jump: JumpId }, g: { barAt(t: number): number; timeOf(b: number): number }, energy: number, last: boolean, slot: number): { t: number; dur: number; level: number } | null {
  if (!last && (energy < 5.5 || slot % 3 === 2)) return null;
  const dur = plungeFor(steps.jump) + 3.5, up = cues.filter((c) => c.lane === "stage"), loud = sections.filter((s) => (s.label === "drop" || s.label === "chorus" || s.label === "verse") && s.intensity > 0.45).sort((a, b) => b.intensity - a.intensity);
  for (const s of loud) for (let b = 4; b < s.bars; b += 4) {
    const t = g.timeOf(g.barAt(s.start) + b), end = t + dur;
    if (end > (sections.at(-1)?.end ?? 0) - 4 || up.some((c) => t <= c.t + c.dur + 2 && end >= c.t - 3) || sections.some((x) => x.label === "build" && end > x.end - 4 && t < x.end)) continue;
    return { t, dur, level: Math.max(0.5, s.intensity) };
  }
  return null;
}

type Add = (lane: Lane, at: number, dur: number, kind: string, level: number, why: string) => void;
interface Bars { barAt(t: number): number; timeOf(b: number): number; barLen: number; duration: number; /** When the performer goes up. */ rises: number[]; /** When it has opened out: the cameras slow down too. */ soft: { from: number; to: number }[] }

/** The vision mixer: long shots early, faster cuts as it gets louder, and the drop is shot the way its idea was designed. */
function cameras(sections: PlanSection[], drops: ShowPlan["drops"], t: Treatment, energy: number, night: number, key: string, g: Bars, add: Add): void {
  const r = rng(hash(key) + night * 7919);
  const used: ShotId[] = [];
  /** One nobody has seen for a while: not among the last eight, and the longer ago the likelier. */
  const pick = (pool: ShotId[]): ShotId => {
    const ago = (x: ShotId) => { const k = used.lastIndexOf(x); return k < 0 ? 99 : used.length - k; }, rested = pool.filter((x) => ago(x) > 8);
    if (!rested.length) return [...pool].sort((a, b) => ago(b) - ago(a))[0];
    const bag = rested.flatMap((x) => Array<ShotId>((FAVOUR[t.camera].includes(x) ? 2 : 1) * (ago(x) > 20 ? 3 : 1)).fill(x));
    return bag[Math.floor(r() * bag.length)];
  };
  for (const s of sections) {
    const drop = s.label === "drop" ? drops.find((d) => Math.abs(d.t - s.start) < g.barLen * 0.6) : undefined;
    const from = g.barAt(s.start);
    const turn = (cut: number) => { const only = s.label === "drop" ? pool.filter((x) => RALLY[cut % RALLY.length].includes(x)) : pool; return only.length ? only : pool; };
    const pool = ANGLES[s.label].filter((x) => (x !== "dancer" && x !== "crew") || t.dance !== "none");
    for (let b = 0, cut = 0; b < s.bars; cut++) {
      const every = s.label === "drop" ? (b === 0 ? 2 : energy >= 8 ? 1 : 2) : s.label === "chorus" ? 4 : s.label === "build" ? (s.bars - b > 8 ? 4 : s.bars - b > 2 ? 2 : 1) : s.label === "verse" ? (energy >= 7 ? 4 : 8) : 8;
      const at = b === 0 ? s.start : g.timeOf(from + b), rise = g.rises.find((x) => Math.abs(x - at) < g.barLen * 0.5), next = g.rises.find((x) => x > at + g.barLen * 0.5 && x < s.end - 0.01);
      let bars = Math.max(1, Math.ceil(1.6 / g.barLen), Math.min(every, Math.floor(14 / g.barLen) || 1)); // nothing shorter than you can read, nothing you get bored of
      if (s.label === "drop" && g.soft.some((q) => at >= q.from - 0.01 && at < q.to - 0.01)) bars = Math.min(4, bars * 2);
      if (rise !== undefined) bars = Math.max(bars, Math.min(s.bars - b, Math.ceil(9 / g.barLen))); // stay with them all the way up
      else if (next !== undefined) bars = Math.max(1, Math.min(bars, g.barAt(next) - from - b));
      let shot: ShotId = rise !== undefined ? "soar" : b === 0 && drop?.concept ? CONCEPT[drop.concept].shot : pick(turn(cut));
      if (rise === undefined && used.slice(-4).includes(shot)) shot = pick(turn(cut));
      used.push(shot);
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
