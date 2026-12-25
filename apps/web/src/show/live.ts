/**
 * The show for whatever is playing: finds the song's analysis and what has been written for it, compiles the
 * cues, hands them to the festival on screen, plans the way into the next song, and runs the live sound.
 * The control desk reads and changes the same thing the festival is playing from.
 */
import { create } from "zustand";
import type { Festival } from "../festival/festival";
import { NIGHT, useFestival } from "../festival/prefs";
import { showScriptFor, showScriptIfReady } from "../festival/showScript";
import { closeDesk, openDesk, setMixer } from "../player/engine";
import { type Playable, upcoming, usePlayer } from "../player/store";
import { buildShow, type Edit, isEdit } from "./book";
import { measureEnergy } from "./compile";
import { headline } from "./headline";
import { type Mix, planMix } from "./mix";
import type { ShowPlan } from "./plan";
import { type Frame, ShowRunner } from "./runner";
import { LiveSound } from "./sound";
import { pickTransition, type Transition } from "./transitions";
import { autoTreatment } from "./treatment";

// ------------------------------------------------------------------ the show book (saved on the station)

const LOCAL = "chill.showbook", ORDER = "chill.night";
const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || "") as T; } catch { return fallback; } };

interface Book {
  edits: Record<string, Edit>;
  /** Acts given out by tonight's running order, by song id. */
  acts: Record<string, number>;
  ready: boolean;
  /** Saves a song's edit (null: back to nothing written). Returns false when only this device could keep it. */
  save(id: number, edit: Edit | null): Promise<boolean>;
  setOrder(acts: Record<string, number>): void;
}

export const useBook = create<Book>((set, get) => ({
  edits: {}, acts: read(ORDER, {}), ready: false,
  async save(id, edit) {
    const edits = { ...get().edits };
    if (edit) edits[id] = edit; else delete edits[id];
    set({ edits });
    const res = await fetch(`/api/v1/shows/${id}/plan`, {
      method: edit ? "PUT" : "DELETE", credentials: "same-origin",
      ...(edit && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit) }),
    }).catch(() => null);
    const mine = read<Record<string, unknown>>(LOCAL, {});
    if (res?.ok || !edit) delete mine[id]; else mine[id] = edit;
    localStorage.setItem(LOCAL, JSON.stringify(mine));
    return Boolean(res?.ok);
  },
  setOrder(acts) { set({ acts }); localStorage.setItem(ORDER, JSON.stringify(acts)); },
}));

let loading: Promise<void> | null = null;
export function loadBook(): Promise<void> {
  return (loading ??= (async () => {
    const res = await fetch("/api/v1/shows/plans", { credentials: "same-origin" }).catch(() => null);
    const saved: Record<string, unknown> = res?.ok ? await res.json().catch(() => ({})) : {};
    const all = { ...read<Record<string, unknown>>(LOCAL, {}), ...saved };
    useBook.setState({ edits: Object.fromEntries(Object.entries(all).filter((e): e is [string, Edit] => isEdit(e[1]))), ready: true });
  })());
}

const editOf = (t: Playable): Edit | null => (t.id != null && useBook.getState().edits[t.id]) || null;
/** The same recording always gets the same generated show, whichever list it was started from. */
const metaOf = (t: Playable) => ({ key: t.id != null ? `lib-${t.id}` : t.src, title: t.title, artist: t.artist });

/** A song's show file, analysing it first if nobody has. null: it can't be analysed. */
export async function showFor(t: Playable, night = NIGHT): Promise<ShowPlan | null> {
  const [script] = await Promise.all([showScriptFor(t), loadBook()]);
  return script && buildShow(metaOf(t), script, editOf(t), { night, act: t.id != null ? useBook.getState().acts[t.id] : undefined });
}
function showIfReady(t: Playable): ShowPlan | null {
  const script = showScriptIfReady(t);
  return script ? buildShow(metaOf(t), script, editOf(t), { night: NIGHT, act: t.id != null ? useBook.getState().acts[t.id] : undefined }) : null;
}

// ------------------------------------------------------------------ what is on now

interface Live {
  plan: ShowPlan | null;
  runner: ShowRunner | null;
  next: { track: Playable; plan: ShowPlan; transition: Transition } | null;
  /** listening: the song is being analysed, and played by ear meanwhile. */
  state: "idle" | "listening" | "ready" | "ear";
}
export const useLive = create<Live>(() => ({ plan: null, runner: null, next: null, state: "idle" }));

export const nextTrack = (): Playable | null => { const s = usePlayer.getState(); return s.upNext[0] ?? upcoming(s)[0]?.track ?? null; };

function mix(from: Playable, to: Playable): Mix | null {
  if (!useFestival.getState().liveSound) return null;
  const a = showScriptIfReady(from), b = showScriptIfReady(to) ?? null;
  if (!a) return null;
  const pa = showIfReady(from), pb = showIfReady(to);
  return planMix(a, b, pa && pb ? pickTransition(pa, pb).kind : "tunnel");
}

/** Connect a festival on screen to the player. Returns the way to disconnect it. */
export function attachShow(fest: Festival): () => void {
  let sound: LiveSound | null = null;
  let token = 0;
  let playing: ShowPlan | null = null;

  const put = (plan: ShowPlan, edit: Edit | null) => {
    const runner = new ShowRunner(plan);
    fest.play(runner);
    for (const id of edit?.off ?? []) runner.setCue(id, false);
    playing = plan;
    useLive.setState({ plan, runner, state: "ready" });
  };

  const on = async (t: Playable | null, arrived: boolean) => {
    const mine = ++token, before = playing;
    useLive.setState({ next: null });
    if (!t) { fest.play(null); useLive.setState({ plan: null, runner: null, state: "idle" }); return; }
    const early = showIfReady(t);
    if (early) {
      if (arrived && before) fest.change(pickTransition(before, early).kind);
      put(early, editOf(t));
    } else {
      if (arrived && before) fest.change("tunnel");
      playing = null;
      fest.play(null, editOf(t)?.treatment ?? autoTreatment(metaOf(t).key, 7));
      useLive.setState({ plan: null, runner: null, state: "listening" });
      const plan = await showFor(t);
      if (mine !== token) return;
      if (plan) put(plan, editOf(t)); else useLive.setState({ state: "ear" });
    }
    void peek(mine);
  };

  // have the next song's show ready before it is needed
  const peek = async (mine: number) => {
    const track = nextTrack();
    const plan = track ? await showFor(track) : null;
    if (mine !== token || !playing) return;
    useLive.setState({ next: track && plan ? { track, plan, transition: pickTransition(playing, plan) } : null });
  };

  const listen = (f: Frame) => {
    const want = useFestival.getState().liveSound && usePlayer.getState().playing;
    if (want && !sound) { const desk = openDesk(); if (desk) sound = new LiveSound(desk); }
    if (!sound) return;
    const crowd = f.state.crowd?.kind;
    sound.bed(!want ? 0 : crowd === "wait" || crowd === "lights" ? 1 : crowd === "jump" || crowd === "pit" ? 0.75 : 0.5);
    if (want) for (const c of f.fired) if (c.lane === "sound") sound.play(c);
  };
  const quiet = () => { sound?.dispose(); sound = null; closeDesk(); };

  fest.onFrame = listen;
  setMixer(mix);
  void on(usePlayer.getState().current, false);
  const unPlayer = usePlayer.subscribe((s, prev) => {
    if (s.current?.key !== prev.current?.key) void on(s.current, true);
    else if (s.upNext !== prev.upNext || s.order !== prev.order) void peek(token);
  });
  const unBook = useBook.subscribe((s, prev) => {
    const t = usePlayer.getState().current;
    if (!t || (s.edits === prev.edits && s.acts === prev.acts)) return;
    const plan = showIfReady(t);
    if (plan && playing && JSON.stringify(plan.treatment) + plan.act !== JSON.stringify(playing.treatment) + playing.act) put(plan, editOf(t));
    void peek(token);
  });
  const unPrefs = useFestival.subscribe((s, prev) => { if (prev.liveSound && !s.liveSound) quiet(); });

  return () => {
    token++;
    fest.onFrame = null;
    setMixer(null);
    quiet();
    unPlayer(); unBook(); unPrefs();
    useLive.setState({ plan: null, runner: null, next: null, state: "idle" });
  };
}

/** Try a direction on the song without saving it. */
export function rehearse(fest: Festival, t: Playable, edit: Edit): void {
  const script = showScriptIfReady(t);
  if (!script) return;
  const plan = buildShow(metaOf(t), script, edit, { night: NIGHT, act: t.id != null ? useBook.getState().acts[t.id] : undefined });
  const runner = new ShowRunner(plan);
  fest.play(runner);
  for (const id of edit.off ?? []) runner.setCue(id, false);
  useLive.setState({ plan, runner, state: "ready" });
}

/** Listen to the whole library (once per song, ever) and put a concert together from it. */
export async function planHeadline(tracks: Playable[], heard: (n: number) => void): Promise<{ track: Playable; act: number }[]> {
  await loadBook();
  const songs = [];
  for (const [i, track] of tracks.entries()) {
    heard(i);
    const script = await showScriptFor(track);
    if (!script) continue;
    songs.push({ track, title: track.title, artist: track.artist, is8d: track.is8d, bpm: script.bpm, lufs: script.lufs, energy: editOf(track)?.treatment?.energy ?? measureEnergy(script) });
  }
  const set = headline(songs);
  useBook.getState().setOrder(Object.fromEntries(set.filter((s) => s.song.track.id != null).map((s) => [s.song.track.id, s.act])));
  return set.map((s) => ({ track: s.song.track, act: s.act }));
}
