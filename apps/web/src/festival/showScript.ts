/**
 * Show scripts for songs: fetched from the station if another device already analysed
 * the song, otherwise decoded + analysed here (in a worker) and saved back for everyone.
 */
import type { Playable } from "../player/store";
import { ANALYSIS_RATE, SHOW_VERSION, type ShowScript } from "./analysis/analyze";

export type { ShowScript } from "./analysis/analyze";

const cache = new Map<string, Promise<ShowScript | null>>();
let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, (r: { script?: ShowScript; error?: string }) => void>();
// Analyse one song at a time: decoding a whole song uses real memory on phones.
let queue: Promise<unknown> = Promise.resolve();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./analysis/worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; script?: ShowScript; error?: string }>) => {
      waiting.get(e.data.id)?.(e.data);
      waiting.delete(e.data.id);
    };
  }
  return worker;
}

/** The cache key: library songs by id, previews by their address. */
const keyOf = (t: Playable) => (t.id != null ? `id:${t.id}` : `src:${t.src}`);

/** The song's show script, or null if it can't be analysed (e.g. a preview from another site). */
export function showScriptFor(track: Playable): Promise<ShowScript | null> {
  const key = keyOf(track);
  let p = cache.get(key);
  if (!p) {
    p = load(track).catch(() => null);
    cache.set(key, p);
  }
  return p;
}

/** Just the cached result, if it's ready (no loading). */
const ready = new Map<string, ShowScript | null>();
export function showScriptIfReady(track: Playable): ShowScript | null | undefined {
  return ready.get(keyOf(track));
}

async function load(track: Playable): Promise<ShowScript | null> {
  const key = keyOf(track);
  if (track.id != null) {
    const saved = await fetch(`/api/v1/shows/${track.id}`, { credentials: "same-origin" }).catch(() => null);
    if (saved?.ok) {
      const script = (await saved.json()) as ShowScript;
      if (script.v === SHOW_VERSION) { ready.set(key, script); return script; }
    }
  }
  const script = await (queue = queue.then(() => analyseSong(track.src), () => analyseSong(track.src))) as ShowScript | null;
  ready.set(key, script);
  if (script && track.id != null) {
    void fetch(`/api/v1/shows/${track.id}`, {
      method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(script),
    }).catch(() => undefined);
  }
  return script;
}

async function analyseSong(src: string): Promise<ShowScript | null> {
  const res = await fetch(src, { credentials: "same-origin" });
  if (!res.ok) return null;
  const bytes = await res.arrayBuffer();
  // An offline context at the analysis rate decodes *and* resamples in one step.
  const ctx = new OfflineAudioContext(1, 1, ANALYSIS_RATE);
  const audio = await ctx.decodeAudioData(bytes);
  const pcm = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < data.length; i++) pcm[i] += data[i] / audio.numberOfChannels;
  }
  const id = nextId++;
  const result = await new Promise<{ script?: ShowScript; error?: string }>((resolve) => {
    waiting.set(id, resolve);
    getWorker().postMessage({ id, pcm }, [pcm.buffer]);
  });
  return result.script ?? null;
}
