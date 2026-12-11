import type { ReactNode } from "react";
import type { Track } from "../api/client";
import { ensurePlaylists, playlistSubmenu, playTracks } from "../lib/actions";
import { plural, runtime } from "../lib/format";
import { offlineSupported, removeOffline, saveOffline, useSavedState } from "../lib/offline";
import { toggle } from "../player/engine";
import { fromTrack, usePlayer } from "../player/store";
import { Icon } from "./Icon";
import { openMenu, toast, type MenuItem } from "./ui";

export function Hero({ art, title, by, stats, children }: { art: ReactNode; title: string; by?: ReactNode; stats?: string; children?: ReactNode }) {
  const size = title.length > 34 ? "s" : title.length > 18 ? "m" : undefined;
  return (
    <header className="hero">
      {art}
      <div className="heroText">
        <h1 className="display heroTitle" data-size={size}>{title}</h1>
        {by && <div className="heroBy">{by}</div>}
        {stats && <p className="heroStats">{stats}</p>}
        {children}
      </div>
    </header>
  );
}

export function statsFor(tracks: { duration?: number | null }[], duration?: number): string {
  const total = duration ?? tracks.reduce((s, t) => s + (t.duration ?? 0), 0);
  return [plural(tracks.length, "song"), runtime(total)].filter(Boolean).join(", ");
}

/** Play / shuffle / save offline / more, for any list of library songs. */
export function CollectionActions({ tracks, label, url, extra = [], children }:
  { tracks: Track[]; label: string; url: string; extra?: MenuItem[]; children?: ReactNode }) {
  const contextUrl = usePlayer((s) => s.contextUrl);
  const playing = usePlayer((s) => s.playing);
  const isThis = contextUrl === url && Boolean(usePlayer.getState().current);
  const saved = useSavedState(tracks);
  const empty = tracks.length === 0;

  const offline = async () => {
    if (saved === "all") {
      await removeOffline(tracks);
      return toast(`Removed ${label} from this device`);
    }
    toast(`Saving ${plural(tracks.length, "song")} on this device…`);
    try {
      await saveOffline(tracks);
      toast(`${label} is ready to play offline`);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <div className="actions">
      <button className="playBig" type="button" disabled={empty} aria-label={isThis && playing ? `Pause ${label}` : `Play ${label}`}
        onClick={() => (isThis ? toggle() : playTracks(tracks, 0, { label, url, shuffle: false }))}>
        <Icon name={isThis && playing ? "pause" : "play"} />
      </button>
      <button className="iconBtn round outlined" type="button" disabled={empty} aria-label={`Shuffle ${label}`}
        onClick={() => playTracks(tracks, 0, { label, url, shuffle: true })}><Icon name="shuffle" /></button>
      {offlineSupported && (
        <button className="iconBtn round outlined toggle" type="button" disabled={empty || saved === "saving"}
          aria-pressed={saved === "all"} title={saved === "all" ? "Saved on this device" : "Save for offline"}
          aria-label={saved === "all" ? `Remove ${label} from this device` : `Save ${label} for offline`} onClick={() => void offline()}>
          {saved === "saving" ? <span className="spinner" /> : <Icon name="offline" />}
        </button>
      )}
      <button className="iconBtn round outlined" type="button" disabled={empty} aria-label={`More options for ${label}`}
        onClick={async (e) => {
          const anchor = e.currentTarget;
          await ensurePlaylists();
          openMenu([
            { label: "Add to queue", icon: "queue", onSelect: () => { usePlayer.getState().addToQueue(tracks.map(fromTrack)); toast("Added to queue"); } },
            { label: "Play next", icon: "play-next", onSelect: () => { usePlayer.getState().playNext(tracks.map(fromTrack)); toast("Playing next"); } },
            { label: "Add to playlist", icon: "plus", items: playlistSubmenu(tracks.map((t) => t.id)) },
            ...extra,
          ], anchor);
        }}><Icon name="more" /></button>
      {saved === "all" && <span className="offlineTag"><Icon name="check" />On this device</span>}
      {children}
    </div>
  );
}
