/** Play a whole album as one festival show, and walk in. The show code is only fetched when somebody asks for it. */
import type { Track } from "../api/client";
import { openFestival } from "../festival/prefs";
import { fromTrack, usePlayer } from "../player/store";

export async function playAlbumShow(album: { id: number; title: string }, tracks: Track[]): Promise<void> {
  const { startAlbumShow } = await import("../show/live");
  void startAlbumShow(album, tracks.map(fromTrack));
  openFestival(() => usePlayer.getState().setStage(true));
}
