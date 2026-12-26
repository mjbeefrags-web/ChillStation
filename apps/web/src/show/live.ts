/**
 * The show for whatever is playing: finds the song's analysis and what has been written for it, compiles the
 * cues, hands them to the festival on screen, plans the way into the next song, and runs the live sound.
 * The control desk reads and changes the same thing the festival is playing from.
 */
import { create } from "zustand";
import type { Festival } from "../festival/festival";
import { newSong, NIGHT, useFestival } from "../festival/prefs";
import { seedOf } from "../festival/setlist";
import { showScriptFor, showScriptIfReady } from "../festival/showScript";
import { closeDesk, openDesk, setMixer } from "../player/engine";
import { type Playable, upcoming, usePlayer } from "../player/store";
import { api } from "../api/client";
import { keys, queryClient } from "../api/hooks";
import { type AlbumNight, albumNight } from "./album";
import { buildShow, type Edit, isEdit } from "./book";
import { measureEnergy } from "./compile";
import { headline } from "./headline";
import { type Mix, planMix } from "./mix";
import type { InShow, ShowPlan } from "./plan";
import { type Frame, ShowRunner } from "./runner";
import { LiveSound } from "./sound";
import { slotsOf } from "./steps";
import { pickTransition, type Transition } from "./transitions";
import { autoTreatment } from "./treatment";

// ------------------------------------------------------------------ the show book (saved on the station)

const LOCAL = "chill.showbook", ORDER = "chill.night", ALBUM = "chill.albumshow";
const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || "") as T; } catch { return fallback; } };

interface Book {
  edits: Record<string, Edit>;
  /** Acts given out by tonight's running order, by song id. */
  acts: Record<string, number>;
  /** The album being played as one show. */
  album: AlbumNight | null;
  ready: boolean;
  /** Saves a song's edit (null: back to nothing written). Returns false when only this device could keep it. */
  save(id: number, edit: Edit | null): Promise<boolean>;
  setOrder(acts: Record<string, number>): void;
  setAlbum(night: AlbumNight): void;
}

export const useBook = create<Book>((set, get) => ({
  edits: {}, acts: read(ORDER, {}), album: read<AlbumNight | null>(ALBUM, null), ready: false,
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
  setAlbum(album) { set({ album }); localStorage.setItem(ALBUM, JSON.stringify(album)); },
}));

let loading: Promise<void> | null = null;
export function loadBook(): Promise<void> {
  return (loading ??= (async () => {
    const library = queryClient.fetchQuery({ queryKey: keys.library, queryFn: api.library, staleTime: 60_000 }).catch(() => null); // so every song knows its moves
    const res = await fetch("/api/v1/shows/plans", { credentials: "same-origin" }).catch(() => null);
    const saved: Record<string, unknown> = res?.ok ? await res.json().catch(() => ({})) : {};
    const all = { ...read<Record<string, unknown>>(LOCAL, {}), ...saved };
    useBook.setState({ edits: Object.fromEntries(Object.entries(all).filter((e): e is [string, Edit] => isEdit(e[1]))), ready: true });
    await library;
  })());
}

const editOf = (t: Playable): Edit | null => (t.id != null && useBook.getState().edits[t.id]) || null;
/** The same recording always gets the same generated show, whichever list it was started from. */
const metaOf = (t: Playable) => ({ key: t.id != null ? `lib-${t.id}` : t.src, title: t.title, artist: t.artist });

let known: { songs: unknown; slots: Map<number, number> } | null = null;
/** Which moves are this song's own: from where it comes on its album. */
function slotOf(t: Playable): number | undefined {
  const songs = queryClient.getQueryData<Awaited<ReturnType<typeof api.library>>>(keys.library)?.songs;
  if (!songs || t.id == null) return undefined;
  if (known?.songs !== songs) known = { songs, slots: slotsOf(songs) };
  return known.slots.get(t.id);
}
/** Its place in the album show, when that is what's being played. */
const inShow = (t: Playable): (InShow & { act: number }) | null => { const a = useBook.getState().album; return (t.id != null && a && usePlayer.getState().contextUrl === a.url && a.songs[t.id]) || null; };
function placeOf(t: Playable): { act?: number; slot?: number; show: InShow | null } {
  const s = inShow(t);
  return { slot: slotOf(t), act: s?.act ?? (t.id != null ? useBook.getState().acts[t.id] : undefined), show: s && { part: s.part, no: s.no, of: s.of } };
}

/** A song's show file, analysing it first if nobody has. null: it can't be analysed. */
export async function showFor(t: Playable, night = NIGHT): Promise<ShowPlan | null> {
  const [script] = await Promise.all([showScriptFor(t), loadBook()]);
  return script && buildShow(metaOf(t), script, editOf(t), { night, ...placeOf(t) });
}
function showIfReady(t: Playable): ShowPlan | null {
  const script = showScriptIfReady(t);
  return script ? buildShow(metaOf(t), script, editOf(t), { night: NIGHT, ...placeOf(t) }) : null;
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
  let fresh: string | null = null; // the song the festival was last started afresh for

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
    if (t && t.key !== fresh) { fresh = t.key; newSong(seedOf(t.key)); } // before its show goes on: it forgets the last song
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
    else if (s.contextUrl !== prev.contextUrl) void on(s.current, false); // the same song, now as part of an album show
    else if (s.upNext !== prev.upNext || s.order !== prev.order) void peek(token);
  });
  const unBook = useBook.subscribe((s, prev) => {
    const t = usePlayer.getState().current;
    if (!t || (s.edits === prev.edits && s.acts === prev.acts && s.album === prev.album)) return;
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
  const plan = buildShow(metaOf(t), script, edit, { night: NIGHT, ...placeOf(t) });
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

let night = 0;
/**
 * Play an album as one show, in its own order. It starts straight away; the songs nobody has listened to yet are
 * listened to while it plays, and the running order of what is still to come is settled as they come in.
 */
export async function startAlbumShow(album: { id: number; title: string }, tracks: Playable[]): Promise<void> {
  const mine = ++night, url = `/album/${album.id}?show=1`, songs = tracks.filter((t) => t.id != null).map((track) => ({ track, id: track.id!, energy: null as number | null }));
  if (!songs.length) return;
  const heard = (s: (typeof songs)[number]) => { const script = showScriptIfReady(s.track); if (script) s.energy = editOf(s.track)?.treatment?.energy ?? measureEnergy(script); };
  songs.forEach(heard);
  useBook.getState().setAlbum(albumNight(url, album.title, songs));
  const player = usePlayer.getState(), after = player.upNext.filter((t) => !songs.some((s) => s.id === t.id)); // nothing cuts into the show: it waits until the end
  usePlayer.setState({ upNext: [] });
  player.playList([...songs.map((s) => s.track), ...after], 0, { label: `${album.title}, the show`, url, shuffle: false });
  await loadBook();
  for (const s of songs) {
    if (s.energy !== null) continue;
    await showScriptFor(s.track);
    const p = usePlayer.getState(); if (mine !== night || p.contextUrl !== url) return; // something else is on now
    heard(s);
    const on = songs.findIndex((x) => x.id === p.current?.id);
    useBook.getState().setAlbum(albumNight(url, album.title, songs, on + 1, useBook.getState().album));
  }
}
