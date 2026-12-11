"""Audio and artwork files. FileResponse answers Range requests with 206, so seeking works everywhere."""
from __future__ import annotations

import mimetypes

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..context import Context
from ..models import Album, Track
from ..services.library_ops import resolve
from .deps import access, get_ctx, get_db, get_or_404

router = APIRouter(dependencies=[Depends(access)], tags=["media"])

AUDIO_TYPES = {".m4a": "audio/mp4", ".mp4": "audio/mp4", ".aac": "audio/aac", ".mp3": "audio/mpeg",
               ".flac": "audio/flac", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".webm": "audio/webm",
               ".wav": "audio/wav"}


@router.get("/tracks/{track_id}/stream", response_class=FileResponse)
def stream(track_id: int, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    track = get_or_404(session, Track, track_id, "That song")
    path = resolve(ctx.settings, track.file_path) if track.file_path else None
    if not path or not path.is_file():
        raise HTTPException(404, "The audio file for this song is missing.")
    media_type = AUDIO_TYPES.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0] or "audio/mpeg"
    return FileResponse(path, media_type=media_type, headers={"Cache-Control": "private, max-age=86400"})


@router.get("/albums/{album_id}/cover", response_class=FileResponse)
def cover(album_id: int, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    album = get_or_404(session, Album, album_id, "That album")
    path = resolve(ctx.settings, album.cover_path) if album.cover_path else None
    if not path or not path.is_file():
        raise HTTPException(404, "This album has no cover.")
    # URLs carry a version (?v=), so covers can be cached for good
    return FileResponse(path, headers={"Cache-Control": "private, max-age=31536000, immutable"})
