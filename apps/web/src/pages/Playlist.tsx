import { useNavigate, useParams } from "react-router";
import { api } from "../api/client";
import { usePlaylist, usePlaylistMutation } from "../api/hooks";
import { CollectionActions, Hero, statsFor } from "../components/collection";
import { Mosaic, TrackList } from "../components/tracks";
import { confirm, Empty, Loading, Notice, prompt, toast, type MenuItem } from "../components/ui";
import { native } from "../lib/native";
import { Link } from "react-router";

export function PlaylistPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: playlist, isLoading, error } = usePlaylist(id);
  const { invalidate } = usePlaylistMutation();
  if (isLoading) return <Loading />;
  if (error || !playlist) return <Notice title="Playlist not found">{error?.message}</Notice>;
  const url = `/playlist/${id}`;

  const edit = async () => {
    const answer = await prompt({ title: "Edit playlist", value: playlist.name, extra: playlist.description, ok: "Save" });
    if (!answer) return;
    await api.updatePlaylist(id, { name: answer.value, description: answer.extra }).catch((e) => toast(e.message, "error"));
    invalidate(id);
  };
  const remove = async () => {
    const ok = await confirm({ title: `Delete ${playlist.name}?`, body: "The playlist goes away. The songs stay in your library.", ok: "Delete playlist" });
    if (!ok) return;
    await api.deletePlaylist(id).catch((e) => toast(e.message, "error"));
    invalidate();
    toast(`Deleted ${playlist.name}`);
    navigate("/library");
  };
  const exportToFolder = async () => {
    try {
      const files = await api.playlistFiles(id);
      const result = await native!.exportPlaylist(playlist.name, files);
      if (result) toast(`Copied ${result.copied} songs to ${result.folder}`, "info", { label: "Open", run: () => native!.openPath(result.folder) });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const extra: MenuItem[] = [
    { label: "", separator: true },
    { label: "Edit name and description", icon: "edit", onSelect: () => void edit() },
    ...(native ? [{ label: "Copy to a folder or USB stick…", icon: "folder", onSelect: () => void exportToFolder() }] : []),
    { label: "Download as M3U playlist", icon: "download", onSelect: () => { location.href = `/api/v1/playlists/${id}/export.m3u8`; } },
    { label: "Delete playlist", icon: "trash", danger: true, onSelect: () => void remove() },
  ];

  return (
    <div className="page collection">
      <Hero art={<Mosaic covers={playlist.covers} className={`heroArt mosaic ${playlist.covers.length < 4 ? "single" : ""}`} />}
        title={playlist.name} by={playlist.description ? <span className="heroYear">{playlist.description}</span> : undefined}
        stats={statsFor(playlist.tracks, playlist.duration)} />
      <CollectionActions tracks={playlist.tracks} label={playlist.name} url={url} extra={extra} />
      {playlist.tracks.length ? (
        <TrackList tracks={playlist.tracks} label={playlist.name} url={url} playlistId={id} head
          onReorder={async (ids) => {
            await api.reorderPlaylist(id, ids).catch((e) => toast(e.message, "error"));
            invalidate(id);
          }} />
      ) : (
        <Empty title="This playlist is empty" action={<Link className="btn ghost" to="/search">Find songs</Link>}>
          Add songs from their ⋯ menu, or pick this playlist when you download.
        </Empty>
      )}
    </div>
  );
}
