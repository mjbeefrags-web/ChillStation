import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { CatalogSong } from "../api/client";
import { useCatalogSearch, useLibrarySearch } from "../api/hooks";
import { CatalogRows, DownloadOptions, previewOf, startDownload, useJobsByKey } from "../components/downloads";
import { Icon } from "../components/Icon";
import { AlbumCard, Art, PlaylistCard, TrackList } from "../components/tracks";
import { Empty, Loading, Notice } from "../components/ui";
import { isLink, plural, sourceLabel } from "../lib/format";
import { usePlayer } from "../player/store";

const RECENT = "chill.recent-searches";

function recentSearches(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENT) ?? "[]"); } catch { return []; }
}

export function SearchPage() {
  const [params] = useSearchParams();
  const q = (params.get("q") ?? "").trim();
  const [tab, setTab] = useState<"all" | "songs" | "albums" | "library">("all");
  useEffect(() => {
    setTab("all");
    if (q.length > 2 && !isLink(q)) {
      const next = [q, ...recentSearches().filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 8);
      localStorage.setItem(RECENT, JSON.stringify(next));
    }
  }, [q]);

  if (!q) return <SearchHome />;
  return (
    <div className="page">
      <div className="pageHead split">
        <div className="chips" role="tablist" aria-label="Show">
          {(["all", "songs", "albums", "library"] as const).map((t) => (
            <button key={t} type="button" role="tab" className="chip" aria-selected={tab === t} onClick={() => setTab(t)}>
              {{ all: "All", songs: "Songs", albums: "Albums", library: "In your library" }[t]}
            </button>
          ))}
        </div>
        <DownloadOptions />
      </div>
      {tab !== "library" && <CatalogResults q={q} tab={tab} />}
      {(tab === "all" || tab === "library") && <LibraryResults q={q} full={tab === "library"} />}
    </div>
  );
}

function SearchHome() {
  const [recent, setRecent] = useState(recentSearches);
  const ideas = ["Travis Scott", "Frank Ocean", "SZA", "Daft Punk", "Lofi hip hop", "The Weeknd", "Kendrick Lamar", "Fleetwood Mac"];
  return (
    <div className="page">
      <header className="pageHead">
        <h1 className="display">Search</h1>
        <p className="lede">Find any song on Spotify, Apple Music or Deezer. Download it and it's yours on every device, free.</p>
      </header>
      <div className="hintGrid">
        <div className="hint"><Icon name="search" /><p><strong>Search by name</strong>Songs, albums and artists from the big catalogs.</p></div>
        <div className="hint"><Icon name="link" /><p><strong>Paste a link</strong>A Spotify or Apple Music song, album or playlist, or a YouTube video.</p></div>
        <div className="hint"><Icon name="download" /><p><strong>Download</strong>ChillStation finds a free copy and files it into the album or a playlist.</p></div>
      </div>
      {recent.length > 0 && (
        <section className="shelf">
          <div className="shelfHead"><h2 className="shelfTitle">Recent searches</h2>
            <button className="shelfLink" type="button" onClick={() => { localStorage.removeItem(RECENT); setRecent([]); }}>Clear</button></div>
          <div className="chips">{recent.map((r) => <Link key={r} className="chip" to={`/search?q=${encodeURIComponent(r)}`}>{r}</Link>)}</div>
        </section>
      )}
      <section className="shelf">
        <h2 className="shelfTitle">Try</h2>
        <div className="chips">{ideas.map((r) => <Link key={r} className="chip" to={`/search?q=${encodeURIComponent(r)}`}>{r}</Link>)}</div>
      </section>
    </div>
  );
}

function CatalogResults({ q, tab }: { q: string; tab: "all" | "songs" | "albums" }) {
  const { data, isLoading, error } = useCatalogSearch(q);
  const jobs = useJobsByKey();
  if (isLoading) return <Loading label={isLink(q) ? "Reading the link" : "Searching the catalogs"} />;
  if (error) return <Notice title="Search isn't working right now">{error.message}</Notice>;
  if (!data) return null;

  const link = data.link;
  if (link) {
    const songs = data.songs;
    const missing = songs.filter((s) => !s.owned && jobs.get(s.key)?.status !== "done");
    return (
      <section className="shelf" style={{ marginTop: 0 }}>
        <div className="linkHead">
          {link.artwork ? <img src={link.artwork} alt="" /> : null}
          <div>
            <h3>{link.name || "Your link"}</h3>
            <p>{[link.artist, { youtube: "YouTube video", track: "Song", album: "Album", playlist: "Playlist" }[link.type]].filter(Boolean).join(", ")}
              {songs.length > 1 ? `, ${plural(songs.length, "song")}` : ""}</p>
            {link.type === "youtube" ? (
              <button className="btn primary" type="button" onClick={() => void startDownload([], { url: link.url })}>
                <Icon name="download" />Download from YouTube</button>
            ) : songs.length > 1 ? (
              <div className="topActions" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button className="btn primary" type="button" disabled={!missing.length}
                  onClick={() => void startDownload(missing, { playlistName: link.name })}>
                  <Icon name="download" />{missing.length ? `Download ${plural(missing.length, "song")}` : "All in your library"}</button>
                {link.album_key && <Link className="btn ghost" to={`/catalog/${encodeURIComponent(link.album_key)}`}>Open album</Link>}
              </div>
            ) : null}
          </div>
        </div>
        {songs.length > 0 && <CatalogRows songs={songs} />}
      </section>
    );
  }

  const songs = data.songs;
  const albums = data.albums;
  if (!songs.length && !albums.length) {
    return <Empty title={`Nothing found for “${q}”`}>Check the spelling, or paste a link to the song instead.</Empty>;
  }
  const top = songs[0];
  return (
    <>
      {tab === "all" && top && <TopResult song={top} />}
      {tab !== "albums" && songs.length > 0 && (
        <section className="shelf" style={{ marginTop: tab === "all" ? 28 : 0 }}>
          {tab === "all" && <h2 className="shelfTitle">Songs</h2>}
          <CatalogRows songs={tab === "all" ? songs.slice(0, 10) : songs} />
        </section>
      )}
      {tab !== "songs" && albums.length > 0 && (
        <section className="shelf" style={{ marginTop: tab === "albums" ? 0 : undefined }}>
          {tab === "all" && <h2 className="shelfTitle">Albums</h2>}
          <div className="cards">
            {(tab === "all" ? albums.slice(0, 12) : albums).map((a) => (
              <Link key={a.key} className="card" to={`/catalog/${encodeURIComponent(a.key)}`}>
                <span className="cardArt"><Art src={a.artwork} name={a.title} /></span>
                <span className="cardTitle">{a.title}</span>
                <span className="cardSub">{[a.year, a.artist].filter(Boolean).join(", ")}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function TopResult({ song }: { song: CatalogSong }) {
  const jobs = useJobsByKey();
  const job = jobs.get(song.key);
  const owned = song.owned || job?.status === "done";
  return (
    <div className="topResult">
      <Art src={song.artwork} name={song.title} />
      <div>
        <h3>{song.title}</h3>
        <p>{song.artist}, {song.album}. From {sourceLabel(song.source)}</p>
        <div className="topActions">
          <button className="btn primary" type="button" disabled={owned || job?.active}
            onClick={() => void startDownload([song])}>
            <Icon name={owned ? "check" : "download"} />{owned ? "In your library" : job?.active ? job.message || "Downloading" : "Download"}
          </button>
          {song.preview && (
            <button className="btn ghost" type="button" onClick={() => usePlayer.getState().playList([previewOf(song)], 0, { label: "Preview" })}>
              <Icon name="play" />Preview
            </button>
          )}
          {song.album_id && <Link className="btn ghost" to={`/catalog/${encodeURIComponent(song.album_id)}`}>Album</Link>}
        </div>
      </div>
    </div>
  );
}

function LibraryResults({ q, full }: { q: string; full: boolean }) {
  const { data, isLoading } = useLibrarySearch(q);
  if (isLoading) return full ? <Loading /> : null;
  const total = (data?.songs.length ?? 0) + (data?.albums.length ?? 0) + (data?.playlists.length ?? 0);
  if (!data || !total) return full ? <Empty title="Not in your library yet">Switch to All to find it and download it.</Empty> : null;
  return (
    <section className="shelf">
      <h2 className="shelfTitle">In your library</h2>
      {data.songs.length > 0 && <TrackList tracks={full ? data.songs : data.songs.slice(0, 6)} label={`Search: ${q}`} url={`/search?q=${encodeURIComponent(q)}`} />}
      {(data.albums.length > 0 || data.playlists.length > 0) && (
        <div className="cards compact">
          {data.playlists.map((p) => <PlaylistCard key={`p${p.id}`} playlist={p} />)}
          {data.albums.map((a) => <AlbumCard key={`a${a.id}`} album={a} />)}
        </div>
      )}
    </section>
  );
}
