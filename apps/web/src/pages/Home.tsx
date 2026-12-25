import { Link } from "react-router";
import { useHome } from "../api/hooks";
import { Icon } from "../components/Icon";
import { AlbumCard, LikedCard, PlaylistCard, Tiles, TrackList } from "../components/tracks";
import { Carousel } from "../components/Carousel";
import { LineupBand } from "../components/LineupBand";
import { QuickPicks } from "../components/QuickPicks";
import { Empty, Loading, Notice } from "../components/ui";
import { playTracks } from "../lib/actions";
import { greeting, plural } from "../lib/format";
import { api } from "../api/client";

export function HomePage() {
  const { data, isLoading, error } = useHome();
  if (isLoading) return <Loading />;
  if (error || !data) return <Notice title="Couldn't load your music">{error?.message}</Notice>;

  const starter = data.starter;
  const nothing = data.track_count === 0;

  return (
    <div className="page">
      <header className="homeHead">
        <h1 className="display">{greeting()}</h1>
        <p className="lede">
          {nothing ? "Your station is empty. Search any song on Spotify or Apple Music and download it for free."
            : `${plural(data.track_count, "song")} on your station, ready on every device you own.`}
        </p>
        {nothing && <Link className="btn primary big" to="/search"><Icon name="search" />Find something to play</Link>}
      </header>

      {starter && starter.total > 0 && starter.done + starter.failed < starter.total && (
        <section className="starter" aria-live="polite">
          <span className="starterIcon"><span className="spinner" /></span>
          <div className="starterText">
            <h2>Setting up your first albums</h2>
            <p>{starter.albums.join(", ")} are downloading so there's something to play straight away. You can listen while it works.</p>
            <div className="jobBar"><span style={{ ["--p" as string]: (starter.done + starter.failed) / starter.total }} /></div>
            <p className="starterCount">{starter.done} of {starter.total} songs ready{starter.failed ? `, ${starter.failed} couldn't be found` : ""}</p>
          </div>
        </section>
      )}

      {!nothing && <QuickPicks data={data} />}
      {!nothing && <LineupBand />}

      {data.recent.length > 0 && (
        <section className="shelf">
          <h2 className="shelfTitle">Jump back in</h2>
          <Tiles tracks={data.recent.slice(0, 8)} />
        </section>
      )}

      {(data.playlists.length > 0 || data.liked_count > 0) && (
        <section className="shelf">
          <div className="shelfHead"><h2 className="shelfTitle">Your playlists</h2>
            <Link className="shelfLink" to="/library">Show all</Link></div>
          <Carousel className="cards" label="Your playlists">
            {data.liked_count > 0 && <LikedCard count={data.liked_count} />}
            {data.playlists.slice(0, 14).map((p) => <PlaylistCard key={p.id} playlist={p} />)}
          </Carousel>
        </section>
      )}

      {data.albums.length > 0 && (
        <section className="shelf">
          <div className="shelfHead"><h2 className="shelfTitle">Albums</h2>
            <Link className="shelfLink" to="/library?view=albums">Show all</Link></div>
          <Carousel className="cards" label="Albums">
            {data.albums.slice(0, 20).map((a) => (
              <AlbumCard key={a.id} album={a} onPlay={async () => {
                const album = await api.album(a.id);
                playTracks(album.tracks, 0, { label: album.title, url: `/album/${album.id}`, shuffle: false });
              }} />
            ))}
          </Carousel>
        </section>
      )}

      {data.on_repeat.length > 0 && (
        <section className="shelf">
          <h2 className="shelfTitle">On repeat</h2>
          <TrackList tracks={data.on_repeat} label="On repeat" url="/" />
        </section>
      )}

      {data.fresh.length > 0 && (
        <section className="shelf">
          <h2 className="shelfTitle">Freshly added</h2>
          <TrackList tracks={data.fresh} label="Freshly added" url="/" />
        </section>
      )}

      {nothing && !starter && (
        <section className="shelf">
          <Empty title="Nothing here yet" action={<Link className="btn ghost" to="/settings">Add a music folder</Link>}>
            Already have music files? Drop them anywhere on this page, or point Festi at a folder.
          </Empty>
        </section>
      )}
    </div>
  );
}
