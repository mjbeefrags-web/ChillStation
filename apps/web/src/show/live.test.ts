import { beforeAll, expect, it, vi } from "vitest";

/** Every song after the first has to get its own show too: starting afresh for a new song must not throw it away. */
const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
vi.stubGlobal("window", Object.assign(globalThis, { addEventListener: () => {} }));
vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => ({}) }));
vi.mock("../player/engine", () => ({ openDesk: () => null, closeDesk: () => {}, setMixer: () => {} }));
vi.mock("../festival/showScript", async () => { const s = (await import("./fixture")).song(); return { showScriptFor: async () => s, showScriptIfReady: () => s }; });

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let live: Any, player: Any, prefs: Any;
beforeAll(async () => {
  live = await import("./live");
  player = (await import("../player/store")).usePlayer;
  prefs = await import("../festival/prefs");
});
const song = (id: number) => ({ key: `k${id}`, id, title: `Song ${id}`, artist: "Somebody", src: `/s/${id}` });

it("plays each song's own show when one song follows another, after starting it afresh", () => {
  const did: string[] = [];
  const fest: Any = { show: null, play(r: Any) { fest.show = r; did.push(r ? r.plan.title : "nothing"); }, change() { did.push("change"); }, newSong() { fest.show = null; did.push("afresh"); } };
  prefs.setActiveFestival(fest, null);
  player.setState({ current: song(1), contextUrl: "" });
  const off = live.attachShow(fest);
  expect(fest.show?.plan.title).toBe("Song 1");
  did.length = 0;
  player.setState({ current: song(2) });
  expect(fest.show?.plan.title).toBe("Song 2");
  expect(did[0]).toBe("afresh");
  expect(did.at(-1)).toBe("Song 2");
  expect(fest.show).toBe(live.useLive.getState().runner);
  off();
});

it("plays an album show straight through, and what was queued comes after it", async () => {
  player.setState({ current: null, context: [], order: [], position: 0, upNext: [song(3), song(90)], shuffle: true });
  await live.startAlbumShow({ id: 7, title: "Album" }, [1, 2, 3, 4].map(song));
  const heard = [player.getState().current.id];
  for (let i = 0; i < 4; i++) { player.getState().next(); heard.push(player.getState().current.id); }
  expect(heard).toEqual([1, 2, 3, 4, 90]);
});
