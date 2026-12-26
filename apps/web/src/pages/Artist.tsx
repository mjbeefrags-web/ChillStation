import { Link, useParams } from "react-router";
import type { ArtistSong } from "../api/client";
import { useArtist } from "../api/hooks";
import { Hero } from "../components/collection";
import { DownloadButton, DownloadOptions, previewOf, startDownload, useJobsByKey } from "../components/downloads";
import { Icon } from "../components/Icon";
import { Art, Eq, LikeButton, TrackList } from "../components/tracks";
import { Loading, Notice } from "../components/ui";
import { playTracks } from "../lib/actions";
import { mmss, plural, sourceLabel } from "../lib/format";
import { toggle } from "../player/engine";
import { fromTrack, usePlayer, type Playable } from "../player/store";

/** Your own copy when you have the song, otherwise the service's 30 seconds. */
const playableOf = (song: ArtistSong): Playable | null =>
  song.track ? fromTrack(song.track) : song.preview ? previewOf(song) : null;

const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export function ArtistPage() {
  const { name = "" } = useParams();
  const { data: artist, isLoading, error } = useArtist(name);
  const jobs = useJobsByKey();
  if (isLoading) return <Loading label={`Looking up ${name}`} />;
  if (error || !artist) return <Notice title={`Couldn't open ${name}`}>{error?.message}</Notice>;

  const url = `/artist/${name}`;
  const { songs, library, albums, sources } = artist;
  const missing = songs.filter((s) => !s.owned && !jobs.get(s.key)?.active && jobs.get(s.key)?.status !== "done");
  const top = songs.map(playableOf).filter((p) => p !== null);
  const playTop = (song: ArtistSong) => {
    const wanted = playableOf(song);
    if (wanted) usePlayer.getState().playList(top, top.findIndex((p) => p.key === wanted.key), { label: `${artist.name}, top songs`, url });
  };

  return (
    <div className="page collection artistPage">
      <Hero title={artist.name}
        art={<div className="heroArt artistFace"><Art src={artist.picture} name={artist.name} /></div>}
        stats={[artist.fans ? `${artist.fans.toLocaleString()} fans on Deezer` : "",
          `${plural(library.length, "song")} in your library`].filter(Boolean).join(", ")} />
      <div className="actions">
        {library.length > 0 && (
          <button className="btn primary big" type="button" onClick={() => playTracks(library, 0, { label: artist.name, url, shuffle: true })}>
            <Icon name="shuffle" />Shuffle your songs
          </button>
        )}
        {missing.length > 0 && (
          <button className={`btn big ${library.length ? "ghost" : "primary"}`} type="button" onClick={() => void startDownload(missing)}>
            <Icon name="download" />{missing.length === songs.length ? `Download the top ${songs.length}` : `Download ${plural(missing.length, "missing song")}`}
          </button>
        )}
        {missing.length > 0 && <DownloadOptions />}
      </div>

      <section className="shelf">
        <div className="shelfHead">
          <h2 className="shelfTitle">Top songs</h2>
          {sources.length > 0 && <span className="queueNote">Ranked from {listed(sources.map(sourceLabel))}</span>}
        </div>
        {songs.length === 0 ? (
          <Notice title="The charts didn't answer">Your own songs are below. Check your connection, then open this page again.</Notice>
        ) : (
          <ol className="rows topSongs">
            {songs.map((song, i) => <TopSong key={song.key} song={song} place={i + 1} sources={sources}
              job={jobs.get(song.key)} onPlay={() => playTop(song)} />)}
          </ol>
        )}
      </section>

      {library.length > 0 && (
        <section className="shelf">
          <h2 className="shelfTitle">In your library</h2>
          <TrackList tracks={library} label={artist.name} url={url} showAlbum />
        </section>
      )}

      {albums.length > 0 && (
        <section className="shelf">
          <h2 className="shelfTitle">Albums</h2>
          <div className="cards">
            {albums.map((a) => (
              <Link key={a.key} className="card" to={`/catalog/${encodeURIComponent(a.key)}`}>
                <span className="cardArt"><Art src={a.artwork_small || a.artwork} name={a.title} /></span>
                <span className="cardTitle">{a.title}</span>
                {a.year && <span className="cardSub">{a.year}</span>}
              </Link>
            ))}
          </div>
        </section>
      )}
      <p className="fineprint">Songs you don't have play as 30-second previews. Each service only publishes its own order, so a song missing from one simply isn't near the top there.</p>
    </div>
  );
}

function TopSong({ song, place, sources, job, onPlay }:
  { song: ArtistSong; place: number; sources: string[]; job?: Parameters<typeof DownloadButton>[0]["job"]; onPlay: () => void }) {
  const mine = playableOf(song);
  const isCurrent = usePlayer((s) => Boolean(mine) && s.current?.key === mine?.key);
  const playing = usePlayer((s) => s.playing);
  return (
    <li className={`row ${isCurrent ? "isCurrent" : ""} ${isCurrent && playing ? "isPlaying" : ""}`} onDoubleClick={onPlay}>
      <button className="rowIndex" type="button" disabled={!mine} onClick={() => (isCurrent ? toggle() : onPlay())}
        aria-label={!mine ? `No preview for ${song.title}` : isCurrent && playing ? `Pause ${song.title}` : `${song.track ? "Play" : "Preview"} ${song.title}`}>
        <span className="rowNum">{place}</span>
        <Icon name={isCurrent && playing ? "pause" : "play"} className="icon rowPlay" />
        <Eq />
      </button>
      <div className="rowMain">
        <span className="rowArt"><Art src={song.track?.art || song.artwork_small || song.artwork} name={song.title} /></span>
        <span className="rowText">
          <span className="rowTitle">{song.title}{song.explicit && <span className="tag muted">E</span>}
            {song.owned && <span className="tag ok">In library</span>}</span>
          <span className="rowArtist">{song.album || song.artist}</span>
        </span>
      </div>
      <dl className="chartRanks">
        {sources.map((s) => (
          <div key={s} data-first={song.ranks[s] === 1 || undefined}>
            <dt>{sourceLabel(s)}</dt><dd>{song.ranks[s] ?? <span aria-label="not listed">–</span>}</dd>
          </div>
        ))}
      </dl>
      <div className="rowEnd">
        <span className="rowTime">{mmss(song.duration)}</span>
        {song.track ? <LikeButton track={song.track} /> : <DownloadButton song={song} job={job} />}
      </div>
    </li>
  );
}
