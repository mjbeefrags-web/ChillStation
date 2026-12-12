"""Import a playlist or album from another service as downloads."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import present
from ..context import Context
from ..models import DownloadJob, Playlist, Track
from ..schemas import CatalogSong, ImportIn, ImportPreview, ImportQueued
from ..services import importer
from ..services.downloader import job_from_song
from .deps import access, get_ctx, get_db

router = APIRouter(prefix="/import", dependencies=[Depends(access)], tags=["import"])


def _resolve(body: ImportIn) -> dict:
    if body.url and body.url.strip():
        return importer.resolve(body.url)
    if body.text and body.text.strip():
        return importer.from_text(body.text)
    raise HTTPException(400, "Paste a playlist link, or a list of songs.")


@router.post("/preview", response_model=ImportPreview)
def preview(body: ImportIn):
    try:
        data = _resolve(body)
    except importer.ImportError as exc:
        raise HTTPException(422, str(exc)) from exc
    return ImportPreview(name=body.name or data["name"], source=data["source"],
                         artwork=data["artwork"], tracks=[CatalogSong(**t) for t in data["tracks"]])


@router.post("", response_model=ImportQueued, status_code=202)
def run_import(body: ImportIn, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    if not ctx.settings.downloads:
        raise HTTPException(403, "This station is browse-and-preview only; importing is turned off.")
    try:
        data = _resolve(body)
    except importer.ImportError as exc:
        raise HTTPException(422, str(exc)) from exc

    name = (body.name or data["name"] or "Imported playlist").strip()[:120]
    playlist = Playlist(name=name, description=f"Imported from {data['source'].title()}")
    session.add(playlist)
    session.flush()
    ctx.events.publish("playlists", {"id": playlist.id})

    jobs = [job_from_song(t, playlist.id) for t in data["tracks"]]
    jobs = [j for j in jobs if j.title]
    if not jobs:
        session.delete(playlist)
        session.commit()
        raise HTTPException(422, "Nothing to import.")
    session.add_all(jobs)
    session.commit()

    ids = [j.id for j in jobs]
    loaded = session.scalars(select(DownloadJob).where(DownloadJob.id.in_(ids)).options(
        selectinload(DownloadJob.playlist), selectinload(DownloadJob.track).selectinload(Track.album))).all()
    for job in loaded:
        ctx.events.publish("job", present.job_out(job).model_dump(mode="json"))
    ctx.jobs.submit(ids)
    return ImportQueued(playlist_id=playlist.id, name=name, queued=len(ids))
