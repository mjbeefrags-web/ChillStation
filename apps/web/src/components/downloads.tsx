import { useMemo } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api, type CatalogSong, type Job } from "../api/client";
import { keys, queryClient, useDownloads, usePlaylists, useSystem} from "../api/hooks";
import { go } from "../lib/actions";
import { mmss, plural, sourceLabel } from "../lib/format";
import { toggle } from "../player/engine";
import { usePlayer, type Playable } from "../player/store";
import { Icon } from "./Icon";
import { Art, ArtistLink } from "./tracks";
import { prompt, toast } from "./ui";

// ------------------------------------------------------------------ where downloads go

interface Prefs { target: string; variant: "original" | "8d"; set(p: Partial<Pick<Prefs, "target" | "variant">>): void }
export const useDownloadPrefs = create<Prefs>()(persist(
  (set) => ({ target: "album", variant: "original", set: (p) => set(p) }),
  { name: "chill.download-prefs" },
));

export function DownloadOptions() {
  const { target, variant, set } = useDownloadPrefs();
  const { data: playlists = [] } = usePlaylists();
  const valid = target === "album" || target === "new" || playlists.some((p) => String(p.id) === target);
  return (
    <div className="dlOptions">
      <label className="select">
        <span className="visuallyHidden">Save downloads to</span>
        <select value={valid ? target : "album"} onChange={(e) => set({ target: e.target.value })} aria-label="Save downloads to">
          <option value="album">Save to its album</option>
          {playlists.map((p) => <option key={p.id} value={p.id}>Add to {p.name}</option>)}
          <option value="new">Add to a new playlist…</option>
        </select>
        <Icon name="chev-down" />
      </label>
      <div className="segmented" role="radiogroup" aria-label="Version">
        {(["original", "8d"] as const).map((v) => (
          <button key={v} type="button" role="radio" aria-checked={variant === v} onClick={() => set({ variant: v })}>
            {v === "original" ? "Original" : "8D"}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Queue songs with the current options. Returns false if the person cancelled. */
export async function startDownload(songs: CatalogSong[], opts: { url?: string; playlistName?: string } = {}): Promise<boolean> {
  const { target, variant } = useDownloadPrefs.getState();
  const body: Parameters<typeof api.download>[0] = { variant };
  if (target === "new") {
    const answer = await prompt({ title: "New playlist", label: "Name", value: opts.playlistName ?? "", ok: "Create and download" });
    if (!answer) return false;
    body.new_playlist = answer.value;
  } else if (target !== "album") body.playlist_id = Number(target);
  if (opts.url) body.url = opts.url;
  else body.songs = songs;
  try {
    const queued = await api.download(body);
    queryClient.setQueryData(keys.downloads, (old: { jobs: Job[]; active: number } | undefined) => {
      const jobs = [...queued.jobs, ...(old?.jobs ?? []).filter((j) => !queued.jobs.some((q) => q.id === j.id))];
      return { jobs, active: jobs.filter((j) => j.active).length };
    });
    if (queued.playlist_id) void queryClient.invalidateQueries({ queryKey: keys.playlists });
    const n = queued.jobs.length;
    toast(n === 1 ? `Downloading ${queued.jobs[0].title || "your link"}` : `Downloading ${plural(n, "song")}`, "info",
      { label: "View", run: () => go("/downloads") });
    return true;
  } catch (e) {
    toast((e as Error).message, "error");
    return false;
  }
}

/** Latest download job for each catalog key, so buttons can show progress. */
export function useJobsByKey(): Map<string, Job> {
  const { data } = useDownloads();
  return useMemo(() => {
    const map = new Map<string, Job>();
    for (const job of [...(data?.jobs ?? [])].reverse()) if (job.key) map.set(job.key, job);
    return map;
  }, [data]);
}

export function DownloadButton({ song, job }: { song: CatalogSong; job?: Job }) {
  const downloads = useSystem().data?.downloads ?? true;
  if (!downloads && !song.owned && job?.status !== "done") return null;
  const state = song.owned || job?.status === "done" ? "done" : job?.active ? "busy" : job?.status === "error" ? "error" : "idle";
  const label = {
    done: `${song.title} is in your library`,
    busy: `Downloading ${song.title}, ${Math.round((job?.progress ?? 0) * 100)}%`,
    error: `Download of ${song.title} failed. Try again`,
    idle: `Download ${song.title}`,
  }[state];
  return (
    <button type="button" className="dlBtn" data-state={state} aria-label={label} title={job?.status === "error" ? job.message : label}
      data-indeterminate={state === "busy" && !(job && job.progress > 0) ? "" : undefined}
      style={{ ["--p" as string]: job?.progress ?? 0 }}
      disabled={state === "busy"}
      onClick={() => {
        if (state === "done") return job?.track ? go(`/album/${job.track.album_id}`) : go(`/search?q=${encodeURIComponent(song.title)}`);
        if (state === "error" && job) return void api.retry(job.id).catch((e) => toast(e.message, "error"));
        void startDownload([song]);
      }}>
      <svg className="ring" viewBox="0 0 38 38" aria-hidden="true">
        <circle className="track" cx="19" cy="19" r="18" /><circle className="bar" cx="19" cy="19" r="18" />
      </svg>
      <Icon name={state === "done" ? "check" : state === "error" ? "retry" : "download"} />
    </button>
  );
}

export const previewOf = (song: CatalogSong): Playable => ({
  id: null, key: `p:${song.key}`, title: song.title, artist: song.artist, album: song.album, albumId: null,
  src: song.preview, art: song.artwork_small || song.artwork, duration: 30, liked: false, is8d: false, preview: true,
});

export function CatalogRows({ songs, showAlbum = true, numbered = false }: { songs: CatalogSong[]; showAlbum?: boolean; numbered?: boolean }) {
  const jobs = useJobsByKey();
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  return (
    <div className="rows catalogRows" role="list">
      {songs.map((song, i) => {
        const isCurrent = current?.key === `p:${song.key}`;
        return (
          <div key={song.key + i} role="listitem" className={`row ${isCurrent ? "isCurrent" : ""} ${isCurrent && playing ? "isPlaying" : ""}`}>
            <button className="rowIndex" type="button" disabled={!song.preview}
              aria-label={song.preview ? `Preview ${song.title}` : `No preview for ${song.title}`}
              onClick={() => (isCurrent ? toggle() : usePlayer.getState().playList(
                songs.filter((s) => s.preview).map(previewOf), songs.filter((s) => s.preview).indexOf(song), { label: "Previews" }))}>
              <span className="rowNum">{numbered ? song.track_number || i + 1 : i + 1}</span>
              <Icon name={isCurrent && playing ? "pause" : "play"} className="icon rowPlay" />
              <span className="eq" aria-hidden="true"><i /><i /><i /></span>
            </button>
            <div className="rowMain">
              {!numbered && <span className="rowArt"><Art src={song.artwork_small || song.artwork} name={song.title} /></span>}
              <span className="rowText">
                <span className="rowTitle">{song.title}{song.explicit && <span className="tag muted">E</span>}
                  {song.owned && <span className="tag ok">In library</span>}</span>
                <ArtistLink className="rowArtist" name={song.artist} />
              </span>
            </div>
            {showAlbum && <span className="rowAlbum">{song.album}</span>}
            <div className="rowEnd">
              <span className="source">{sourceLabel(song.source)}</span>
              <span className="rowTime">{mmss(song.duration)}</span>
              <DownloadButton song={song} job={jobs.get(song.key)} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function JobArt({ job }: { job: Job }) {
  return <span className="jobArt"><Art src={job.track?.art || job.artwork} name={job.title || "?"} /></span>;
}
