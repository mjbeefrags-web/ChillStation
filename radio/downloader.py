"""Background downloads: find a song on YouTube, save the audio, file it in the library.

Downloaded audio is for personal listening. Respect the law where you live and
the terms of the sites you download from.
"""
import logging
import re
import shutil
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path
from urllib.parse import urlparse

import requests
from django.core.files import File
from django.core.files.base import ContentFile
from django.db import close_old_connections, transaction
from django.db.models import Max
from django.utils import timezone
from django.utils.text import get_valid_filename

from . import catalog
from .models import Album, DownloadJob, PlaylistItem, Track

log = logging.getLogger(__name__)

_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="chill-dl")
_process_started = timezone.now()
_recovered = False
_recover_lock = threading.Lock()

ART_HOSTS = ("mzstatic.com", "dzcdn.net", "scdn.co", "spotifycdn.com", "ytimg.com")
# Words that usually mean "not the studio recording"
VARIANT_WORDS = ("live", "remix", "cover", "8d", "slowed", "reverb", "sped", "nightcore",
                 "karaoke", "instrumental", "acoustic", "bass boosted", "1 hour", "reaction")


class DownloadError(Exception):
    pass


# ------------------------------------------------------------------ queueing

SONG_FIELDS = ("title", "artist", "album", "album_artist", "album_id", "artwork",
               "duration", "track_number", "year", "key")


def clean_song(song):
    """Normalise a catalog song dict (from the browser or the catalog module)."""
    song = {k: song.get(k) for k in SONG_FIELDS}
    for name in ("title", "artist", "album", "album_artist", "album_id", "artwork", "key"):
        song[name] = str(song[name] or "")[:500 if name == "artwork" else 200]
    try:
        song["duration"] = float(song["duration"]) if song["duration"] else None
    except (TypeError, ValueError):
        song["duration"] = None
    for name in ("track_number", "year"):
        try:
            song[name] = int(song[name]) if song[name] else None
        except (TypeError, ValueError):
            song[name] = None
    return song


def job_from_song(song, playlist=None, variant="original"):
    """An unsaved DownloadJob for one catalog song."""
    song = clean_song(song if isinstance(song, dict) else {})
    return DownloadJob(
        title=song["title"], artist=song["artist"], album_name=song["album"],
        album_artist=song["album_artist"], album_external_id=song["album_id"],
        artwork_url=song["artwork"] if song["artwork"].startswith(("http://", "https://")) else "",
        duration=song["duration"], track_number=song["track_number"] or 0,
        year=song["year"], external_id=song["key"], playlist=playlist,
        variant="8d" if variant == "8d" else "original",
    )


def recover_stale_jobs():
    """Jobs left mid-flight by a server restart can't resume: mark them failed."""
    global _recovered
    with _recover_lock:
        if _recovered:
            return
        _recovered = True
        # Only jobs untouched since before this server process started; anything
        # queued or retried since then belongs to this process's worker pool.
        DownloadJob.objects.filter(status__in=DownloadJob.ACTIVE, updated_at__lt=_process_started).update(
            status=DownloadJob.ERROR, message="Stopped when the server restarted. Retry to download it.")


def enqueue(job):
    _pool.submit(_run, job.pk)


def _run(job_id):
    close_old_connections()
    job = DownloadJob.objects.get(pk=job_id)
    try:
        _process(job)
    except DownloadError as exc:
        _update(job, status=DownloadJob.ERROR, message=str(exc)[:300])
    except Exception as exc:  # keep the worker alive whatever yt-dlp throws
        log.exception("Download %s failed", job_id)
        _update(job, status=DownloadJob.ERROR, message=f"Download failed: {str(exc)[:240]}")
    finally:
        close_old_connections()


def _update(job, **fields):
    for name, value in fields.items():
        setattr(job, name, value)
    job.save(update_fields=[*fields.keys(), "updated_at"])


# ------------------------------------------------------------------ pipeline

def _process(job):
    existing = _existing_track(job)
    if existing:
        _file_into_playlist(job, existing)
        _update(job, status=DownloadJob.DONE, progress=1, track=existing,
                message="Already in your library")
        return

    _update(job, status=DownloadJob.SEARCHING, progress=0, message="Finding the best match")
    if job.direct_url:
        video = {"url": job.direct_url, "title": "", "channel": ""}
    else:
        if not job.album_name:
            _enrich_from_catalog(job)
        video = _find_on_youtube(job)
    _update(job, matched_url=video["url"][:500], matched_title=(video.get("title") or "")[:300])

    workdir = Path(tempfile.mkdtemp(prefix="chill-"))
    try:
        info, path = _download_audio(job, video["url"], workdir)
        if job.direct_url:
            _fill_from_video(job, info)
            if not job.album_name:
                _enrich_from_catalog(job)
        _update(job, status=DownloadJob.SAVING, progress=1, message="Adding to your library")
        track = _save_track(job, path, info)
    finally:
        shutil.rmtree(workdir, ignore_errors=True)

    _file_into_playlist(job, track)
    where = job.playlist.name if job.playlist else track.album.name
    _update(job, status=DownloadJob.DONE, track=track, message=f"Saved to {where}")


def _existing_track(job):
    qs = Track.objects.exclude(file="").exclude(file__isnull=True)
    if job.external_id:
        hit = qs.filter(external_id=job.external_id).first()
        if hit:
            return hit
    if job.title and job.artist and not job.direct_url:
        return qs.filter(title__iexact=job.title, artist__iexact=job.artist,
                         is_8d=(job.variant == "8d")).first()
    return None


def _enrich_from_catalog(job):
    """Spotify playlists and YouTube links don't carry album details; borrow them from Apple."""
    if not job.title:
        return
    try:
        hits = catalog.apple_search(f"{job.artist} {job.title}".strip(), limit=8)
    except catalog.CatalogError:
        return
    want_title = catalog._norm(job.title)
    want_artist = catalog._norm(job.artist.split(",")[0])
    for hit in hits:
        if catalog._norm(hit["title"]) == want_title and (
                not want_artist or want_artist in catalog._norm(hit["artist"])):
            job.album_name = hit["album"]
            job.album_artist = hit["album_artist"]
            job.album_external_id = hit["album_id"]
            job.artwork_url = job.artwork_url or hit["artwork"]
            job.track_number = job.track_number or hit["track_number"]
            job.year = job.year or hit["year"]
            job.duration = job.duration or hit["duration"]
            job.artist = job.artist or hit["artist"]
            job.save()
            return


def _ydl(extra=None):
    from yt_dlp import YoutubeDL

    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "js_runtimes": {"deno": {}, "node": {}},
        "socket_timeout": 20,
    }
    opts.update(extra or {})
    return YoutubeDL(opts)


def _score(entry, job):
    title = (entry.get("title") or "").lower()
    channel = (entry.get("channel") or entry.get("uploader") or "").lower()
    wanted = f"{job.artist} {job.title}".lower()
    score = SequenceMatcher(None, catalog._norm(title), catalog._norm(wanted)).ratio()

    song_words = catalog._norm(job.title).split()
    if song_words and all(w in catalog._norm(title) for w in song_words):
        score += 0.6

    artist = catalog._norm(job.artist.split(",")[0])
    if artist and (artist in catalog._norm(channel) or artist in catalog._norm(title)):
        score += 0.4
    if channel.endswith(" - topic"):
        score += 0.6 if job.variant == "original" else 0
    if "official audio" in title:
        score += 0.3

    original = job.title.lower()
    for word in VARIANT_WORDS:
        if job.variant == "8d" and word == "8d":
            continue
        if re.search(rf"\b{re.escape(word)}\b", title) and word not in original:
            score -= 1.2
    if job.variant == "8d":
        score += 1.5 if re.search(r"\b8d\b", title) else -2

    duration = entry.get("duration")
    if job.duration and duration:
        gap = abs(duration - job.duration)
        tolerance = 60 if job.variant == "8d" else 8
        score += 1.0 if gap <= tolerance else -min(gap / 30, 3)
    return score


def _find_on_youtube(job):
    suffix = "8D audio" if job.variant == "8d" else "audio"
    query = f"{job.artist} - {job.title} {suffix}".strip(" -")
    try:
        with _ydl({"extract_flat": "in_playlist", "skip_download": True}) as ydl:
            info = ydl.extract_info(f"ytsearch10:{query}", download=False)
    except Exception as exc:
        raise DownloadError(f"YouTube search failed: {str(exc)[:200]}") from exc

    entries = [e for e in (info or {}).get("entries") or [] if e and e.get("id")]
    if not entries:
        raise DownloadError("No match found on YouTube. Try pasting a YouTube link instead.")
    best = max(entries, key=lambda e: _score(e, job))
    if _score(best, job) < 0.4:
        raise DownloadError("No close match found on YouTube. Try pasting a YouTube link instead.")
    return {
        "url": best.get("url") if str(best.get("url", "")).startswith("http")
        else f"https://www.youtube.com/watch?v={best['id']}",
        "title": best.get("title", ""),
        "channel": best.get("channel", ""),
    }


def _download_audio(job, url, workdir):
    last_write = [0.0]

    def hook(status):
        if status.get("status") != "downloading":
            return
        now = time.monotonic()
        if now - last_write[0] < 0.5:
            return
        last_write[0] = now
        total = status.get("total_bytes") or status.get("total_bytes_estimate") or 0
        done = status.get("downloaded_bytes") or 0
        progress = min(done / total, 0.99) if total else 0
        DownloadJob.objects.filter(pk=job.pk).update(
            status=DownloadJob.DOWNLOADING, progress=progress, message="Downloading",
            updated_at=timezone.now())

    _update(job, status=DownloadJob.DOWNLOADING, progress=0, message="Downloading")
    opts = {
        "format": "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best",
        "outtmpl": str(workdir / "%(id)s.%(ext)s"),
        "progress_hooks": [hook],
    }
    if shutil.which("ffmpeg"):
        opts["postprocessors"] = [{"key": "FFmpegExtractAudio", "preferredcodec": "m4a"}]
    info = None
    for attempt in range(2):
        try:
            with _ydl(opts) as ydl:
                info = ydl.extract_info(url, download=True)
            break
        except Exception as exc:
            # YouTube sometimes answers 403 for one stream URL; a fresh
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
    return info or {}, max(files, key=lambda p: p.stat().st_size)


def _fill_from_video(job, info):
    title = info.get("track") or info.get("title") or "Untitled"
    artist = info.get("artist") or info.get("creator") or ""
    if not artist and " - " in title:
        artist, title = [part.strip() for part in title.split(" - ", 1)]
    title = re.sub(r"\s*[\(\[][^)\]]*(official|video|audio|lyric|visualizer|hd|4k)[^)\]]*[\)\]]",
                   "", title, flags=re.I).strip() or title
    job.title = job.title or title[:200]
    job.artist = job.artist or (artist or info.get("uploader") or "").replace(" - Topic", "")[:200]
    job.duration = job.duration or info.get("duration")
    if not job.artwork_url:
        job.artwork_url = info.get("thumbnail") or ""
    if info.get("album"):
        job.album_name = info["album"][:200]
        job.album_artist = job.artist
    job.save()


def _fetch_art(url):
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


def _album_for(job):
    name = job.album_name
    artist = job.album_artist or job.artist
    if not name:
        name = "YouTube downloads" if job.direct_url else f"{job.title} (Single)"
    if job.variant == "8d":
        name = f"{name} (8D)"
        album_key = f"{job.album_external_id}:8d" if job.album_external_id else ""
    else:
        album_key = job.album_external_id

    album = None
    if album_key:
        album = Album.objects.filter(external_id=album_key).first()
    if not album:
        album = (Album.objects.filter(name__iexact=name, artist__iexact=artist).first()
                 or Album.objects.filter(name__iexact=name, artist="").first())
    if not album:
        album = Album.objects.create(name=name[:200], artist=artist[:200], year=job.year,
                                     external_id=album_key or "")
    else:
        changed = []
        if not album.artist and artist:
            album.artist, changed = artist[:200], changed + ["artist"]
        if not album.external_id and album_key:
            album.external_id, changed = album_key, changed + ["external_id"]
        if not album.year and job.year:
            album.year, changed = job.year, changed + ["year"]
        if changed:
            album.save(update_fields=changed)

    if not album.cover:
        art = _fetch_art(job.artwork_url)
        if art:
            album.cover.save(get_valid_filename(f"{artist}_{name}")[:80] + ".jpg", ContentFile(art))
    return album


def _tag_and_measure(path, job, album):
    try:
        import mutagen
        audio = mutagen.File(path)
    except Exception:
        return None
    if audio is None:
        return None
    length = getattr(audio.info, "length", None)
    try:
        if path.suffix == ".m4a":
            audio["\xa9nam"], audio["\xa9ART"], audio["\xa9alb"] = job.title, job.artist, album.name
            audio.save()
    except Exception:
        pass  # tags are a nicety; DASH m4a without ffmpeg can refuse them
    return length


def _save_track(job, path, info):
    album = _album_for(job)
    duration = _tag_and_measure(path, job, album) or job.duration or info.get("duration")
    order = job.track_number or (album.tracks.aggregate(m=Max("order"))["m"] or 0) + 1
    name = get_valid_filename(f"{job.artist} - {job.title}")[:100] + path.suffix
    with transaction.atomic():
        track = Track(
            album=album,
            title=job.title[:200],
            artist=job.artist[:200],
            duration=duration,
            is_8d=job.variant == "8d",
            order=order,
            source=Track.SOURCE_YOUTUBE,
            source_url=job.matched_url[:500],
            external_id=job.external_id,
        )
        with open(path, "rb") as handle:
            track.file.save(name, File(handle), save=False)
        track.save()
    return track


def _file_into_playlist(job, track):
    if not job.playlist_id:
        return
    playlist = job.playlist
    if playlist.items.filter(track=track).exists():
        return
    position = (playlist.items.aggregate(m=Max("position"))["m"] or 0) + 1
    PlaylistItem.objects.create(playlist=playlist, track=track, position=position)
    playlist.save(update_fields=["updated_at"])
