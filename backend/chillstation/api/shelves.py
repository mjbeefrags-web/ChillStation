"""Podcast, audiobook and esoteric shelves: browse what's filed under each kind,
and optionally queue curated starter picks."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from .. import present
from ..context import Context
from ..models import KINDS, Album, DownloadJob, Track
from ..schemas import PopularItem, ShelfOut, ShelfSeedOut
from ..services import shelves as shelf_service
from ..services.downloader import job_from_song
from .deps import access, get_ctx, get_db

router = APIRouter(prefix="/shelves", dependencies=[Depends(access)], tags=["shelves"])

SHELF_KINDS = tuple(k for k in KINDS if k != "music")


def _check(kind: str) -> None:
    if kind not in SHELF_KINDS:
        raise HTTPException(404, "No such shelf.")


@router.get("/{kind}", response_model=ShelfOut)
def shelf(kind: str, session: Session = Depends(get_db)):
    _check(kind)
    albums = session.scalars(select(Album).where(Album.kind == kind).order_by(Album.created_at.desc())).all()
    recent = session.scalars(present.playable(kind).order_by(Track.id.desc()).limit(40)).all()
    count = session.scalar(select(func.count()).select_from(Track).where(
        Track.file_path != "", Track.kind == kind)) or 0
    return ShelfOut(kind=kind, albums=present.albums_out(session, albums), recent=present.tracks_out(recent),
                    count=count)


@router.get("/{kind}/popular", response_model=list[PopularItem])
def popular(kind: str):
    _check(kind)
    return shelf_service.popular_for(kind)


@router.post("/{kind}/popular/{index}", response_model=ShelfSeedOut, status_code=202)
def add_popular(kind: str, index: int, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    """Queue one popular show (its latest full episode) or book as a download."""
    _check(kind)
    if not ctx.settings.downloads:
        raise HTTPException(403, "This station is browse-and-preview only; downloading is turned off.")
    song = shelf_service.popular_song(kind, index)
    if not song:
        raise HTTPException(404, "No such pick.")
    return _queue(session, ctx, [job_from_song(song, kind=kind)])


@router.post("/{kind}/seed", response_model=ShelfSeedOut, status_code=202)
def seed(kind: str, session: Session = Depends(get_db), ctx: Context = Depends(get_ctx)):
    _check(kind)
    if not ctx.settings.downloads:
        raise HTTPException(403, "This station is browse-and-preview only; downloading is turned off.")
    starters = shelf_service.starters_for(kind)
    jobs = [job_from_song(s, kind=kind) for s in starters]
    if not jobs:
        raise HTTPException(404, "No starter picks for that shelf.")
    return _queue(session, ctx, jobs)


def _queue(session: Session, ctx: Context, jobs: list) -> ShelfSeedOut:
    session.add_all(jobs)
    session.commit()
    ids = [j.id for j in jobs]
    loaded = session.scalars(select(DownloadJob).where(DownloadJob.id.in_(ids)).options(
        selectinload(DownloadJob.playlist), selectinload(DownloadJob.track).selectinload(Track.album))).all()
    for job in loaded:
        ctx.events.publish("job", present.job_out(job).model_dump(mode="json"))
    ctx.jobs.submit(ids)
    return ShelfSeedOut(queued=len(ids))
