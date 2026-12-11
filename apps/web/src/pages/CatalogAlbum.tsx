import { Link, useParams } from "react-router";
import { useCatalogAlbum } from "../api/hooks";
import { CatalogRows, DownloadOptions, previewOf, startDownload, useJobsByKey } from "../components/downloads";
import { Hero } from "../components/collection";
import { Icon } from "../components/Icon";
import { Art } from "../components/tracks";
import { Loading, Notice } from "../components/ui";
import { plural, runtime, sourceLabel } from "../lib/format";
import { usePlayer } from "../player/store";

export function CatalogAlbumPage() {
  const key = decodeURIComponent(useParams().key ?? "");
  const { data: album, isLoading, error } = useCatalogAlbum(key);
  const jobs = useJobsByKey();
  if (isLoading) return <Loading label="Opening album" />;
  if (error || !album) return <Notice title="Couldn't open this album">{error?.message}</Notice>;

  const missing = album.tracks.filter((t) => !t.owned && !jobs.get(t.key)?.active && jobs.get(t.key)?.status !== "done");
  const busy = album.tracks.filter((t) => jobs.get(t.key)?.active).length;
  const previews = album.tracks.filter((t) => t.preview);

  return (
    <div className="page collection">
      <Hero art={<div className="heroArt"><Art src={album.artwork} name={album.title} /></div>} title={album.title}
        by={<><Link to={`/search?q=${encodeURIComponent(album.artist)}`}>{album.artist}</Link>
          {album.year && <span className="heroYear">{album.year}</span>}</>}
        stats={`${plural(album.tracks.length, "song")}, ${runtime(album.duration)}, from ${sourceLabel(album.source)}`} />
      <div className="actions">
        <button className="btn primary big" type="button" disabled={!missing.length}
          onClick={() => void startDownload(missing, { playlistName: album.title })}>
          <Icon name={missing.length ? "download" : "check"} />
          {busy ? `Downloading ${plural(busy, "song")}` : missing.length === album.tracks.length ? "Download album"
            : missing.length ? `Download ${plural(missing.length, "missing song")}` : "In your library"}
        </button>
        {previews.length > 0 && (
          <button className="iconBtn round outlined" type="button" aria-label="Play previews"
            onClick={() => usePlayer.getState().playList(previews.map(previewOf), 0, { label: `${album.title} previews` })}>
            <Icon name="play" />
          </button>
        )}
        <DownloadOptions />
      </div>
      <CatalogRows songs={album.tracks} showAlbum={false} numbered />
      <p className="fineprint">Previews are 30-second clips from {sourceLabel(album.source)}. Downloads come from free sources such as YouTube.</p>
    </div>
  );
}
