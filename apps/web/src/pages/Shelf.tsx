import { useState } from "react";
import { useParams } from "react-router";
import { api, type Kind } from "../api/client";
import { keys, useShelf, useSystem } from "../api/hooks";
import { queryClient } from "../api/hooks";
import { AlbumCard, TrackList } from "../components/tracks";
import { Icon } from "../components/Icon";
import { Loading, Notice, toast } from "../components/ui";

const SHELVES: Record<string, { title: string; blurb: string; icon: string }> = {
  podcast: {
    title: "Podcasts",
    blurb: "Long conversations, filed like albums. Paste a YouTube link from Search, or start with a few favourites.",
    icon: "mic",
  },
  audiobook: {
    title: "Audiobooks",
    blurb: "Whole books, read aloud — filed as records so each one keeps its chapters together.",
    icon: "book",
  },
  esoteric: {
    title: "Esoteric",
    blurb: "Lectures, hermetic texts and the stranger corners of the shelf — for the late, searching hours.",
    icon: "moon",
  },
};

export function ShelfPage() {
  const { kind = "podcast" } = useParams();
  const meta = SHELVES[kind];
  const { data, isLoading, error } = useShelf(kind);
  const system = useSystem();
  const [seeding, setSeeding] = useState(false);

  if (!meta) return <Notice title="No such shelf" />;
  if (isLoading) return <Loading />;
  if (error || !data) return <Notice title={`Couldn't load ${meta.title}`}>{error?.message}</Notice>;

  const canDownload = system.data?.downloads !== false;

  async function seed() {
    setSeeding(true);
    try {
      const r = await api.seedShelf(kind);
      toast(`Finding ${r.queued} starter picks on YouTube…`);
      void queryClient.invalidateQueries({ queryKey: keys.shelf(kind) });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't add starters", "error");
    } finally {
      setSeeding(false);
    }
  }

  const empty = !data.albums.length && !data.recent.length;

  return (
    <div className={`page shelf shelf-${kind}`}>
      <header className="shelfHero">
        <span className="shelfIcon"><Icon name={meta.icon} /></span>
        <div>
          <h1>{meta.title}</h1>
          <p>{meta.blurb}</p>
        </div>
        {canDownload && (
          <button type="button" className="btn ghost" disabled={seeding} onClick={seed}>
            <Icon name="plus" />{seeding ? "Adding…" : empty ? "Add starter picks" : "More starters"}
          </button>
        )}
      </header>

      {empty ? (
        <div className="shelfEmpty">
          <p>Nothing on this shelf yet.</p>
          {canDownload
            ? <p>Tap <strong>Add starter picks</strong> above, or paste a YouTube link from Search and choose “{meta.title.replace(/s$/, "")}”.</p>
            : <p>Downloading is turned off on this station.</p>}
        </div>
      ) : (
        <>
          {data.albums.length > 0 && (
            <section>
              <h2 className="shelfSub">{kind === "audiobook" ? "Books" : kind === "podcast" ? "Shows" : "Collections"}</h2>
              <div className="cards">
                {data.albums.map((a) => <AlbumCard key={a.id} album={a} />)}
              </div>
            </section>
          )}
          {data.recent.length > 0 && (
            <section>
              <h2 className="shelfSub">Recently added</h2>
              <TrackList tracks={data.recent} label={meta.title} url={`/shelf/${kind}`} showAlbum />
            </section>
          )}
        </>
      )}
    </div>
  );
}

export const SHELF_KINDS: Kind[] = ["podcast", "audiobook", "esoteric"];
