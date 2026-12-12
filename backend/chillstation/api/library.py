"""Your library: home, albums, songs, likes, search, imports."""
from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from .. import present
from ..context import Context
from ..db import utcnow
from ..models import Album, LibraryFolder, Play, Playlist, Track
from ..schemas import (
    AlbumDetail,
    FolderIn,
    FolderOut,
    HomeOut,
    ImportResult,
    LibraryOut,
    LibrarySearchOut,
    LikedOut,
    LikeIn,
    LyricsOut,
    TrackOut,
)
from ..services import lyrics, scanner, starter
from ..services.library_ops import resolve
from .deps import access, get_ctx, get_db, get_or_404, local_only

router = APIRouter(dependencies=[Depends(access)], tags=["library"])


@router.get("/home", response_model=HomeOut)
def home(session: Session = Depends(get_db)):
    q = present.playable()
    playlists = session.scalars(select(Playlist).order_by(Playlist.updated_at.desc()).limit(8)).all()
    albums = session.scalars(select(Album).where(Album.kind == "music").order_by(Album.created_at.desc())).all()
    return HomeOut(
        track_count=session.scalar(select(func.count()).select_from(Track).where(
            Track.file_path != "", Track.kind == "music")) or 0,
        liked_count=session.scalar(select(func.count()).select_from(Track).where(Track.liked,
                                                                                Track.file_path != "")) or 0,
        recent=present.tracks_out(session.scalars(
            q.where(Track.last_played.is_not(None)).order_by(Track.last_played.desc()).limit(8))),
        fresh=present.tracks_out(session.scalars(
            q.where(Track.source == "download").order_by(Track.created_at.desc()).limit(6))),
        on_repeat=present.tracks_out(session.scalars(
            q.where(Track.play_count > 0).order_by(Track.play_count.desc()).limit(6))),
        albums=present.albums_out(session, albums)[:18],
        playlists=present.playlists_out(session, playlists),
        starter=starter.progress(session),
    )


@router.get("/library", response_model=LibraryOut)
def library(session: Session = Depends(get_db)):
    return LibraryOut(
        albums=present.albums_out(session, session.scalars(
            select(Album).where(Album.kind == "music").order_by(func.lower(Album.title))).all()),
        playlists=present.playlists_out(session, session.scalars(
            select(Playlist).order_by(Playlist.updated_at.desc())).all()),
        songs=present.tracks_out(session.scalars(present.playable().order_by(func.lower(Track.title)))),
        liked_count=session.scalar(select(func.count()).select_from(Track).where(Track.liked)) or 0,
    )


@router.get("/search", response_model=LibrarySearchOut)
def search_library(q: str = Query(min_length=1, max_length=200), session: Session = Depends(get_db)):
    query = present.playable().join(Album)
    for word in q.split()[:8]:
        like = f"%{word}%"
        query = query.where(or_(Track.title.ilike(like), Track.artist.ilike(like),
                                Album.title.ilike(like), Album.artist.ilike(like)))
    albums = session.scalars(select(Album).where(or_(Album.title.ilike(f"%{q}%"),
                                                     Album.artist.ilike(f"%{q}%"))).limit(12)).all()
    playlists = session.scalars(select(Playlist).where(Playlist.name.ilike(f"%{q}%")).limit(8)).all()
    return LibrarySearchOut(songs=present.tracks_out(session.scalars(query.limit(12))),
                            albums=present.albums_out(session, albums),
                            playlists=present.playlists_out(session, playlists))


@router.get("/liked", response_model=LikedOut)
def liked(session: Session = Depends(get_db)):
    tracks = session.scalars(present.playable().where(Track.liked)
                             .order_by(Track.liked_at.desc().nulls_last(), Track.id.desc())).all()
    return LikedOut(tracks=present.tracks_out(tracks), duration=sum(t.duration or 0 for t in tracks))


@router.get("/albums/{album_id}", response_model=AlbumDetail)
def album_detail(album_id: int, session: Session = Depends(get_db)):
    album = session.scalar(select(Album).where(Album.id == album_id).options(
        selectinload(Album.tracks).selectinload(Track.album)))
    if album is None:
        raise HTTPException(404, "That album isn't in your library.")
    tracks = [t for t in album.tracks if t.file_path]
    more = []
    if album.artist:
        more = present.albums_out(session, session.scalars(
            select(Album).where(func.lower(Album.artist) == album.artist.lower(), Album.id != album.id)).all())
    return AlbumDetail(id=album.id, title=album.title, artist=album.artist, year=album.year,
                       art=present.cover_url(album), track_count=len(tracks),
                       duration=sum(t.duration or 0 for t in tracks),
                       tracks=present.tracks_out(tracks), more=more)


@router.get("/tracks", response_model=list[TrackOut])
def tracks_by_id(ids: str = Query(max_length=8000), session: Session = Depends(get_db)):
    wanted = [int(i) for i in ids.split(",") if i.strip().isdigit()][:500]
    found = {t.id: t for t in session.scalars(present.playable().where(Track.id.in_(wanted)))}
    return [present.track_out(found[i]) for i in wanted if i in found]


@router.put("/tracks/{track_id}/like", response_model=TrackOut)
def like(track_id: int, body: LikeIn, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    track = get_or_404(session, Track, track_id, "That song")
    track.liked = body.liked
    track.liked_at = utcnow() if body.liked else None
    session.commit()
    ctx.events.publish("library", {"reason": "like", "track_id": track.id, "liked": track.liked})
    return present.track_out(track)


@router.post("/tracks/{track_id}/played", response_model=TrackOut)
def played(track_id: int, duration: float | None = Query(default=None, gt=0, lt=86400),
           seconds: float | None = Query(default=None, ge=0, lt=86400),
           session: Session = Depends(get_db)):
    track = get_or_404(session, Track, track_id, "That song")
    track.play_count += 1
    track.last_played = utcnow()
    if duration and not track.duration:
        track.duration = duration
    # One history row per counted listen, for the yearly recap and the taste portrait.
    session.add(Play(track_id=track.id, seconds=seconds or track.duration or 0))
    session.commit()
    return present.track_out(track)


@router.post("/tracks/{track_id}/progress", response_model=TrackOut)
def progress(track_id: int, seconds: float = Query(ge=0, lt=86400), session: Session = Depends(get_db)):
    """Remember where the listener is in a podcast or audiobook (near the end, start over)."""
    track = get_or_404(session, Track, track_id, "That song")
    track.resume_at = 0 if track.duration and seconds >= track.duration - 15 else seconds
    session.commit()
    return present.track_out(track)


@router.delete("/tracks/{track_id}", status_code=204)
def delete_track(track_id: int, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    track = get_or_404(session, Track, track_id, "That song")
    path = resolve(ctx.settings, track.file_path) if track.file_path else None
    owned_file = track.source in ("download", "upload") and path and \
        ctx.settings.media_root in path.resolve().parents
    album = track.album
    session.delete(track)
    session.flush()
    if album and not session.scalar(select(Track.id).where(Track.album_id == album.id).limit(1)):
        session.delete(album)
    session.commit()
    if owned_file:  # only files ChillStation created; imported folders are never touched
        path.unlink(missing_ok=True)
    ctx.events.publish("library", {"reason": "delete", "track_id": track_id})


@router.get("/lyrics/{track_id}", response_model=LyricsOut)
def track_lyrics(track_id: int, session: Session = Depends(get_db)):
    track = get_or_404(session, Track, track_id, "That song")
    try:
        return lyrics.for_track(track)
    except lyrics.LyricsUnavailable as exc:
        raise HTTPException(502, str(exc)) from exc


# ------------------------------------------------------------------ imports

@router.post("/library/upload", response_model=list[TrackOut])
async def upload(files: list[UploadFile], ctx: Context = Depends(get_ctx)):
    if not files or len(files) > 200:
        raise HTTPException(400, "Choose between 1 and 200 audio files.")

    def save_all() -> list[TrackOut]:
        out = []
        with ctx.Session() as session:
            for f in files:
                try:
                    track = scanner.save_upload(ctx.settings, session, f.filename or "upload", f.file)
                except ValueError as exc:
                    raise HTTPException(400, str(exc)) from exc
                if track:
                    session.refresh(track)
                    out.append(present.track_out(track))
        return out

    result = await run_in_threadpool(save_all)
    ctx.events.publish("library", {"reason": "upload", "count": len(result)})
    return result


@router.get("/library/folders", response_model=list[FolderOut], dependencies=[Depends(local_only)])
def folders(session: Session = Depends(get_db)):
    return session.scalars(select(LibraryFolder).order_by(LibraryFolder.path)).all()


@router.post("/library/folders", response_model=ImportResult, dependencies=[Depends(local_only)])
def add_folder(body: FolderIn, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    folder = Path(body.path).expanduser()
    if not folder.is_absolute() or not folder.is_dir():
        raise HTTPException(400, "Pick a folder that exists on this computer.")
    folder = folder.resolve()
    record = session.scalar(select(LibraryFolder).where(LibraryFolder.path == str(folder)))
    if record is None:
        session.add(LibraryFolder(path=str(folder), watch=body.watch))
    else:
        record.watch = body.watch
    session.commit()
    result = scanner.scan_folder(ctx.settings, session, folder)
    ctx.watcher.restart()
    ctx.events.publish("library", {"reason": "import", **result})
    return result


@router.post("/library/folders/{folder_id}/rescan", response_model=ImportResult,
             dependencies=[Depends(local_only)])
def rescan(folder_id: int, session: Session = Depends(get_db),
           ctx: Context = Depends(get_ctx)):
    record = get_or_404(session, LibraryFolder, folder_id, "That folder")
    result = scanner.scan_folder(ctx.settings, session, Path(record.path))
    ctx.events.publish("library", {"reason": "import", **result})
    return result


@router.delete("/library/folders/{folder_id}", status_code=204, dependencies=[Depends(local_only)])
def remove_folder(folder_id: int, remove_songs: bool = False, session: Session = Depends(get_db),
                  ctx: Context = Depends(get_ctx)):
    record = get_or_404(session, LibraryFolder, folder_id, "That folder")
    if remove_songs:
        prefix = record.path.rstrip("\\/")
        for track in session.scalars(select(Track).where(Track.source == "import",
                                                         Track.file_path.startswith(prefix))):
            session.delete(track)
    session.delete(record)
    session.commit()
    ctx.watcher.restart()
    ctx.events.publish("library", {"reason": "folder-removed"})
