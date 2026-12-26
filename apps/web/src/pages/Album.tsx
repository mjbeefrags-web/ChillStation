import { useParams } from "react-router";
import { useAlbum } from "../api/hooks";
import { CollectionActions, Hero, statsFor } from "../components/collection";
import { Icon } from "../components/Icon";
import { AlbumCard, Art, ArtistLink, TrackList } from "../components/tracks";
import { Loading, Notice } from "../components/ui";
import { warmFestival } from "../festival/prefs";
import { playAlbumShow } from "../lib/albumShow";
import { SHOW_SONGS } from "../lib/lineup";

export function AlbumPage() {
  const id = Number(useParams().id);
  const { data: album, isLoading, error } = useAlbum(id);
  if (isLoading) return <Loading />;
  if (error || !album) return <Notice title="Album not found">{error?.message}</Notice>;
  const url = `/album/${album.id}`;
  return (
    <div className="page collection">
      <Hero art={<div className="heroArt"><Art src={album.art} name={album.title} /></div>} title={album.title}
        by={<>{album.artist && <ArtistLink name={album.artist} />}
          {album.year && <span className="heroYear">{album.year}</span>}</>}
        stats={statsFor(album.tracks, album.duration)} />
      <CollectionActions tracks={album.tracks} label={album.title} url={url}>
        {album.tracks.length >= SHOW_SONGS && (
          <button className="btn ghost big" type="button" onPointerEnter={warmFestival} title="The whole album as one festival show: every song has its own moves"
            onClick={() => void playAlbumShow(album, album.tracks)}><Icon name="tent" />Play as a show</button>
        )}
      </CollectionActions>
      <TrackList tracks={album.tracks} label={album.title} url={url} showAlbum={false} showArt={false} head />
      {album.more.length > 0 && (
        <section className="shelf">
          <h2 className="shelfTitle">More by {album.artist}</h2>
          <div className="cards">{album.more.map((a) => <AlbumCard key={a.id} album={a} />)}</div>
        </section>
      )}
    </div>
  );
}
