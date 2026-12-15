import { type MouseEvent } from "react";
import { Link } from "react-router";
import { api, type Album, type Playlist } from "../api/client";
import { albumMenu, playlistMenu, playTracks } from "../lib/actions";
import { openMenu, toast } from "./ui";
import { Icon } from "./Icon";
import { Art } from "./tracks";

/**
 * Quick picks — the one-tap shortcut grid, our answer to the thing Spotify's home
 * does best, but with real album art, the lamp-amber play button and a hover tint.
 * Liked Songs first, then your most recent playlists and albums, interleaved.
 */
type Pick =
  | { key: string; kind: "liked"; title: string; url: string }
  | { key: string; kind: "album"; id: number; title: string; url: string; art?: string | null }
  | { key: string; kind: "playlist"; id: number; title: string; url: string; cover?: string };

export function QuickPicks({ data }: { data: { liked_count: number; albums: Album[]; playlists: Playlist[] } }) {
  const picks: Pick[] = [];
  if (data.liked_count > 0) picks.push({ key: "liked", kind: "liked", title: "Liked Songs", url: "/liked" });

  const albums = data.albums.slice(0, 8).map((a): Pick => ({ key: `a${a.id}`, kind: "album", id: a.id, title: a.title, url: `/album/${a.id}`, art: a.art }));
  const playlists = data.playlists.slice(0, 8).map((p): Pick => ({ key: `p${p.id}`, kind: "playlist", id: p.id, title: p.name, url: `/playlist/${p.id}`, cover: p.covers?.[0] }));
  for (let i = 0; i < Math.max(albums.length, playlists.length) && picks.length < 8; i++) {
    if (playlists[i] && picks.length < 8) picks.push(playlists[i]);
    if (albums[i] && picks.length < 8) picks.push(albums[i]);
  }
  if (picks.length < 2) return null;

  const play = async (p: Pick, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const tracks = p.kind === "album" ? (await api.album(p.id)).tracks
        : p.kind === "playlist" ? (await api.playlist(p.id)).tracks
        : (await api.liked()).tracks;
      if (!tracks.length) return toast("Nothing to play here yet");
      playTracks(tracks, 0, { label: p.title, url: p.url });
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <section className="quickPicks" aria-label="Quick picks">
      {picks.map((p) => (
        <Link key={p.key} className="quickTile" to={p.url}
          onContextMenu={(e) => {
            if (p.kind === "liked") return;
            e.preventDefault();
            if (p.kind === "album") { const a = data.albums.find((x) => x.id === p.id); if (a) openMenu(albumMenu(a), { x: e.clientX, y: e.clientY }); }
            else { const pl = data.playlists.find((x) => x.id === p.id); if (pl) openMenu(playlistMenu(pl), { x: e.clientX, y: e.clientY }); }
          }}>
          <span className={`quickArt ${p.kind === "liked" ? "likedArt" : ""} ${p.kind === "playlist" && !p.cover ? "playlistArt" : ""}`}>
            {p.kind === "liked" ? <Icon name="heart-fill" />
              : p.kind === "album" ? <Art src={p.art} name={p.title} />
              : p.cover ? <img src={p.cover} alt="" loading="lazy" />
              : <Icon name="playlist" />}
          </span>
          <span className="quickTitle">{p.title}</span>
          <button className="quickPlay" type="button" aria-label={`Play ${p.title}`} onClick={(e) => void play(p, e)}>
            <Icon name="play" />
          </button>
        </Link>
      ))}
    </section>
  );
}
