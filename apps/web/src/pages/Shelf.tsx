import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { api, type Kind, type PopularPick } from "../api/client";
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
  const owned = new Set(data.albums.map((a) => a.title.toLowerCase()));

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

      {canDownload && (kind === "podcast" || kind === "audiobook") && <Popular kind={kind} owned={owned} />}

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

/** The most popular shows and books, added one tap at a time. */
function Popular({ kind, owned }: { kind: string; owned: Set<string> }) {
  const { data } = useQuery({ queryKey: ["popular", kind], queryFn: () => api.popular(kind), staleTime: Infinity });
  const [added, setAdded] = useState<Set<number>>(new Set());
  if (!data?.length) return null;
  async function add(p: PopularPick) {
    setAdded((s) => new Set(s).add(p.index));
    try {
      await api.addPopular(kind, p.index);
      toast(kind === "podcast" ? `Finding the latest ${p.title} episode…` : `Finding ${p.title}…`);
    } catch (e) {
      setAdded((s) => { const n = new Set(s); n.delete(p.index); return n; });
      toast(e instanceof Error ? e.message : "Couldn't add that", "error");
    }
  }
  return (
    <section className="popular">
      <h2 className="shelfSub">{kind === "podcast" ? "Popular podcasts" : "Popular classics"}</h2>
      {kind === "audiobook" && <p className="popularNote">Free public-domain readings from LibriVox volunteers.</p>}
      <div className="popularGrid">
        {data.map((p) => {
          const have = owned.has(p.title.toLowerCase()) || added.has(p.index);
          return (
            <div key={p.index} className="popularCard" style={{ ["--hue" as string]: (p.index * 47) % 360 }}>
              <span className="popularArt" aria-hidden>{initials(p.title)}</span>
              <div className="popularText">
                <strong>{p.title}</strong>
                <span>{p.by}</span>
              </div>
              <button type="button" className="btn ghost small" disabled={have} onClick={() => add(p)}
                aria-label={have ? `${p.title} added` : `Add ${p.title}`}>
                <Icon name={have ? "check" : "plus"} />{have ? "Added" : "Add"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function initials(s: string): string {
  return s.replace(/^(the|a) /i, "").split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
}

export const SHELF_KINDS: Kind[] = ["podcast", "audiobook", "esoteric"];
