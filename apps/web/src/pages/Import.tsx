import { useState } from "react";
import { useNavigate } from "react-router";
import { api, type ImportPreview } from "../api/client";
import { invalidateLibrary } from "../api/hooks";
import { Art } from "../components/tracks";
import { Icon } from "../components/Icon";
import { toast } from "../components/ui";

export function ImportPage() {
  const [link, setLink] = useState("");
  const [list, setList] = useState("");
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "import" | null>(null);
  const navigate = useNavigate();

  const body = () => (link.trim() ? { url: link.trim(), name: name.trim() || undefined }
    : { text: list, name: name.trim() || undefined });
  const ready = link.trim().length > 4 || list.trim().length > 2;

  async function onPreview() {
    setBusy("preview");
    try {
      setPreview(await api.importPreview(body()));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't read that", "error");
      setPreview(null);
    } finally {
      setBusy(null);
    }
  }

  async function onImport() {
    setBusy("import");
    try {
      const result = await api.importRun(body());
      invalidateLibrary();
      toast(`Importing ${result.queued} songs into ${result.name}`);
      navigate(`/playlist/${result.playlist_id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Import failed", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page importPage">
      <header className="importHead">
        <h1>Bring your music with you</h1>
        <p>Paste a playlist or album link from Spotify, Apple Music, Deezer or Anghami — or a list of songs
          from anywhere. ChillStation finds each one and downloads it into a new playlist. No passwords, no
          account linking.</p>
      </header>

      <div className="importForm">
        <label className="importField">
          <span>Playlist or album link</span>
          <input type="url" inputMode="url" placeholder="https://open.spotify.com/playlist/…"
            value={link} onChange={(e) => { setLink(e.target.value); setPreview(null); }} />
        </label>

        <div className="importOr"><span>or paste a list</span></div>

        <label className="importField">
          <span>One song per line — “Artist – Title”</span>
          <textarea rows={5} placeholder={"Fleetwood Mac - Dreams\nKendrick Lamar - Money Trees\n…"}
            value={list} onChange={(e) => { setList(e.target.value); setPreview(null); }} />
        </label>

        <label className="importField">
          <span>Name this playlist (optional)</span>
          <input type="text" placeholder={preview?.name || "Imported playlist"} value={name}
            maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>

        <div className="importActions">
          <button type="button" className="btn ghost" disabled={!ready || busy !== null} onClick={onPreview}>
            {busy === "preview" ? "Reading…" : "Preview"}
          </button>
          <button type="button" className="btn primary" disabled={!ready || busy !== null} onClick={onImport}>
            <Icon name="download" />{busy === "import" ? "Starting…" : "Import & download"}
          </button>
        </div>
      </div>

      {preview && (
        <section className="importPreview">
          <h2>{preview.name} <small>{preview.tracks.length} songs</small></h2>
          <ol className="importList">
            {preview.tracks.map((t, i) => (
              <li key={i}>
                <Art src={t.artwork} name={t.title} className="importArt" />
                <span className="importTitle">{t.title}</span>
                <span className="importArtist">{t.artist}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
