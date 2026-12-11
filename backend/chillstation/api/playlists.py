from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from .. import present
from ..context import Context
from ..db import utcnow
from ..models import Playlist, PlaylistItem, Track
from ..schemas import ExportEntry, PlaylistCreate, PlaylistDetail, PlaylistOut, PlaylistUpdate, TrackIds
from ..services.library_ops import add_to_playlist, resolve
from .deps import access, get_ctx, get_db, get_or_404, local_only

router = APIRouter(prefix="/playlists", dependencies=[Depends(access)], tags=["playlists"])


def _tracks(session: Session, playlist: Playlist) -> list[Track]:
    return list(session.scalars(
        select(Track).join(PlaylistItem, PlaylistItem.track_id == Track.id)
        .where(PlaylistItem.playlist_id == playlist.id, Track.file_path != "")
        .order_by(PlaylistItem.position, PlaylistItem.id).options(selectinload(Track.album))))


def _detail(session: Session, playlist: Playlist) -> PlaylistDetail:
    summary = present.playlists_out(session, [playlist])[0]
    return PlaylistDetail(**summary.model_dump(), tracks=present.tracks_out(_tracks(session, playlist)))


def _changed(ctx: Context, playlist_id: int) -> None:
    ctx.events.publish("playlists", {"id": playlist_id})


@router.get("", response_model=list[PlaylistOut])
def list_playlists(session: Session = Depends(get_db)):
    return present.playlists_out(session, session.scalars(select(Playlist).order_by(Playlist.updated_at.desc())).all())


@router.post("", response_model=PlaylistDetail, status_code=201)
def create(body: PlaylistCreate, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    playlist = Playlist(name=body.name.strip(), description=body.description.strip())
    session.add(playlist)
    session.flush()
    for track in session.scalars(select(Track).where(Track.id.in_(body.track_ids))):
        add_to_playlist(session, playlist, track)
    session.commit()
    _changed(ctx, playlist.id)
    return _detail(session, playlist)


@router.get("/{playlist_id}", response_model=PlaylistDetail)
def get_playlist(playlist_id: int, session: Session = Depends(get_db)):
    return _detail(session, get_or_404(session, Playlist, playlist_id, "That playlist"))


@router.patch("/{playlist_id}", response_model=PlaylistDetail)
def update(playlist_id: int, body: PlaylistUpdate, session: Session = Depends(get_db),
           ctx: Context = Depends(get_ctx)):
    playlist = get_or_404(session, Playlist, playlist_id, "That playlist")
    if body.name is not None:
        playlist.name = body.name.strip()
    if body.description is not None:
        playlist.description = body.description.strip()
    session.commit()
    _changed(ctx, playlist.id)
    return _detail(session, playlist)


@router.delete("/{playlist_id}", status_code=204)
def remove(playlist_id: int, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    session.delete(get_or_404(session, Playlist, playlist_id, "That playlist"))
    session.commit()
    _changed(ctx, playlist_id)


@router.post("/{playlist_id}/tracks", response_model=PlaylistDetail)
def add_tracks(playlist_id: int, body: TrackIds, session: Session = Depends(get_db),
               ctx: Context = Depends(get_ctx)):
    playlist = get_or_404(session, Playlist, playlist_id, "That playlist")
    found = {t.id: t for t in session.scalars(select(Track).where(Track.id.in_(body.track_ids)))}
    for track_id in body.track_ids:  # keep the order they were sent in
        if track_id in found:
            add_to_playlist(session, playlist, found[track_id])
            session.flush()
    playlist.updated_at = utcnow()
    session.commit()
    _changed(ctx, playlist.id)
    return _detail(session, playlist)


@router.delete("/{playlist_id}/tracks/{track_id}", response_model=PlaylistDetail)
def remove_track(playlist_id: int, track_id: int, session: Session = Depends(get_db),
                 ctx: Context = Depends(get_ctx)):
    playlist = get_or_404(session, Playlist, playlist_id, "That playlist")
    session.execute(delete(PlaylistItem).where(PlaylistItem.playlist_id == playlist.id,
                                               PlaylistItem.track_id == track_id))
    playlist.updated_at = utcnow()
    session.commit()
    _changed(ctx, playlist.id)
    return _detail(session, playlist)


@router.put("/{playlist_id}/order", response_model=PlaylistDetail)
def reorder(playlist_id: int, body: TrackIds, session: Session = Depends(get_db),
            ctx: Context = Depends(get_ctx)):
    playlist = get_or_404(session, Playlist, playlist_id, "That playlist")
    items = {i.track_id: i for i in session.scalars(select(PlaylistItem).where(
        PlaylistItem.playlist_id == playlist.id))}
    if set(body.track_ids) != set(items):
        raise HTTPException(409, "The playlist changed. Reload it and try again.")
    for position, track_id in enumerate(body.track_ids, start=1):
        items[track_id].position = position
    playlist.updated_at = utcnow()
    session.commit()
    _changed(ctx, playlist.id)
    return _detail(session, playlist)


@router.get("/{playlist_id}/export.m3u8", response_class=PlainTextResponse)
def export_m3u(playlist_id: int, session: Session = Depends(get_db)):
    """A standard playlist file other players (VLC, phones, car stereos) understand."""
    playlist = get_or_404(session, Playlist, playlist_id, "That playlist")
    lines = ["#EXTM3U", f"#PLAYLIST:{playlist.name}"]
    for t in _tracks(session, playlist):
        lines += [f"#EXTINF:{round(t.duration or -1)},{t.display_artist} - {t.title}",
                  f"/api/v1/tracks/{t.id}/stream"]
    return PlainTextResponse("\n".join(lines) + "\n", media_type="audio/x-mpegurl")


@router.get("/{playlist_id}/files", response_model=list[ExportEntry], dependencies=[Depends(local_only)])
def export_files(playlist_id: int, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    """File paths on this computer, so the Windows app can copy a playlist to a phone or USB stick."""
    playlist = get_or_404(session, Playlist, playlist_id, "That playlist")
    return [ExportEntry(title=t.title, artist=t.display_artist, duration=t.duration,
                        path=str(resolve(ctx.settings, t.file_path))) for t in _tracks(session, playlist)]
