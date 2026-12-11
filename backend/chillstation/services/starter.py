"""Starter library for fresh installs.

No audio ships with ChillStation. When a new install starts with an empty
library, these albums are queued so there's something to play within minutes.
Turn it off with CHILL_STARTER=0.
"""
from __future__ import annotations

import logging

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import DownloadJob, Track
from . import catalog
from .downloader import job_from_song

log = logging.getLogger(__name__)

# (Apple Music album id, search used if the id ever changes)
STARTER_ALBUMS = [
    ("itunes:1421658111", "Travis Scott ASTROWORLD"),
    ("itunes:1456179762", "Travis Scott Rodeo"),
    ("itunes:1151481435", "Travis Scott Birds In The Trap Sing McKnight"),
]
STARTER_NAMES = ["ASTROWORLD", "Rodeo", "Birds In The Trap Sing McKnight"]


def needs_seed(session: Session) -> bool:
    """Only a genuinely new install: no songs and no download history."""
    return not session.scalar(select(Track.id).limit(1)) and not session.scalar(select(DownloadJob.id).limit(1))


def _album(key: str, fallback: str) -> dict:
    try:
        return catalog.album_details(key)
    except catalog.CatalogError:
        hits = catalog.apple_album_search(fallback, 3)
        if not hits:
            raise
        return catalog.album_details(hits[0]["key"])


def seed(session: Session) -> list[int]:
    """Queue every song of the starter albums. Returns the new job ids."""
    ids: list[int] = []
    for key, fallback in STARTER_ALBUMS:
        try:
            album = _album(key, fallback)
        except catalog.CatalogError as exc:
            log.warning("Starter album %s unavailable: %s", fallback, exc)
            continue
        for song in album["tracks"]:
            job = job_from_song(song)
            session.add(job)
            session.flush()
            ids.append(job.id)
    session.commit()
    return ids


def progress(session: Session) -> dict | None:
    """Starter progress for the home page, or None once there's nothing to show."""
    keys = [key for key, _ in STARTER_ALBUMS]
    counts = dict(session.execute(
        select(DownloadJob.status, func.count()).where(DownloadJob.album_external_id.in_(keys))
        .group_by(DownloadJob.status)).all())
    total = sum(counts.values())
    if not total:
        return None
    active = sum(counts.get(s, 0) for s in DownloadJob.ACTIVE)
    playable = session.scalar(select(func.count()).select_from(Track).where(Track.file_path != ""))
    if not active and playable:
        return None
    return {"albums": STARTER_NAMES, "total": total, "done": counts.get(DownloadJob.DONE, 0),
            "failed": counts.get(DownloadJob.ERROR, 0), "active": active}
