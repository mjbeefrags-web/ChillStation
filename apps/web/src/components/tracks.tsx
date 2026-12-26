import { useState, type DragEvent, type MouseEvent } from "react";
import { Link } from "react-router";
import type { Album, Playlist, Track } from "../api/client";
import { albumMenu, ensurePlaylists, playTracks, setLiked, trackMenu } from "../lib/actions";
import { artistUrl, mmss, plural } from "../lib/format";
import { toggle } from "../player/engine";
import { usePlayer } from "../player/store";
import { Icon } from "./Icon";
import { openMenu } from "./ui";

export function Art({ src, name, className }: { src?: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    <img className={className} src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
  ) : (
    <span className="artFallback" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || "♪"}</span>
  );
}

export function LikeButton({ track, small = true }: { track: { id: number; title: string; liked: boolean }; small?: boolean }) {
  return (
    <button type="button" className={`iconBtn likeBtn ${small ? "small" : ""}`} aria-pressed={track.liked}
      aria-label={`${track.liked ? "Unlike" : "Like"} ${track.title}`}
      onClick={(e) => { e.stopPropagation(); void setLiked(track, !track.liked); }}>
      <Icon name="heart" className="icon off" />
      <Icon name="heart-fill" className="icon on" />
    </button>
  );
}

export function Eq() {
  return <span className="eq" aria-hidden="true"><i /><i /><i /></span>;
}

interface ListProps {
  tracks: Track[];
  label?: string;
  url?: string;
  showAlbum?: boolean;
  showArt?: boolean;
  head?: boolean;
  playlistId?: number;
  onReorder?: (ids: number[]) => void;
}

/** A list of library songs: play on click, right-click menu, optional drag to reorder. */
export function TrackList({ tracks, label, url, showAlbum = true, showArt = true, head = false, playlistId, onReorder }: ListProps) {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const [dragging, setDragging] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ index: number; after: boolean } | null>(null);

  const play = (index: number) => {
    const track = tracks[index];
    if (current?.id === track.id) return toggle();
    playTracks(tracks, index, { label, url, shuffle: false });
  };

  const menu = async (e: MouseEvent, track: Track, anchor?: HTMLElement) => {
    e.preventDefault();
    await ensurePlaylists();
    openMenu(trackMenu(track, { playlistId }), anchor ?? { x: e.clientX, y: e.clientY });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (dragging === null || !drop || !onReorder) return;
    const ids = tracks.map((t) => t.id);
    const [moved] = ids.splice(dragging, 1);
    let to = drop.index + (drop.after ? 1 : 0);
    if (dragging < to) to -= 1;
    ids.splice(to, 0, moved);
    onReorder(ids);
    setDragging(null);
    setDrop(null);
  };

  return (
    <div className="rows" role="list">
      {head && (
        <div className="rowsHead" aria-hidden="true">
          <span>#</span><span>Title</span>{showAlbum && <span>Album</span>}
          <span className="rowsHeadEnd"><Icon name="clock" /></span>
        </div>
      )}
      {tracks.map((t, i) => {
        const isCurrent = current?.id === t.id;
        const cls = ["row", isCurrent && "isCurrent", isCurrent && playing && "isPlaying", dragging === i && "isDragging",
          drop?.index === i && (drop.after ? "dropAfter" : "dropBefore")].filter(Boolean).join(" ");
        return (
          <div key={`${t.id}-${i}`} role="listitem" className={cls} onDoubleClick={() => play(i)}
            onContextMenu={(e) => void menu(e, t)}
            draggable={Boolean(onReorder)}
            onDragStart={(e) => { setDragging(i); e.dataTransfer.effectAllowed = "move"; }}
            onDragEnd={() => { setDragging(null); setDrop(null); }}
            onDragOver={(e) => {
              if (dragging === null) return;
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              setDrop({ index: i, after: e.clientY > r.top + r.height / 2 });
            }}
            onDrop={onDrop}>
            <button className="rowIndex" type="button" onClick={() => play(i)}
              aria-label={isCurrent && playing ? `Pause ${t.title}` : `Play ${t.title}`}>
              <span className="rowNum">{showArt ? i + 1 : t.track_number || i + 1}</span>
              <Icon name={isCurrent && playing ? "pause" : "play"} className="icon rowPlay" />
              <Eq />
            </button>
            <div className="rowMain">
              {showArt && <span className="rowArt"><Art src={t.art} name={t.title} /></span>}
              <span className="rowText">
                <span className="rowTitle">{t.title}{t.is_8d && <span className="tag">8D</span>}</span>
                <ArtistLink className="rowArtist" name={t.artist} />
              </span>
            </div>
            {showAlbum && <Link className="rowAlbum" to={`/album/${t.album_id}`}>{t.album}</Link>}
            <div className="rowEnd">
              <LikeButton track={t} />
              <span className="rowTime">{mmss(t.duration)}</span>
              <button className="iconBtn small" type="button" aria-label={`More options for ${t.title}`}
                onClick={(e) => void menu(e, t, e.currentTarget)}>
                <Icon name="more" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** An artist's name, and the way to their page. */
export function ArtistLink({ name, className }: { name: string; className?: string }) {
  if (!name) return <span className={className}>Unknown artist</span>;
  return <Link className={`${className ?? ""} artistLink`} to={artistUrl(name)}>{name}</Link>;
}

export function Tiles({ tracks, label = "Jump back in" }: { tracks: Track[]; label?: string }) {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  return (
    <div className="tiles">
      {tracks.map((t, i) => {
        const isCurrent = current?.id === t.id;
        return (
          <div key={t.id} className={`tile ${isCurrent ? "isCurrent" : ""} ${isCurrent && playing ? "isPlaying" : ""}`}
            onContextMenu={async (e) => { e.preventDefault(); await ensurePlaylists(); openMenu(trackMenu(t), { x: e.clientX, y: e.clientY }); }}>
            <span className="tileArt"><Art src={t.art} name={t.title} /></span>
            <span className="tileText"><span className="tileTitle">{t.title}</span><span className="tileSub">{t.artist}</span></span>
            <button className="tilePlay" type="button" aria-label={`Play ${t.title}`}
              onClick={() => (isCurrent ? toggle() : playTracks(tracks, i, { label }))}>
              {isCurrent && playing ? <Eq /> : <Icon name="play" className="icon play" />}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function AlbumCard({ album, onPlay }: { album: Album; onPlay?: () => void }) {
  const openAt = (at: { x: number; y: number } | HTMLElement) => openMenu(albumMenu(album), at);
  return (
    <Link className="card" to={`/album/${album.id}`}
      onContextMenu={(e) => { e.preventDefault(); openAt({ x: e.clientX, y: e.clientY }); }}>
      <span className="cardArt">
        <Art src={album.art} name={album.title} />
        {onPlay && (
          <button className="cardPlay" type="button" aria-label={`Play ${album.title}`}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onPlay(); }}>
            <Icon name="play" />
          </button>
        )}
        <button className="cardMore" type="button" aria-label={`More options for ${album.title}`}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); openAt(e.currentTarget); }}>
          <Icon name="more" />
        </button>
      </span>
      <span className="cardTitle">{album.title}</span>
      <span className="cardSub">{album.artist || plural(album.track_count, "song")}</span>
    </Link>
  );
}

export function Mosaic({ covers, className = "cardArt mosaic" }: { covers: string[]; className?: string }) {
  return (
    <span className={className}>
      {covers.length ? covers.map((c) => <img key={c} src={c} alt="" loading="lazy" />) : <Icon name="playlist" />}
    </span>
  );
}

export function PlaylistCard({ playlist }: { playlist: Playlist }) {
  return (
    <Link className="card" to={`/playlist/${playlist.id}`}>
      <Mosaic covers={playlist.covers} />
      <span className="cardTitle">{playlist.name}</span>
      <span className="cardSub">{plural(playlist.track_count, "song")}</span>
    </Link>
  );
}

export function LikedCard({ count }: { count: number }) {
  return (
    <Link className="card" to="/liked">
      <span className="cardArt likedArt"><Icon name="heart-fill" /></span>
      <span className="cardTitle">Liked songs</span>
      <span className="cardSub">{plural(count, "song")}</span>
    </Link>
  );
}
