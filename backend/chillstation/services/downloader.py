"""Find a song on YouTube, download the audio, file it in the library.

Downloaded audio is for personal listening. Respect the law where you live and
the terms of the sites you download from.
"""
from __future__ import annotations

import logging
import re
import shutil
import tempfile
import time
from collections.abc import Callable
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path
from urllib.parse import urlparse

import requests
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import Settings
from ..models import DownloadJob, Playlist, Track
from . import catalog
from .library_ops import (
    add_to_playlist,
    find_or_create_album,
    next_track_number,
    safe_name,
    save_cover,
    to_stored,
    unique_path,
    write_basic_tags,
)

log = logging.getLogger(__name__)

ART_HOSTS = ("mzstatic.com", "dzcdn.net", "scdn.co", "spotifycdn.com", "ytimg.com")
# Words that usually mean "not the studio recording"
VARIANT_WORDS = ("live", "remix", "cover", "8d", "slowed", "reverb", "sped", "nightcore",
                 "karaoke", "instrumental", "acoustic", "bass boosted", "1 hour", "reaction")


class DownloadError(Exception):
    pass


class Cancelled(Exception):
    pass


@dataclass
class Hooks:
    """How the pipeline reports back to the job manager."""
    update: Callable[..., None]          # update(status=..., progress=..., message=...)
    cancelled: Callable[[], bool]


# ------------------------------------------------------------------ job creation

def job_from_song(song: dict, playlist_id: int | None = None, variant: str = "original",
                  kind: str = "music") -> DownloadJob:
    def text(name: str, limit: int = 200) -> str:
        return str(song.get(name) or "")[:limit]

    def number(name: str) -> int | None:
        try:
            return int(song.get(name)) if song.get(name) else None
        except (TypeError, ValueError):
            return None

    try:
        duration = float(song["duration"]) if song.get("duration") else None
    except (TypeError, ValueError):
        duration = None
    artwork = text("artwork", 500)
    return DownloadJob(
        title=text("title"), artist=text("artist"), album=text("album"),
        album_artist=text("album_artist"), album_external_id=text("album_id", 120),
        artwork_url=artwork if artwork.startswith(("http://", "https://")) else "",
        duration=duration, track_number=number("track_number") or 0, year=number("year"),
        external_id=text("key", 120), playlist_id=playlist_id,
        variant="8d" if variant == "8d" else "original",
        kind=kind if kind in ("podcast", "audiobook", "esoteric") else "music",
    )


# ------------------------------------------------------------------ pipeline

def process(settings: Settings, session: Session, job: DownloadJob, hooks: Hooks) -> Track:
    existing = existing_track(session, job)
    if existing:
        _file_into_playlist(session, job, existing)
        job.track_id = existing.id
        hooks.update(status=DownloadJob.DONE, progress=1, message="Already in your library")
        return existing

    hooks.update(status=DownloadJob.SEARCHING, progress=0, message="Finding the best match")
    if job.direct_url:
        video = {"url": job.direct_url, "title": ""}
    else:
        if not job.album:
            enrich_from_catalog(job)
        video = find_on_youtube(settings, job)
    job.matched_url, job.matched_title = video["url"][:500], (video.get("title") or "")[:300]
    hooks.update()
    if hooks.cancelled():
        raise Cancelled

    workdir = Path(tempfile.mkdtemp(prefix="chill-"))
    try:
        info, path = download_audio(settings, job, video["url"], workdir, hooks)
        if job.direct_url:
            fill_from_video(job, info)
            if not job.album:
                enrich_from_catalog(job)
        hooks.update(status=DownloadJob.SAVING, progress=1, message="Adding to your library")
        track = save_track(settings, session, job, path, info)
    finally:
        shutil.rmtree(workdir, ignore_errors=True)

    _file_into_playlist(session, job, track)
    where = job.playlist.name if job.playlist_id and job.playlist else track.album.title
    job.track_id = track.id
    hooks.update(status=DownloadJob.DONE, message=f"Saved to {where}")
    return track


def existing_track(session: Session, job: DownloadJob) -> Track | None:
    owned = select(Track).where(Track.file_path != "")
    if job.external_id:
        hit = session.scalar(owned.where(Track.external_id == job.external_id,
                                         Track.is_8d == (job.variant == "8d")))
        if hit:
            return hit
    if job.title and job.artist and not job.direct_url:
        return session.scalar(owned.where(func.lower(Track.title) == job.title.lower(),
                                          func.lower(Track.artist) == job.artist.lower(),
                                          Track.is_8d == (job.variant == "8d")))
    return None


def enrich_from_catalog(job: DownloadJob) -> None:
    """Spotify playlists and YouTube links don't carry album details; borrow them from Apple."""
    if not job.title:
        return
    try:
        hits = catalog.apple_search(f"{job.artist} {job.title}".strip(), 8)
    except catalog.CatalogError:
        return
    want_title = catalog._norm(job.title)
    want_artist = catalog._norm(job.artist.split(",")[0])
    for hit in hits:
        if catalog._norm(hit["title"]) == want_title and (
                not want_artist or want_artist in catalog._norm(hit["artist"])):
            job.album = hit["album"][:200]
            job.album_artist = hit["album_artist"][:200]
            job.album_external_id = hit["album_id"]
            job.artwork_url = job.artwork_url or hit["artwork"]
            job.track_number = job.track_number or hit["track_number"]
            job.year = job.year or hit["year"]
            job.duration = job.duration or hit["duration"]
            job.artist = job.artist or hit["artist"]
            return


def _ydl(settings: Settings, extra: dict | None = None):
    from yt_dlp import YoutubeDL

    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "js_runtimes": settings.js_runtimes,
        "socket_timeout": 20,
    }
    if settings.ffmpeg:
        opts["ffmpeg_location"] = settings.ffmpeg
    opts.update(extra or {})
    return YoutubeDL(opts)


def score(entry: dict, job: DownloadJob) -> float:
    title = (entry.get("title") or "").lower()
    channel = (entry.get("channel") or entry.get("uploader") or "").lower()
    wanted = f"{job.artist} {job.title}".lower()
    value = SequenceMatcher(None, catalog._norm(title), catalog._norm(wanted)).ratio()

    song_words = catalog._norm(job.title).split()
    if song_words and all(w in catalog._norm(title) for w in song_words):
        value += 0.6
    artist = catalog._norm(job.artist.split(",")[0])
    if artist and (artist in catalog._norm(channel) or artist in catalog._norm(title)):
        value += 0.4
    if channel.endswith(" - topic"):
        value += 0.6 if job.variant == "original" else 0
    if "official audio" in title:
        value += 0.3

    original = job.title.lower()
    for word in VARIANT_WORDS:
        if job.variant == "8d" and word == "8d":
            continue
        if re.search(rf"\b{re.escape(word)}\b", title) and word not in original:
            value -= 1.2
    if job.variant == "8d":
        value += 1.5 if re.search(r"\b8d\b", title) else -2

    duration = entry.get("duration")
    if job.duration and duration:
        gap = abs(duration - job.duration)
        tolerance = 60 if job.variant == "8d" else 8
        value += 1.0 if gap <= tolerance else -min(gap / 30, 3)
    return value


def find_on_youtube(settings: Settings, job: DownloadJob) -> dict:
    if job.kind != "music":
        suffix = ""  # podcasts, audiobooks and talks aren't "audio" tracks
    else:
        suffix = "8D audio" if job.variant == "8d" else "audio"
    query = f"{job.artist} - {job.title} {suffix}".strip(" -")
    try:
        with _ydl(settings, {"extract_flat": "in_playlist", "skip_download": True}) as ydl:
            info = ydl.extract_info(f"ytsearch10:{query}", download=False)
    except Exception as exc:
        raise DownloadError(f"YouTube search failed: {str(exc)[:200]}") from exc

    entries = [e for e in (info or {}).get("entries") or [] if e and e.get("id")]
    if not entries:
        raise DownloadError("No match found on YouTube. Try pasting a YouTube link instead.")
    best = max(entries, key=lambda e: score(e, job))
    if score(best, job) < 0.4:
        raise DownloadError("No close match found on YouTube. Try pasting a YouTube link instead.")
    url = best.get("url") if str(best.get("url", "")).startswith("http") else \
        f"https://www.youtube.com/watch?v={best['id']}"
    return {"url": url, "title": best.get("title", "")}


def download_audio(settings: Settings, job: DownloadJob, url: str, workdir: Path,
                   hooks: Hooks) -> tuple[dict, Path]:
    last = [0.0]

    def progress_hook(status: dict) -> None:
        if hooks.cancelled():
            raise Cancelled
        if status.get("status") != "downloading":
            return
        now = time.monotonic()
        if now - last[0] < 0.4:
            return
        last[0] = now
        total = status.get("total_bytes") or status.get("total_bytes_estimate") or 0
        done = status.get("downloaded_bytes") or 0
        hooks.update(status=DownloadJob.DOWNLOADING, progress=min(done / total, 0.99) if total else 0,
                     message="Downloading")

    hooks.update(status=DownloadJob.DOWNLOADING, progress=0, message="Downloading")
    opts: dict = {
        "format": "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best",
        "outtmpl": str(workdir / "%(id)s.%(ext)s"),
        "progress_hooks": [progress_hook],
    }
    if settings.ffmpeg:
        opts["postprocessors"] = [{"key": "FFmpegExtractAudio", "preferredcodec": "m4a"}]
    info: dict = {}
    for attempt in range(2):
        try:
            with _ydl(settings, opts) as ydl:
                info = ydl.extract_info(url, download=True) or {}
            break
        except Cancelled:
            raise
        except Exception as exc:
            if "Cancelled" in type(exc).__name__ or hooks.cancelled():
                raise Cancelled from exc
            # YouTube sometimes refuses one stream URL (HTTP 403); a fresh
            # extraction with any audio format usually goes through.
            if attempt:
                raise DownloadError(f"YouTube download failed: {str(exc)[:200]}") from exc
            for leftover in workdir.iterdir():
                leftover.unlink(missing_ok=True)
            opts["format"] = "bestaudio/best"
            time.sleep(2)

    files = [p for p in workdir.iterdir() if p.is_file() and not p.name.endswith(".part")]
    if not files:
        raise DownloadError("The download finished but no audio file was written.")
    return info, max(files, key=lambda p: p.stat().st_size)


def fill_from_video(job: DownloadJob, info: dict) -> None:
    title = info.get("track") or info.get("title") or "Untitled"
    artist = info.get("artist") or info.get("creator") or ""
    if not artist and " - " in title:
        artist, title = (part.strip() for part in title.split(" - ", 1))
    title = re.sub(r"\s*[\(\[][^)\]]*(official|video|audio|lyric|visualizer|hd|4k)[^)\]]*[\)\]]",
                   "", title, flags=re.I).strip() or title
    job.title = job.title or title[:200]
    job.artist = job.artist or (artist or info.get("uploader") or "").replace(" - Topic", "")[:200]
    job.duration = job.duration or info.get("duration")
    job.artwork_url = job.artwork_url or info.get("thumbnail") or ""
    if info.get("album"):
        job.album = info["album"][:200]
        job.album_artist = job.artist


def fetch_art(url: str) -> bytes | None:
    if not url:
        return None
    host = (urlparse(url).hostname or "").lower()
    if not any(host == h or host.endswith("." + h) for h in ART_HOSTS):
        return None
    try:
        response = requests.get(url, headers=catalog.UA, timeout=10)
        response.raise_for_status()
    except requests.RequestException:
        return None
    if not response.headers.get("content-type", "").startswith("image/"):
        return None
    return response.content


def album_for(settings: Settings, session: Session, job: DownloadJob):
    if job.kind != "music":
        # Each show or book is its own record; episodes/chapters land inside it.
        name = job.album or job.title or job.kind.title()
    else:
        name = job.album or ("YouTube downloads" if job.direct_url else f"{job.title} (Single)")
    artist = job.album_artist or job.artist
    key = job.album_external_id
    if job.variant == "8d":
        name, key = f"{name} (8D)", f"{key}:8d" if key else ""
    album = find_or_create_album(session, name, artist, job.year, key)
    if album.kind != job.kind and job.kind != "music":
        album.kind = job.kind
    if not album.cover_path:
        art = fetch_art(job.artwork_url)
        if art:
            save_cover(settings, album, art)
    return album


def save_track(settings: Settings, session: Session, job: DownloadJob, path: Path, info: dict) -> Track:
    album = album_for(settings, session, job)
    duration = write_basic_tags(path, job.title, job.artist, album.title) or job.duration or info.get("duration")
    target = unique_path(settings.media_root / "tracks", safe_name(f"{job.artist} - {job.title}"), path.suffix)
    shutil.move(str(path), target)
    track = Track(
        album_id=album.id, title=job.title[:200] or "Untitled", artist=job.artist[:200], duration=duration,
        file_path=to_stored(settings, target), is_8d=job.variant == "8d",
        track_number=job.track_number or next_track_number(session, album),
        source="download", source_url=job.matched_url[:500], external_id=job.external_id,
        kind=job.kind,
    )
    session.add(track)
    session.flush()
    return track


def _file_into_playlist(session: Session, job: DownloadJob, track: Track) -> None:
    if not job.playlist_id:
        return
    playlist = session.get(Playlist, job.playlist_id)
    if playlist:
        add_to_playlist(session, playlist, track)
