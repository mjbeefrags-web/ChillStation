import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useLibrary } from "../api/hooks";
import { Icon } from "../components/Icon";
import { AlbumCard, LikedCard, PlaylistCard, TrackList } from "../components/tracks";
import { Empty, Loading, Notice } from "../components/ui";
import { newPlaylist } from "../lib/actions";

type View = "all" | "playlists" | "albums" | "songs";
type Sort = "recent" | "name" | "artist";

export function LibraryPage() {
  const { data, isLoading, error } = useLibrary();
  const [params, setParams] = useSearchParams();
  const view = (params.get("view") as View) || "all";
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<Sort>("recent");

  const f = filter.trim().toLowerCase();
  const match = (...fields: string[]) => !f || fields.some((x) => x.toLowerCase().includes(f));

  const albums = useMemo(() => {
    const list = (data?.albums ?? []).filter((a) => match(a.title, a.artist));
    if (sort === "name") return [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "artist") return [...list].sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, f, sort]);
  const playlists = useMemo(() => {
    const list = (data?.playlists ?? []).filter((p) => match(p.name, p.description));
    return sort === "name" ? [...list].sort((a, b) => a.name.localeCompare(b.name)) : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, f, sort]);
  const songs = useMemo(() => {
    const list = (data?.songs ?? []).filter((s) => match(s.title, s.artist, s.album));
    if (sort === "name") return [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === "artist") return [...list].sort((a, b) => a.artist.localeCompare(b.artist));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, f, sort]);

  if (isLoading) return <Loading />;
  if (error || !data) return <Notice title="Couldn't load your library">{error?.message}</Notice>;

  const setView = (v: View) => setParams(v === "all" ? {} : { view: v }, { replace: true });

  return (
    <div className="page">
      <header className="pageHead split">
        <h1 className="display">Your library</h1>
        <button className="btn ghost" type="button" onClick={() => void newPlaylist()}><Icon name="plus" />New playlist</button>
      </header>
      <div className="libraryBar">
        <div className="chips" role="tablist" aria-label="Show">
          {(["all", "playlists", "albums", "songs"] as View[]).map((v) => (
            <button key={v} type="button" role="tab" className="chip" aria-selected={view === v} onClick={() => setView(v)}>
              {{ all: "All", playlists: "Playlists", albums: "Albums", songs: "Songs" }[v]}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <label className="filter">
            <Icon name="search" />
            <span className="visuallyHidden">Filter your library</span>
            <input type="search" value={filter} placeholder="Filter" onChange={(e) => setFilter(e.target.value)} />
          </label>
          <label className="select">
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
              <option value="recent">Recently added</option>
              <option value="name">Name</option>
              <option value="artist">Artist</option>
            </select>
            <Icon name="chev-down" />
          </label>
        </div>
      </div>

      {view === "songs" ? (
        songs.length ? <TrackList tracks={songs} label="Your library" url="/library?view=songs" head />
          : <Empty title={f ? "No songs match" : "No songs yet"}>Search for something and download it.</Empty>
      ) : (
        <div className="cards">
          {view !== "albums" && !f && <LikedCard count={data.liked_count} />}
          {view !== "albums" && playlists.map((p) => <PlaylistCard key={`p${p.id}`} playlist={p} />)}
          {view !== "playlists" && albums.map((a) => <AlbumCard key={`a${a.id}`} album={a} />)}
          {view === "playlists" && !playlists.length && (
            <button className="card newCard" type="button" onClick={() => void newPlaylist()}>
              <span className="cardArt"><Icon name="plus" /></span><span className="cardTitle">New playlist</span>
            </button>
          )}
          {view === "albums" && !albums.length && <Empty title={f ? "No albums match" : "No albums yet"} />}
        </div>
      )}
    </div>
  );
}
