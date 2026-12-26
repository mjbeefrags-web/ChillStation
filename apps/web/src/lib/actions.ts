/* Shared actions behind menus, buttons and keyboard shortcuts. */
import { api, type Album, type Playlist, type Track } from "../api/client";
import { invalidateLibrary, keys, queryClient } from "../api/hooks";
import { confirm, prompt, toast, type MenuItem } from "../components/ui";
import { artistUrl } from "./format";
import { fromTrack, usePlayer } from "../player/store";

let navigateFn: (to: string) => void = (to) => location.assign(`/app${to}`);
export const setNavigator = (fn: (to: string) => void) => { navigateFn = fn; };
export const go = (to: string) => navigateFn(to);

function refreshPlaylists(id?: number) {
  void queryClient.invalidateQueries({ queryKey: keys.playlists });
  void queryClient.invalidateQueries({ queryKey: keys.home });
  void queryClient.invalidateQueries({ queryKey: keys.library });
  if (id) void queryClient.invalidateQueries({ queryKey: keys.playlist(id) });
}

export async function newPlaylist(trackIds: number[] = []): Promise<number | null> {
  const answer = await prompt({ title: "New playlist", label: "Name", ok: "Create", extra: "" });
  if (!answer) return null;
  try {
    const created = await api.createPlaylist(answer.value, trackIds, answer.extra);
    refreshPlaylists(created.id);
    toast(trackIds.length ? `Added to ${created.name}` : `Created ${created.name}`, "info",
      { label: "Open", run: () => go(`/playlist/${created.id}`) });
    return created.id;
  } catch (e) {
    toast((e as Error).message, "error");
    return null;
  }
}

export async function addToPlaylist(playlist: Playlist, trackIds: number[]): Promise<void> {
  try {
    await api.addToPlaylist(playlist.id, trackIds);
    refreshPlaylists(playlist.id);
    toast(`Added to ${playlist.name}`, "info", { label: "Open", run: () => go(`/playlist/${playlist.id}`) });
  } catch (e) {
    toast((e as Error).message, "error");
  }
}

export function playlistSubmenu(trackIds: number[]): MenuItem[] {
  const playlists = queryClient.getQueryData<Playlist[]>(keys.playlists) ?? [];
  return [
    { label: "New playlist…", icon: "plus", onSelect: () => void newPlaylist(trackIds) },
    ...(playlists.length ? [{ label: "", separator: true } as MenuItem] : []),
    ...playlists.map((p) => ({ label: p.name, icon: "playlist", onSelect: () => void addToPlaylist(p, trackIds) })),
  ];
}

export async function ensurePlaylists(): Promise<void> {
  await queryClient.prefetchQuery({ queryKey: keys.playlists, queryFn: api.playlists });
}

export async function setLiked(track: { id: number; title: string }, liked: boolean): Promise<void> {
  usePlayer.getState().markLiked(track.id, liked);
  try {
    await api.like(track.id, liked);
    invalidateLibrary();
    toast(liked ? "Added to Liked songs" : "Removed from Liked songs");
  } catch (e) {
    usePlayer.getState().markLiked(track.id, !liked);
    toast((e as Error).message, "error");
  }
}

export function trackMenu(track: Track, opts: { playlistId?: number } = {}): MenuItem[] {
  const items: MenuItem[] = [
    { label: "Play next", icon: "play-next", onSelect: () => { usePlayer.getState().playNext([fromTrack(track)]); toast("Playing next"); } },
    { label: "Add to queue", icon: "queue", onSelect: () => { usePlayer.getState().addToQueue([fromTrack(track)]); toast("Added to queue"); } },
    { label: "Add to playlist", icon: "plus", items: playlistSubmenu([track.id]) },
    { label: track.liked ? "Remove from Liked songs" : "Add to Liked songs", icon: track.liked ? "heart-fill" : "heart",
      onSelect: () => void setLiked(track, !track.liked) },
    { label: "", separator: true },
    { label: "Go to album", icon: "album", onSelect: () => go(`/album/${track.album_id}`) },
    ...(track.artist ? [{ label: "Go to artist", icon: "mic", onSelect: () => go(artistUrl(track.artist)) } satisfies MenuItem] : []),
  ];
  if (track.source_url) items.push({ label: "Open the source video", icon: "link", onSelect: () => window.open(track.source_url, "_blank", "noopener") });
  if (opts.playlistId) {
    const pid = opts.playlistId;
    items.push({ label: "Remove from this playlist", icon: "close", onSelect: async () => {
      await api.removeFromPlaylist(pid, track.id).catch((e) => toast(e.message, "error"));
      refreshPlaylists(pid);
    } });
  }
  items.push({ label: "Delete from library", icon: "trash", danger: true, onSelect: async () => {
    const ok = await confirm({ title: `Delete ${track.title}?`, ok: "Delete song",
      body: track.source === "import" ? "It's removed from Festi. The file in your music folder stays." :
        "The song and its downloaded file are removed from this computer." });
    if (!ok) return;
    await api.deleteTrack(track.id).then(() => { invalidateLibrary(); toast(`Deleted ${track.title}`); })
      .catch((e) => toast(e.message, "error"));
  } });
  return items;
}

export function playTracks(tracks: Track[], start = 0, opts: { shuffle?: boolean; label?: string; url?: string } = {}) {
  usePlayer.getState().playList(tracks.map(fromTrack), start, opts);
}

/** An album's songs, fetched once and cached, so right-click actions are instant the second time. */
export async function albumTracks(id: number): Promise<Track[]> {
  const detail = await queryClient.fetchQuery({ queryKey: keys.album(id), queryFn: () => api.album(id) });
  return detail.tracks;
}

/** Right-click menu for an album or single cover, so you can queue it without opening it. */
export function albumMenu(album: Album): MenuItem[] {
  const label = album.title;
  const url = `/album/${album.id}`;
  const run = (fn: (tracks: Track[]) => void) => async () => {
    try {
      const tracks = await albumTracks(album.id);
      if (!tracks.length) return toast("This album has no songs yet");
      fn(tracks);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const player = () => usePlayer.getState();
  return [
    { label: "Play", icon: "play", onSelect: () => void run((t) => playTracks(t, 0, { label, url }))() },
    { label: "Shuffle", icon: "shuffle", onSelect: () => void run((t) => playTracks(t, 0, { label, url, shuffle: true }))() },
    { label: "Play next", icon: "play-next",
      onSelect: () => void run((t) => { player().playNext(t.map(fromTrack)); toast("Playing next"); })() },
    { label: "Add to queue", icon: "queue",
      onSelect: () => void run((t) => { player().addToQueue(t.map(fromTrack)); toast("Added to queue"); })() },
    { label: "", separator: true },
    { label: "Go to album", icon: "album", onSelect: () => go(url) },
  ];
}

/** A playlist's songs, fetched once and cached. */
export async function playlistTracks(id: number): Promise<Track[]> {
  const detail = await queryClient.fetchQuery({ queryKey: keys.playlist(id), queryFn: () => api.playlist(id) });
  return detail.tracks;
}

/** Right-click menu for a playlist, so you can play or queue it without opening it. */
export function playlistMenu(playlist: Playlist): MenuItem[] {
  const label = playlist.name;
  const url = `/playlist/${playlist.id}`;
  const run = (fn: (tracks: Track[]) => void) => async () => {
    try {
      const tracks = await playlistTracks(playlist.id);
      if (!tracks.length) return toast("This playlist has no songs yet");
      fn(tracks);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const player = () => usePlayer.getState();
  return [
    { label: "Play", icon: "play", onSelect: () => void run((t) => playTracks(t, 0, { label, url }))() },
    { label: "Shuffle", icon: "shuffle", onSelect: () => void run((t) => playTracks(t, 0, { label, url, shuffle: true }))() },
    { label: "Play next", icon: "play-next",
      onSelect: () => void run((t) => { player().playNext(t.map(fromTrack)); toast("Playing next"); })() },
    { label: "Add to queue", icon: "queue",
      onSelect: () => void run((t) => { player().addToQueue(t.map(fromTrack)); toast("Added to queue"); })() },
    { label: "", separator: true },
    { label: "Go to playlist", icon: "playlist", onSelect: () => go(url) },
  ];
}
