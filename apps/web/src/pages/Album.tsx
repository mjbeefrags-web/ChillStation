import { Link, useParams } from "react-router";
import { useAlbum } from "../api/hooks";
import { CollectionActions, Hero, statsFor } from "../components/collection";
import { AlbumCard, Art, TrackList } from "../components/tracks";
import { Loading, Notice } from "../components/ui";

export function AlbumPage() {
  const id = Number(useParams().id);
  const { data: album, isLoading, error } = useAlbum(id);
  if (isLoading) return <Loading />;
  if (error || !album) return <Notice title="Album not found">{error?.message}</Notice>;
  const url = `/album/${album.id}`;
  return (
    <div className="page collection">
      <Hero art={<div className="heroArt"><Art src={album.art} name={album.title} /></div>} title={album.title}
        by={<>{album.artist && <Link to={`/search?q=${encodeURIComponent(album.artist)}`}>{album.artist}</Link>}
          {album.year && <span className="heroYear">{album.year}</span>}</>}
        stats={statsFor(album.tracks, album.duration)} />
      <CollectionActions tracks={album.tracks} label={album.title} url={url} />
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
