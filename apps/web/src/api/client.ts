import type { components } from "./schema";

type S = components["schemas"];
export type Track = S["TrackOut"];
export type Album = S["AlbumOut"];
export type AlbumDetail = S["AlbumDetail"];
export type Playlist = S["PlaylistOut"];
export type PlaylistDetail = S["PlaylistDetail"];
export type Home = S["HomeOut"];
export type Library = S["LibraryOut"];
export type LibrarySearch = S["LibrarySearchOut"];
export type Liked = S["LikedOut"];
export type CatalogSong = S["CatalogSong"];
export type CatalogAlbum = S["CatalogAlbum"];
export type CatalogAlbumDetail = S["CatalogAlbumDetail"];
export type CatalogSearch = S["CatalogSearchOut"];
export type Job = S["JobOut"];
export type Downloads = S["DownloadsOut"];
export type Queued = S["Queued"];
export type Lyrics = S["LyricsOut"];
export type SystemInfo = S["SystemOut"];
export type Device = S["DeviceOut"];
export type Pairing = S["PairingOut"];
export type Folder = S["FolderOut"];
export type ImportResult = S["ImportResult"];
export type Suggestion = S["SuggestionOut"];
export type ExportEntry = S["ExportEntry"];
export type DownloadRequest = S["DownloadRequest"];
export type Recap = S["RecapOut"];
export type Portrait = S["PortraitOut"];
export type ImportPreview = S["ImportPreview"];
export type ImportQueued = S["ImportQueued"];
export type Shelf = S["ShelfOut"];
export interface PopularPick { index: number; title: string; by: string; search: string; album: string }
export type Recommend = S["RecommendOut"];
export type Mix = S["Mix"];
export type Because = S["Because"];
export type ArtistPage = S["ArtistOut"];
export type ArtistSong = S["ArtistSong"];
export type Discover = S["DiscoverOut"];
export type Kind = Track["kind"];

export const API = "/api/v1";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function messageFrom(body: unknown, status: number): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
  }
  if (status === 0) return "Festi isn't reachable. Is the server running?";
  return `Something went wrong (${status}).`;
}

export async function request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(/^(https?:)?\/\/|^\/api\//.test(path) ? path : API + path, {
      credentials: "same-origin",
      ...rest,
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, messageFrom(null, 0));
  }
  if (response.status === 204) return undefined as T;
  const type = response.headers.get("content-type") ?? "";
  const body = type.includes("json") ? await response.json().catch(() => null) : await response.text();
  if (!response.ok) throw new ApiError(response.status, messageFrom(body, response.status));
  return body as T;
}

const get = <T>(path: string) => request<T>(path);
const send = <T>(method: string, path: string, json?: unknown) => request<T>(path, { method, json: json ?? {} });

export const api = {
  system: () => get<SystemInfo>("/system"),
  home: () => get<Home>("/home"),
  library: () => get<Library>("/library"),
  liked: () => get<Liked>("/liked"),
  search: (q: string) => get<LibrarySearch>(`/search?q=${encodeURIComponent(q)}`),
  album: (id: number) => get<AlbumDetail>(`/albums/${id}`),
  tracks: (ids: number[]) => get<Track[]>(`/tracks?ids=${ids.join(",")}`),
  like: (id: number, liked: boolean) => send<Track>("PUT", `/tracks/${id}/like`, { liked }),
  played: (id: number, duration?: number) =>
    request<Track>(`/tracks/${id}/played${duration ? `?duration=${Math.round(duration)}` : ""}`, { method: "POST", json: {} }),
  deleteTrack: (id: number) => send<void>("DELETE", `/tracks/${id}`),
  lyrics: (id: number) => get<Lyrics>(`/lyrics/${id}`),

  playlists: () => get<Playlist[]>("/playlists"),
  playlist: (id: number) => get<PlaylistDetail>(`/playlists/${id}`),
  createPlaylist: (name: string, track_ids: number[] = [], description = "") =>
    send<PlaylistDetail>("POST", "/playlists", { name, track_ids, description }),
  updatePlaylist: (id: number, patch: { name?: string; description?: string }) =>
    send<PlaylistDetail>("PATCH", `/playlists/${id}`, patch),
  deletePlaylist: (id: number) => send<void>("DELETE", `/playlists/${id}`),
  addToPlaylist: (id: number, track_ids: number[]) => send<PlaylistDetail>("POST", `/playlists/${id}/tracks`, { track_ids }),
  removeFromPlaylist: (id: number, trackId: number) => send<PlaylistDetail>("DELETE", `/playlists/${id}/tracks/${trackId}`),
  reorderPlaylist: (id: number, track_ids: number[]) => send<PlaylistDetail>("PUT", `/playlists/${id}/order`, { track_ids }),
  playlistFiles: (id: number) => get<ExportEntry[]>(`/playlists/${id}/files`),

  catalogSearch: (q: string) => get<CatalogSearch>(`/catalog/search?q=${encodeURIComponent(q)}`),
  artist: (name: string) => get<ArtistPage>(`/catalog/artist?name=${encodeURIComponent(name)}`),
  catalogAlbum: (key: string) => get<CatalogAlbumDetail>(`/catalog/albums/${encodeURIComponent(key)}`),

  downloads: () => get<Downloads>("/downloads"),
  download: (body: Partial<DownloadRequest>) => send<Queued>("POST", "/downloads", body),
  retry: (id: number) => send<Job>("POST", `/downloads/${id}/retry`),
  cancel: (id: number) => send<void>("POST", `/downloads/${id}/cancel`),
  clearFinished: () => send<void>("DELETE", "/downloads/finished"),

  devices: () => get<Device[]>("/devices"),
  pairing: () => send<Pairing>("POST", "/devices/pairing"),
  forgetDevice: (id: number) => send<void>("DELETE", `/devices/${id}`),
  login: (password: string) => send<{ ok: boolean }>("POST", "/auth/login", { password }),

  folders: () => get<Folder[]>("/library/folders"),
  addFolder: (path: string, watch = true) => send<ImportResult>("POST", "/library/folders", { path, watch }),
  rescanFolder: (id: number) => send<ImportResult>("POST", `/library/folders/${id}/rescan`),
  removeFolder: (id: number, removeSongs: boolean) =>
    send<void>("DELETE", `/library/folders/${id}?remove_songs=${removeSongs}`),
  upload: (files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return request<Track[]>("/library/upload", { method: "POST", body: form });
  },
  progress: (id: number, seconds: number) =>
    request<Track>(`/tracks/${id}/progress?seconds=${Math.round(seconds)}`, { method: "POST", json: {} }),

  recap: (year?: number) => get<Recap>(`/recap${year ? `?year=${year}` : ""}`),
  portrait: () => get<Portrait>("/portrait"),

  importPreview: (body: { url?: string; text?: string; name?: string }) =>
    send<ImportPreview>("POST", "/import/preview", body),
  importRun: (body: { url?: string; text?: string; name?: string }) =>
    send<ImportQueued>("POST", "/import", body),

  shelf: (kind: string) => get<Shelf>(`/shelves/${kind}`),
  seedShelf: (kind: string) => send<{ queued: number }>("POST", `/shelves/${kind}/seed`),
  popular: (kind: string) => get<PopularPick[]>(`/shelves/${kind}/popular`),
  addPopular: (kind: string, index: number) => send<{ queued: number }>("POST", `/shelves/${kind}/popular/${index}`),

  recommend: () => get<Recommend>("/recommend"),
  recommendNext: (seed?: number | null, limit = 25) =>
    get<{ tracks: Track[] }>(`/recommend/next?limit=${limit}${seed ? `&seed=${seed}` : ""}`),
  discover: (limit = 24) => get<Discover>(`/recommend/discover?limit=${limit}`),
};
