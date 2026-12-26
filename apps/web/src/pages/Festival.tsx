/** Your library as a festival poster. Tap a name and you're in the pit for their set. */
import { useLayoutEffect, useMemo, useRef } from "react";
import { Link } from "react-router";
import type { Track } from "../api/client";
import { useLibrary } from "../api/hooks";
import { Icon } from "../components/Icon";
import { Art } from "../components/tracks";
import { Empty, Loading, Notice, toast } from "../components/ui";
import { openFestival } from "../festival/prefs";
import { albumTracks, playTracks } from "../lib/actions";
import { playAlbumShow } from "../lib/albumShow";
import { plural } from "../lib/format";
import { type Act, lineup, rows, showAlbums } from "../lib/lineup";
import { usePlayer } from "../player/store";

const ON_THE_POSTER = 60;

function walkIn(): void { openFestival(() => usePlayer.getState().setStage(true)); }

export function FestivalPage() {
  const { data, isLoading, error } = useLibrary();
  const acts = useMemo(() => lineup(data?.songs ?? []), [data]);
  const poster = useMemo(() => rows(acts.slice(0, ON_THE_POSTER)), [acts]);
  const albums = useMemo(() => showAlbums(data?.albums ?? [], data?.songs ?? []).slice(0, 12), [data]);
  const current = usePlayer((s) => s.current);

  if (isLoading) return <Loading />;
  if (error || !data) return <Notice title="Couldn't load your line-up">{error?.message}</Notice>;
  if (!acts.length) {
    return (
      <div className="page">
        <header className="pageHead"><h1 className="display">Festival</h1></header>
        <Empty title="Nobody's booked yet" action={<Link className="btn primary" to="/search">Find your first act</Link>}>
          The poster fills up with the artists in your library. Add some songs and they're on the bill.
        </Empty>
      </div>
    );
  }

  const play = (act: Act<Track>) => {
    playTracks(act.songs, 0, { label: `${act.name}'s set`, url: "/festival", shuffle: true });
    walkIn();
  };
  const everyone = () => {
    playTracks(data.songs, Math.floor(Math.random() * data.songs.length), { label: "The whole line-up", url: "/festival", shuffle: true });
    walkIn();
  };

  return (
    <div className="page festPage">
      <header className="pageHead split">
        <div>
          <h1 className="display">Your line-up</h1>
          <p className="lede">{plural(acts.length, "act")} from your library. The more songs you have, the bigger the name. Pick one to play their set.</p>
        </div>
        <div className="festActions">
          {current && <button className="btn ghost big" type="button" onClick={walkIn}><Icon name="tent" />Back to the pit</button>}
          <Link className="btn ghost big" to="/desk"><Icon name="settings" />Control desk</Link>
          <button className="btn primary big" type="button" onClick={everyone}><Icon name="play" />Open the gates</button>
        </div>
      </header>
      <ul className="poster" aria-label="Line-up">
        {poster.map((row, i) => <PosterRow key={row[0].name} row={row} tier={i} play={play} />)}
      </ul>
      {acts.length > ON_THE_POSTER && (
        <p className="posterMore">and {acts.length - ON_THE_POSTER} more, all of them in <Link to="/library?view=songs">your library</Link></p>
      )}
      {albums.length > 0 && (
        <section className="showList" aria-labelledby="shows">
          <h2 className="shelfTitle" id="shows">Full album shows</h2>
          <p className="lede">One record from its first song to its last, played as a single night. Every song has moves nobody else on the album gets.</p>
          <ul>
            {albums.map(({ album, songs }) => (
              <li key={album.id}>
                <button type="button" onClick={() => void albumTracks(album.id).then((t) => playAlbumShow(album, t)).catch((e: Error) => toast(e.message, "error"))}>
                  <Art src={album.art} name={album.title} />
                  <span><strong>{album.title}</strong><small>{album.artist}, {plural(songs, "song")}</small></span>
                  <Icon name="play" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** One line of the poster. The type stretches until the line touches both edges, the way poster lettering does. */
function PosterRow({ row, tier, play }: { row: Act<Track>[]; tier: number; play(a: Act<Track>): void }) {
  const ref = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const line = el?.firstElementChild as HTMLElement | null;
    if (!el || !line) return;
    const fit = () => {
      const width = el.clientWidth;
      if (!width) return;
      const measure = (size: number, stretch: number) => {
        line.style.fontSize = `${size}px`;
        line.style.fontStretch = `${stretch}%`;
        return line.scrollWidth;
      };
      const biggest = Math.max(17, Math.min(width / (4.4 + tier * 2.6), 168 - tier * 26));
      // stretch the letters first; only if that isn't enough change their size
      let size = biggest;
      const narrow = measure(size, 72);
      if (narrow > width) size *= width / narrow;
      let lo = 72, hi = 150;
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        if (measure(size, mid) > width) hi = mid; else lo = mid;
      }
      measure(size, lo);
    };
    fit();
    void document.fonts?.ready.then(fit);
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [row, tier]);
  return (
    <li ref={ref} className="posterRow">
      <span className="posterLine">
        {row.map((a) => (
          <button key={a.name} type="button" className="posterAct" onClick={() => play(a)}
            aria-label={`Play ${a.name}, ${plural(a.songs.length, "song")}`}>{a.name}</button>
        ))}
      </span>
    </li>
  );
}
