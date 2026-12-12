import type { Mix } from "../api/client";
import { useDiscover, useRecommend } from "../api/hooks";
import { CatalogRows } from "../components/downloads";
import { Icon } from "../components/Icon";
import { TrackList } from "../components/tracks";
import { Empty, Loading, Notice } from "../components/ui";
import { plural } from "../lib/format";
import { fromTrack, usePlayer } from "../player/store";

function MixCard({ mix }: { mix: Mix }) {
  const play = () =>
    usePlayer.getState().playList(mix.tracks.map(fromTrack), 0, { label: mix.subtitle, shuffle: true });
  return (
    <div className="card">
      <button className="cardArt mosaic mixArt" type="button" onClick={play} aria-label={`Play ${mix.subtitle}`}>
        {mix.art.length ? mix.art.slice(0, 4).map((c) => <img key={c} src={c} alt="" loading="lazy" />)
          : <Icon name="sparkles" />}
        <span className="cardPlay"><Icon name="play" /></span>
      </button>
      <span className="cardTitle">{mix.title}</span>
      <span className="cardSub">Because you listened</span>
    </div>
  );
}

export function DiscoverPage() {
  const { data: rec, isLoading } = useRecommend();
  const discover = useDiscover();

  if (isLoading) return <div className="page"><Loading label="Reading your taste" /></div>;

  const hasLibrary = Boolean(rec && (rec.songs.length || rec.mixes.length));
  if (rec && !hasLibrary) {
    return (
      <div className="page">
        <Empty title="Discover grows with you">
          Play and download a few songs, and ChillStation starts building mixes and finding new music made for you.
        </Empty>
      </div>
    );
  }

  const recommended = rec?.songs ?? [];
  return (
    <div className="page">
      <header className="pageHead">
        <h1 className="display">Made for you</h1>
        <p className="lede">
          {rec?.has_taste
            ? "Mixes and songs picked from everything you play — all worked out on your own machine, no account, no tracking."
            : "A head start while ChillStation learns what you love. The more you play, the sharper this gets."}
        </p>
      </header>

      {rec && rec.mixes.length > 0 && (
        <section className="shelf">
          <div className="shelfHead"><h2 className="shelfTitle">Because you listened</h2></div>
          <div className="cards">{rec.mixes.map((m) => <MixCard key={m.id} mix={m} />)}</div>
        </section>
      )}

      {recommended.length > 0 && (
        <section className="shelf">
          <div className="shelfHead">
            <h2 className="shelfTitle">On your radar</h2>
            <button className="shelfLink" type="button"
              onClick={() => usePlayer.getState().playList(recommended.map(fromTrack), 0, { label: "On your radar" })}>
              <Icon name="play" />Play all
            </button>
          </div>
          <TrackList tracks={recommended} label="On your radar" url="/discover" showAlbum />
        </section>
      )}

      <section className="shelf">
        <div className="shelfHead">
          <h2 className="shelfTitle">New for you</h2>
          <span className="queueNote">fresh from artists you love</span>
        </div>
        {discover.isLoading ? <Loading label="Finding new music" />
          : discover.error ? <Notice title="Couldn't reach the catalogs">{discover.error.message}</Notice>
          : !discover.data?.songs.length ? (
            <Empty title="Nothing new to show yet">
              Once you have a few favourite artists, new songs you don't own turn up here to download.
            </Empty>
          ) : (
            <>
              <p className="lede" style={{ marginTop: 0 }}>{plural(discover.data.songs.length, "song")} you don't own yet.</p>
              <CatalogRows songs={discover.data.songs} />
            </>
          )}
      </section>
    </div>
  );
}
