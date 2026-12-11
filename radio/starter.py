"""Starter library for fresh installs.

The repository ships without audio (it's gigabytes). On a new device the first
page load notices the library is empty and queues these albums in the
background, so there's something to play within a few minutes.

Turn it off with the environment variable CHILL_STARTER=0.
"""
import logging
import threading

from django.conf import settings
from django.db import close_old_connections

from . import catalog, downloader
from .models import DownloadJob, Track

log = logging.getLogger(__name__)

# (Apple Music album id, name used as a search fallback if the id ever changes)
STARTER_ALBUMS = [
    ("itunes:1421658111", "Travis Scott ASTROWORLD"),
    ("itunes:1456179762", "Travis Scott Rodeo"),
    ("itunes:1151481435", "Travis Scott Birds In The Trap Sing McKnight"),
]
STARTER_NAMES = ["ASTROWORLD", "Rodeo", "Birds In The Trap Sing McKnight"]

_lock = threading.Lock()
_started = False


def enabled():
    return getattr(settings, "CHILL_STARTER", True)


def needs_seed():
    """True only for a genuinely empty install: no songs and no download history."""
    return enabled() and not Track.objects.exists() and not DownloadJob.objects.exists()


def progress():
    """Starter download progress for the home page banner, or None when there's nothing to show."""
    if not enabled():
        return None
    jobs = DownloadJob.objects.filter(album_external_id__in=[key for key, _ in STARTER_ALBUMS])
    total = jobs.count()
    active = jobs.filter(status__in=DownloadJob.ACTIVE).count()
    empty = not Track.objects.exclude(file="").exists()
    if not active and not (empty and (total or _started)):
        return None
    return {
        "albums": STARTER_NAMES,
        "total": total,
        "done": jobs.filter(status=DownloadJob.DONE).count(),
        "failed": jobs.filter(status=DownloadJob.ERROR).count(),
        "active": active,
    }


def _album(key, fallback_query):
    try:
        return catalog.album_details(key)
    except catalog.CatalogError:
        hits = catalog.apple_album_search(fallback_query, limit=3)
        if not hits:
            raise
        return catalog.album_details(hits[0]["key"])


def seed():
    """Queue every song of the starter albums. Returns the number of jobs created."""
    created = 0
    for key, fallback in STARTER_ALBUMS:
        try:
            album = _album(key, fallback)
        except catalog.CatalogError as exc:
            log.warning("Starter album %s unavailable: %s", fallback, exc)
            continue
        for song in album["tracks"]:
            job = downloader.job_from_song(song)
            job.save()
            downloader.enqueue(job)
            created += 1
    return created


def ensure_seeded():
    """Kick off seeding once, in the background, if the library is empty."""
    global _started
    if _started or not needs_seed():
        return False
    with _lock:
        if _started:
            return False
        _started = True

    def run():
        close_old_connections()
        try:
            if needs_seed():  # re-check inside the thread
                count = seed()
                log.info("Queued %s starter songs", count)
        except Exception:
            log.exception("Starter library failed")
        finally:
            close_old_connections()

    threading.Thread(target=run, name="chill-starter", daemon=True).start()
    return True
