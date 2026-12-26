import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { native } from "../lib/native";
import { usePlayer } from "../player/store";
import { toast } from "../components/ui";
import { API, ApiError, api, type Downloads, type Job } from "./client";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => !(error instanceof ApiError && [401, 403, 404].includes(error.status)) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

export const keys = {
  system: ["system"] as const,
  home: ["home"] as const,
  library: ["library"] as const,
  liked: ["liked"] as const,
  playlists: ["playlists"] as const,
  playlist: (id: number) => ["playlist", id] as const,
  album: (id: number) => ["album", id] as const,
  search: (q: string) => ["search", q] as const,
  catalog: (q: string) => ["catalog", q] as const,
  artist: (name: string) => ["catalog", "artist", name] as const,
  catalogAlbum: (key: string) => ["catalog-album", key] as const,
  downloads: ["downloads"] as const,
  devices: ["devices"] as const,
  folders: ["folders"] as const,
  recap: (year?: number) => ["recap", year ?? "latest"] as const,
  portrait: ["portrait"] as const,
  shelf: (kind: string) => ["shelf", kind] as const,
  recommend: ["recommend"] as const,
  discover: ["discover"] as const,
};

export const useSystem = () => useQuery({ queryKey: keys.system, queryFn: api.system, staleTime: 60_000 });
export const useHome = () => useQuery({ queryKey: keys.home, queryFn: api.home });
export const useLibrary = () => useQuery({ queryKey: keys.library, queryFn: api.library });
export const useLiked = () => useQuery({ queryKey: keys.liked, queryFn: api.liked });
export const usePlaylists = () => useQuery({ queryKey: keys.playlists, queryFn: api.playlists });
export const usePlaylist = (id: number) => useQuery({ queryKey: keys.playlist(id), queryFn: () => api.playlist(id) });
export const useAlbum = (id: number) => useQuery({ queryKey: keys.album(id), queryFn: () => api.album(id) });
export const useDownloads = () => useQuery({ queryKey: keys.downloads, queryFn: api.downloads, staleTime: Infinity });
export const useDevices = () => useQuery({ queryKey: keys.devices, queryFn: api.devices });

export const useRecap = (year?: number) =>
  useQuery({ queryKey: keys.recap(year), queryFn: () => api.recap(year), staleTime: 300_000 });
export const usePortrait = () =>
  useQuery({ queryKey: keys.portrait, queryFn: api.portrait, staleTime: 300_000 });
export const useShelf = (kind: string) =>
  useQuery({ queryKey: keys.shelf(kind), queryFn: () => api.shelf(kind), staleTime: 60_000 });
export const useRecommend = () =>
  useQuery({ queryKey: keys.recommend, queryFn: api.recommend, staleTime: 120_000 });
export const useDiscover = () =>
  useQuery({ queryKey: keys.discover, queryFn: () => api.discover(), staleTime: 600_000 });

export const useLibrarySearch = (q: string) =>
  useQuery({ queryKey: keys.search(q), queryFn: () => api.search(q), enabled: q.length > 0 });

/** Preview links stop working after 15 minutes, so an open page asks for fresh ones. */
const withPreviews = { staleTime: 300_000, refetchInterval: 480_000 };
export const useArtist = (name: string) =>
  useQuery({ queryKey: keys.artist(name), queryFn: () => api.artist(name), enabled: name.length > 0, ...withPreviews, retry: false });
export const useCatalogSearch = (q: string) =>
  useQuery({ queryKey: keys.catalog(q), queryFn: () => api.catalogSearch(q), enabled: q.length > 0, staleTime: 300_000 });

export const useCatalogAlbum = (key: string) =>
  useQuery({ queryKey: keys.catalogAlbum(key), queryFn: () => api.catalogAlbum(key), ...withPreviews });

/** Everything that lists songs: refetch after the library changes. */
export function invalidateLibrary(): void {
  for (const key of [keys.home, keys.library, keys.liked, keys.playlists, keys.recommend, ["album"], ["playlist"], ["search"]]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
  // catalog results carry "owned" flags
  void queryClient.invalidateQueries({ queryKey: ["catalog"] });
  void queryClient.invalidateQueries({ queryKey: ["catalog-album"] });
}

export function useLike() {
  return useMutation({
    mutationFn: ({ id, liked }: { id: number; liked: boolean }) => api.like(id, liked),
    onMutate: ({ id, liked }) => usePlayer.getState().markLiked(id, liked),
    onError: (error, { id, liked }) => {
      usePlayer.getState().markLiked(id, !liked);
      toast(error.message, "error");
    },
    onSuccess: (_, { liked }) => {
      invalidateLibrary();
      toast(liked ? "Added to Liked songs" : "Removed from Liked songs");
    },
  });
}

export function usePlaylistMutation() {
  const qc = useQueryClient();
  return {
    invalidate: (id?: number) => {
      void qc.invalidateQueries({ queryKey: keys.playlists });
      void qc.invalidateQueries({ queryKey: keys.home });
      void qc.invalidateQueries({ queryKey: keys.library });
      if (id) void qc.invalidateQueries({ queryKey: keys.playlist(id) });
    },
  };
}

// ------------------------------------------------------------------ live events

function upsertJob(job: Job) {
  queryClient.setQueryData<Downloads>(keys.downloads, (old) => {
    const jobs = old?.jobs ?? [];
    const index = jobs.findIndex((j) => j.id === job.id);
    const next = index === -1 ? [job, ...jobs] : jobs.map((j) => (j.id === job.id ? job : j));
    return { jobs: next, active: next.filter((j) => j.active).length };
  });
}

let lastStatus = new Map<number, string>();
let libraryTimer = 0;
function libraryChanged() {
  clearTimeout(libraryTimer);
  libraryTimer = window.setTimeout(invalidateLibrary, 600); // a burst of finished downloads = one refetch
}

function reportProgress() {
  if (!native) return;
  const data = queryClient.getQueryData<Downloads>(keys.downloads);
  const active = data?.jobs.filter((j) => j.active) ?? [];
  native.setProgress(active.length ? active.reduce((sum, j) => sum + j.progress, 0) / active.length || 0.02 : null);
}

/** One EventSource for the whole app; reconnects by itself. */
export function useServerEvents(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    void queryClient.prefetchQuery({ queryKey: keys.downloads, queryFn: api.downloads });
    const source = new EventSource(`${API}/events`);
    source.addEventListener("hello", () => {
      // after a reconnect we may have missed events
      void queryClient.invalidateQueries({ queryKey: keys.downloads });
    });
    source.addEventListener("job", (e) => {
      const job = JSON.parse((e as MessageEvent).data) as Job;
      upsertJob(job);
      const before = lastStatus.get(job.id);
      lastStatus.set(job.id, job.status);
      if (before && before !== job.status && job.status === "done" && job.track) {
        libraryChanged();
        if (native && document.hidden) native.notify("Downloaded", `${job.title} · ${job.message}`);
      }
      reportProgress();
    });
    source.addEventListener("library", libraryChanged);
    source.addEventListener("playlists", () => {
      void queryClient.invalidateQueries({ queryKey: keys.playlists });
      void queryClient.invalidateQueries({ queryKey: ["playlist"] });
      void queryClient.invalidateQueries({ queryKey: keys.home });
    });
    source.addEventListener("downloads", () => void queryClient.invalidateQueries({ queryKey: keys.downloads }));
    return () => {
      source.close();
      lastStatus = new Map();
    };
  }, [enabled]);
}
