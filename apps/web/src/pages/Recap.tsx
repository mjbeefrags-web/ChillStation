import { useState } from "react";
import { fromTrack, usePlayer } from "../player/store";
import { useRecap } from "../api/hooks";
import { Art, TrackList } from "../components/tracks";
import { Icon } from "../components/Icon";
import { Empty, Loading, Notice } from "../components/ui";

export function RecapPage() {
  const [year, setYear] = useState<number | undefined>(undefined);
  const { data, isLoading, error } = useRecap(year);
  const play = usePlayer((s) => s.playList);

  if (isLoading) return <Loading />;
  if (error || !data) return <Notice title="Couldn't load your recap">{error?.message}</Notice>;

  const years = data.available_years.length ? data.available_years : [data.year];
  const songs = data.top_tracks.map((t) => t.track);

  return (
    <div className="page recap">
      <header className="recapHero" style={{ ["--recap-accent" as string]: "var(--tint, #7a64d8)" }}>
        <p className="recapKicker">This is what you listened to</p>
        <h1 className="recapYear">{data.year}</h1>
        <p className="recapHeadline">{data.headline}</p>
        {years.length > 1 && (
          <div className="recapYears" role="group" aria-label="Choose a year">
            {years.map((y) => (
              <button key={y} type="button" className={`recapYearChip ${y === data.year ? "on" : ""}`}
                onClick={() => setYear(y)}>{y}</button>
            ))}
          </div>
        )}
      </header>

      {!data.total_plays ? (
        <Empty title="Nothing recorded yet">Play some music and your {data.year} recap fills in as you go.</Empty>
      ) : (
        <>
          <div className="recapStats">
            <Stat value={data.total_minutes.toLocaleString()} label="minutes played" />
            <Stat value={data.total_plays.toLocaleString()} label="songs played" />
            <Stat value={data.unique_songs.toLocaleString()} label="different songs" />
            <Stat value={data.unique_artists.toLocaleString()} label="artists" />
          </div>

          {data.most_replayed && (
            <section className="recapFeature">
              <Art src={data.most_replayed.track.art} name={data.most_replayed.track.title} className="recapFeatureArt" />
              <div>
                <p className="recapLabel">The song you couldn't stop playing</p>
                <h2>{data.most_replayed.track.title}</h2>
                <p className="recapSub">{data.most_replayed.track.artist} · played {data.most_replayed.plays} times</p>
                <button type="button" className="btn primary" onClick={() => play(songs.map(fromTrack), Math.max(0, songs.findIndex((s) => s.id === data.most_replayed!.track.id)), { label: `${data.year} recap`, url: "/recap" })}>
                  <Icon name="play" />Play it again
                </button>
              </div>
            </section>
          )}

          {data.top_artists.length > 0 && (
            <section className="recapSection">
              <h2>Your top artists</h2>
              <ol className="recapArtists">
                {data.top_artists.slice(0, 8).map((a, i) => (
                  <li key={a.name}><span className="recapRank">{i + 1}</span>
                    <Art src={a.art} name={a.name} className="recapArtistArt" />
                    <span className="recapArtistName">{a.name}</span>
                    <span className="recapArtistPlays">{a.plays}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="recapSection">
            <h2>Your top songs</h2>
            <TrackList tracks={songs} label={`${data.year} recap`} url="/recap" />
          </section>

          <footer className="recapFooter">
            <div><span className="recapLabel">Busiest day</span><strong>{data.busiest_day || "—"}</strong>
              {data.busiest_day_plays ? <small>{data.busiest_day_plays} songs</small> : null}</div>
            <div><span className="recapLabel">Your {data.year} was</span><strong>{data.vibe}</strong></div>
          </footer>
        </>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return <div className="recapStat"><strong>{value}</strong><span>{label}</span></div>;
}
