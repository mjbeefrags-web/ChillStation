"""Turn database rows into API responses."""
from __future__ import annotations

import hashlib
from collections.abc import Iterable, Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from .models import Album, DownloadJob, Playlist, PlaylistItem, Track
from .schemas import AlbumOut, JobOut, PlaylistOut, TrackOut

API = "/api/v1"


def cover_url(album: Album | None) -> str:
    if not album or not album.cover_path:
        return ""
    version = hashlib.sha1(album.cover_path.encode()).hexdigest()[:10]
    return f"{API}/albums/{album.id}/cover?v={version}"


def track_out(track: Track) -> TrackOut:
    album = track.album
    return TrackOut(
        id=track.id, title=track.title, artist=track.display_artist, album=album.title if album else "",
        album_id=track.album_id, duration=track.duration, liked=track.liked, is_8d=track.is_8d,
        track_number=track.track_number, play_count=track.play_count, source=track.source,
        source_url=track.source_url, src=f"{API}/tracks/{track.id}/stream", art=cover_url(album),
        kind=track.kind, resume_at=track.resume_at,
    )


def tracks_out(tracks: Iterable[Track]) -> list[TrackOut]:
    return [track_out(t) for t in tracks]


def playable(kind: str | None = "music"):
    """Tracks with audio, albums loaded in the same query. Music only by default;
    pass kind=None for everything, or "podcast"/"audiobook" for a shelf."""
    query = select(Track).where(Track.file_path != "").options(selectinload(Track.album))
    return query.where(Track.kind == kind) if kind else query


def album_stats(session: Session, album_ids: Sequence[int] | None = None) -> dict[int, tuple[int, float]]:
    query = select(Track.album_id, func.count(Track.id), func.coalesce(func.sum(Track.duration), 0)) \
        .where(Track.file_path != "").group_by(Track.album_id)
    if album_ids is not None:
        query = query.where(Track.album_id.in_(album_ids))
    return {row[0]: (row[1], float(row[2])) for row in session.execute(query)}


def albums_out(session: Session, albums: Sequence[Album], hide_empty: bool = True) -> list[AlbumOut]:
    stats = album_stats(session, [a.id for a in albums])
    result = []
    for album in albums:
        count, duration = stats.get(album.id, (0, 0.0))
        if hide_empty and not count:
            continue
        result.append(AlbumOut(id=album.id, title=album.title, artist=album.artist, year=album.year,
                               art=cover_url(album), track_count=count, duration=duration, kind=album.kind))
    return result


def playlists_out(session: Session, playlists: Sequence[Playlist]) -> list[PlaylistOut]:
    if not playlists:
        return []
    ids = [p.id for p in playlists]
    rows = session.execute(
        select(PlaylistItem.playlist_id, Track)
        .join(Track, Track.id == PlaylistItem.track_id)
        .where(PlaylistItem.playlist_id.in_(ids))
        .order_by(PlaylistItem.position, PlaylistItem.id)
        .options(selectinload(Track.album))
    ).all()
    grouped: dict[int, list[Track]] = {i: [] for i in ids}
    for playlist_id, track in rows:
        grouped[playlist_id].append(track)
    result = []
    for p in playlists:
        tracks = grouped[p.id]
        covers: list[str] = []
        seen: set[int] = set()
        for t in tracks:
            if t.album and t.album.cover_path and t.album_id not in seen:
                seen.add(t.album_id)
                covers.append(cover_url(t.album))
            if len(covers) == 4:
                break
        result.append(PlaylistOut(id=p.id, name=p.name, description=p.description, track_count=len(tracks),
                                  duration=sum(t.duration or 0 for t in tracks), covers=covers,
                                  updated_at=p.updated_at))
    return result


def job_out(job: DownloadJob) -> JobOut:
    return JobOut(
        id=job.id, title=job.title, artist=job.artist, album=job.album, artwork=job.artwork_url,
        key=job.external_id, variant=job.variant, playlist=job.playlist.name if job.playlist else "",
        playlist_id=job.playlist_id, status=job.status, active=job.active, progress=round(job.progress, 3),
        message=job.message, matched=job.matched_title, matched_url=job.matched_url,
        track=track_out(job.track) if job.track and job.track.file_path else None, created=job.created_at,
    )
