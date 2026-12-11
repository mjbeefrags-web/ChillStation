import { Link } from "react-router";
import { useLiked } from "../api/hooks";
import { CollectionActions, Hero, statsFor } from "../components/collection";
import { Icon } from "../components/Icon";
import { TrackList } from "../components/tracks";
import { Empty, Loading, Notice } from "../components/ui";

export function LikedPage() {
  const { data, isLoading, error } = useLiked();
  if (isLoading) return <Loading />;
  if (error || !data) return <Notice title="Couldn't load Liked songs">{error?.message}</Notice>;
  return (
    <div className="page collection">
      <Hero art={<div className="heroArt likedArt"><Icon name="heart-fill" /></div>} title="Liked songs"
        stats={statsFor(data.tracks, data.duration)} />
      <CollectionActions tracks={data.tracks} label="Liked songs" url="/liked" />
      {data.tracks.length ? <TrackList tracks={data.tracks} label="Liked songs" url="/liked" head />
        : <Empty title="Songs you like show up here" action={<Link className="btn ghost" to="/library?view=songs">Browse your songs</Link>}>
            Tap the heart on any song, or press L while it plays.</Empty>}
    </div>
  );
}
