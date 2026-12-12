from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from .. import present
from ..context import Context
from ..models import DownloadJob, Playlist, Track
from ..schemas import DownloadRequest, DownloadsOut, JobOut, Queued
from ..services import catalog
from ..services.downloader import job_from_song
from .deps import access, get_ctx, get_db, get_or_404

router = APIRouter(prefix="/downloads", dependencies=[Depends(access)], tags=["downloads"])


def _load(session: Session, ids: list[int]) -> list[DownloadJob]:
    return list(session.scalars(select(DownloadJob).where(DownloadJob.id.in_(ids)).options(
        selectinload(DownloadJob.playlist), selectinload(DownloadJob.track).selectinload(Track.album))
        .order_by(DownloadJob.id)))


@router.get("", response_model=DownloadsOut)
def list_jobs(limit: int = 80, session: Session = Depends(get_db)):
    jobs = session.scalars(select(DownloadJob).options(
        selectinload(DownloadJob.playlist), selectinload(DownloadJob.track).selectinload(Track.album))
        .order_by(DownloadJob.id.desc()).limit(min(max(limit, 1), 500))).all()
    active = session.scalar(select(func.count()).select_from(DownloadJob).where(
        DownloadJob.status.in_(DownloadJob.ACTIVE))) or 0
    return DownloadsOut(jobs=[present.job_out(j) for j in jobs], active=active)


@router.post("", response_model=Queued, status_code=202)
def queue(body: DownloadRequest, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    if not ctx.settings.downloads:
        raise HTTPException(403, "This station is browse-and-preview only; downloading is turned off.")
    playlist = None
    if body.playlist_id:
        playlist = get_or_404(session, Playlist, body.playlist_id, "That playlist")
    elif body.new_playlist and body.new_playlist.strip():
        playlist = Playlist(name=body.new_playlist.strip()[:120])
        session.add(playlist)
        session.flush()
        ctx.events.publish("playlists", {"id": playlist.id})

    jobs: list[DownloadJob] = []
    if body.url:
        url = body.url.strip()
        if not catalog.is_youtube_url(url):
            raise HTTPException(400, "Only YouTube links can be downloaded directly.")
        jobs.append(DownloadJob(direct_url=url, playlist_id=playlist.id if playlist else None,
                                variant=body.variant, kind=body.kind))
    else:
        for song in body.songs:
            job = job_from_song(song.model_dump(), playlist.id if playlist else None, body.variant, body.kind)
            if job.title:
                jobs.append(job)
    if not jobs:
        raise HTTPException(400, "Pick at least one song to download.")
    session.add_all(jobs)
    session.commit()
    ids = [j.id for j in jobs]
    loaded = _load(session, ids)
    for job in loaded:  # announce before workers start, so clients see "queued" first
        ctx.events.publish("job", present.job_out(job).model_dump(mode="json"))
    ctx.jobs.submit(ids)
    return Queued(jobs=[present.job_out(j) for j in loaded], playlist_id=playlist.id if playlist else None)


@router.post("/{job_id}/retry", response_model=JobOut)
def retry(job_id: int, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    job = get_or_404(session, DownloadJob, job_id, "That download")
    if job.status not in (DownloadJob.ERROR, DownloadJob.CANCELLED):
        raise HTTPException(409, "Only failed or cancelled downloads can be retried.")
    job.status, job.progress, job.message = DownloadJob.QUEUED, 0, "Waiting"
    session.commit()
    ctx.jobs.submit([job.id])
    out = present.job_out(job)
    ctx.events.publish("job", out.model_dump(mode="json"))
    return out


@router.post("/{job_id}/cancel", status_code=202)
def cancel(job_id: int, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    job = get_or_404(session, DownloadJob, job_id, "That download")
    if job.active:
        ctx.jobs.cancel(job.id)


@router.delete("/finished", status_code=204)
def clear_finished(session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    session.execute(delete(DownloadJob).where(DownloadJob.status.not_in(DownloadJob.ACTIVE)))
    session.commit()
    ctx.events.publish("downloads", {"reason": "cleared"})
