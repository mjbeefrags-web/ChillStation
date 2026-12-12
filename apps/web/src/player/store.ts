import { create } from "zustand";
import type { Track } from "../api/client";
import { shuffled } from "../lib/format";

/** Anything the player can play: a library track, or a 30-second catalog preview. */
export interface Playable {
  id: number | null; // null for previews
  key: string;       // unique within a queue
  title: string;
  artist: string;
  album: string;
  albumId: number | null;
  src: string;
  art: string;
  duration: number | null;
  liked: boolean;
  is8d: boolean;
  preview?: boolean;
}

export type Repeat = "off" | "all" | "one";
export type Panel = "queue" | "lyrics" | null;

export const fromTrack = (t: Track): Playable => ({
  id: t.id, key: `t${t.id}`, title: t.title, artist: t.artist, album: t.album, albumId: t.album_id,
  src: t.src, art: t.art, duration: t.duration ?? null, liked: t.liked, is8d: t.is_8d,
});

export interface PlayerState {
  context: Playable[];      // the list you pressed play on
  order: number[];          // indexes into context, shuffled or not
  position: number;         // where we are in `order`
  upNext: Playable[];       // "Play next" / "Add to queue", played before the context continues
  current: Playable | null;
  contextLabel: string;
  contextUrl: string;

  playing: boolean;
  time: number;
  duration: number;
  buffering: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: Repeat;
  sleepAt: number | null;   // epoch ms
  sleepAfterTrack: boolean;

  panel: Panel;
  stage: boolean;
  visualizer: boolean;

  // actions
  playList(tracks: Playable[], start?: number, opts?: { shuffle?: boolean; label?: string; url?: string }): void;
  playNext(tracks: Playable[]): void;
  addToQueue(tracks: Playable[]): void;
  removeUpNext(index: number): void;
  reorderUpNext(from: number, to: number): void;
  jumpTo(orderPosition: number): void;
  next(auto?: boolean): void;
  prev(): void;
  toggleShuffle(): void;
  cycleRepeat(): void;
  setPanel(panel: Panel): void;
  togglePanel(panel: Exclude<Panel, null>): void;
  setStage(open: boolean): void;
  setSleep(minutes: number | "track" | null): void;
  markLiked(id: number, liked: boolean): void;
  autoplay: boolean;
  setAutoplay(on: boolean): void;
}

function orderFor(length: number, shuffle: boolean, first: number): number[] {
  const all = Array.from({ length }, (_, i) => i);
  if (!shuffle) return all;
  return [first, ...shuffled(all.filter((i) => i !== first))];
}

export const usePlayer = create<PlayerState>((set, get) => ({
  context: [], order: [], position: 0, upNext: [], current: null, contextLabel: "", contextUrl: "",
  playing: false, time: 0, duration: 0, buffering: false, volume: 0.8, muted: false,
  shuffle: false, repeat: "off", sleepAt: null, sleepAfterTrack: false,
  panel: null, stage: false, visualizer: false,
  autoplay: localStorage.getItem("chill:autoplay") !== "off",

  playList(tracks, start = 0, opts = {}) {
    if (!tracks.length) return;
    const shuffle = opts.shuffle ?? get().shuffle;
    const first = opts.shuffle && start === 0 ? Math.floor(Math.random() * tracks.length) : start;
    const order = orderFor(tracks.length, shuffle, first);
    set({
      context: tracks, order, position: shuffle ? 0 : first, current: tracks[first], shuffle,
      contextLabel: opts.label ?? "", contextUrl: opts.url ?? "", playing: true, time: 0,
    });
  },

  playNext(tracks) {
    const items = tracks.map((t) => ({ ...t, key: `${t.key}:${Math.random().toString(36).slice(2, 7)}` }));
    if (!get().current) return get().playList(tracks);
    set({ upNext: [...items, ...get().upNext] });
  },

  addToQueue(tracks) {
    const items = tracks.map((t) => ({ ...t, key: `${t.key}:${Math.random().toString(36).slice(2, 7)}` }));
    if (!get().current) return get().playList(tracks);
    set({ upNext: [...get().upNext, ...items] });
  },

  removeUpNext(index) {
    set({ upNext: get().upNext.filter((_, i) => i !== index) });
  },

  reorderUpNext(from, to) {
    const up = [...get().upNext];
    if (from < 0 || from >= up.length) return;
    const [moved] = up.splice(from, 1);
    up.splice(Math.max(0, Math.min(up.length, to)), 0, moved);
    set({ upNext: up });
  },

  jumpTo(orderPosition) {
    const { context, order } = get();
    const track = context[order[orderPosition]];
    if (track) set({ position: orderPosition, current: track, playing: true, time: 0 });
  },

  next(auto = false) {
    const s = get();
    if (auto && s.repeat === "one" && s.current) {
      set({ time: 0, playing: true, current: { ...s.current } }); // new object restarts the same song
      return;
    }
    if (s.upNext.length) {
      const [head, ...rest] = s.upNext;
      set({ current: head, upNext: rest, playing: true, time: 0 });
      return;
    }
    let position = s.position + 1;
    if (position >= s.order.length) {
      if (s.repeat === "off" && auto) {
        set({ playing: false, time: 0 });
        return;
      }
      position = 0;
    }
    const track = s.context[s.order[position]];
    if (track) set({ position, current: track, playing: true, time: 0 });
  },

  prev() {
    const s = get();
    const position = Math.max(0, s.position - 1);
    const track = s.context[s.order[position]];
    if (track) set({ position, current: { ...track }, playing: true, time: 0 });
  },

  toggleShuffle() {
    const s = get();
    const shuffle = !s.shuffle;
    if (!s.context.length) return set({ shuffle });
    const currentIndex = s.order[s.position] ?? 0;
    // Keep the current song where it is; reshuffle (or restore) everything after it.
    const order = shuffle
      ? [currentIndex, ...shuffled(s.context.map((_, i) => i).filter((i) => i !== currentIndex))]
      : s.context.map((_, i) => i);
    set({ shuffle, order, position: shuffle ? 0 : currentIndex });
  },

  cycleRepeat() {
    const next: Record<Repeat, Repeat> = { off: "all", all: "one", one: "off" };
    set({ repeat: next[get().repeat] });
  },

  setPanel(panel) { set({ panel }); },
  togglePanel(panel) { set({ panel: get().panel === panel ? null : panel }); },
  setStage(open) { set({ stage: open }); },

  setSleep(minutes) {
    if (minutes === null) return set({ sleepAt: null, sleepAfterTrack: false });
    if (minutes === "track") return set({ sleepAt: null, sleepAfterTrack: true });
    set({ sleepAt: Date.now() + minutes * 60_000, sleepAfterTrack: false });
  },

  markLiked(id, liked) {
    const patch = (t: Playable) => (t.id === id ? { ...t, liked } : t);
    const s = get();
    set({
      context: s.context.map(patch), upNext: s.upNext.map(patch),
      current: s.current ? patch(s.current) : null,
    });
  },

  setAutoplay(on) {
    localStorage.setItem("chill:autoplay", on ? "on" : "off");
    set({ autoplay: on });
  },
}));

/** What comes after the current song, in play order (for the queue panel). */
export function upcoming(s: PlayerState): { track: Playable; position: number }[] {
  return s.order.slice(s.position + 1).map((index, i) => ({ track: s.context[index], position: s.position + 1 + i }));
}
