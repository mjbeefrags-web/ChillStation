"""Shared library plumbing: albums, files, covers and tags."""
from __future__ import annotations

import logging
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import Settings
from ..db import utcnow
from ..models import Album, Playlist, PlaylistItem, Track

log = logging.getLogger(__name__)

AUDIO_EXTENSIONS = {".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".wav", ".webm", ".wma", ".alac"}


def safe_name(text: str, limit: int = 90) -> str:
    text = unicodedata.normalize("NFKC", text or "").strip()
    text = re.sub(r"[^\w\-. ()&]+", "", text).strip(" .")
    return re.sub(r"\s+", "_", text)[:limit] or "untitled"


def unique_path(folder: Path, stem: str, suffix: str) -> Path:
    candidate = folder / f"{stem}{suffix}"
    n = 2
    while candidate.exists():
        candidate = folder / f"{stem}_{n}{suffix}"
        n += 1
    return candidate


def resolve(settings: Settings, stored: str) -> Path:
    """Absolute path for a stored file path (absolute, or relative to the media folder)."""
    path = Path(stored)
    return path if path.is_absolute() else settings.media_root / path


def to_stored(settings: Settings, path: Path) -> str:
    """Store media-folder files relatively, so the library survives moving the data folder."""
    try:
        return path.resolve().relative_to(settings.media_root).as_posix()
    except ValueError:
        return str(path.resolve())


def find_or_create_album(session: Session, title: str, artist: str = "", year: int | None = None,
                         external_id: str = "") -> Album:
    album = None
    if external_id:
        album = session.scalar(select(Album).where(Album.external_id == external_id))
    if album is None:
        album = session.scalar(select(Album).where(func.lower(Album.title) == title.lower(),
                                                  func.lower(Album.artist) == (artist or "").lower()))
    if album is None and artist:
        album = session.scalar(select(Album).where(func.lower(Album.title) == title.lower(), Album.artist == ""))
    if album is None and not artist:  # no artist known: any album with this title will do
        album = session.scalar(select(Album).where(func.lower(Album.title) == title.lower()).order_by(Album.id))
    if album is None:
        album = Album(title=title[:200], artist=(artist or "")[:200], year=year, external_id=external_id)
        session.add(album)
        session.flush()
        return album
    if not album.artist and artist:
        album.artist = artist[:200]
    if not album.external_id and external_id:
        album.external_id = external_id
    if not album.year and year:
        album.year = year
    return album


def save_cover(settings: Settings, album: Album, data: bytes, ext: str = ".jpg") -> None:
    if not data or album.cover_path:
        return
    target = unique_path(settings.media_root / "covers", safe_name(f"{album.artist}_{album.title}", 80), ext)
    target.write_bytes(data)
    album.cover_path = to_stored(settings, target)


def next_track_number(session: Session, album: Album) -> int:
    current = session.scalar(select(func.max(Track.track_number)).where(Track.album_id == album.id))
    return (current or 0) + 1


def add_to_playlist(session: Session, playlist: Playlist, track: Track) -> bool:
    exists = session.scalar(select(PlaylistItem.id).where(PlaylistItem.playlist_id == playlist.id,
                                                          PlaylistItem.track_id == track.id))
    if exists:
        return False
    position = session.scalar(select(func.max(PlaylistItem.position)).where(
        PlaylistItem.playlist_id == playlist.id)) or 0
    session.add(PlaylistItem(playlist_id=playlist.id, track_id=track.id, position=position + 1))
    playlist.updated_at = utcnow()
    return True


@dataclass
class Tags:
    title: str = ""
    artist: str = ""
    album: str = ""
    album_artist: str = ""
    track_number: int = 0
    year: int | None = None
    duration: float | None = None
    cover: bytes | None = None
    cover_ext: str = ".jpg"


def _first(value) -> str:
    if isinstance(value, list):
        value = value[0] if value else ""
    return str(value or "").strip()


def read_tags(path: Path) -> Tags:
    """Title, artist, album, number, year, length and embedded artwork, whatever the format."""
    tags = Tags()
    try:
        import mutagen
        easy = mutagen.File(path, easy=True)
        full = mutagen.File(path)
    except Exception:
        log.debug("Unreadable tags in %s", path, exc_info=True)
        return tags
    if easy is not None:
        tags.duration = getattr(easy.info, "length", None)
        get = (lambda k: _first(easy.get(k))) if hasattr(easy, "get") else (lambda k: "")
        tags.title, tags.artist, tags.album = get("title"), get("artist"), get("album")
        tags.album_artist = get("albumartist")
        number = re.match(r"\d+", get("tracknumber"))
        tags.track_number = int(number.group()) if number else 0
        year = re.match(r"\d{4}", get("date") or get("originaldate"))
        tags.year = int(year.group()) if year else None
    if full is not None:
        try:
            if hasattr(full, "pictures") and full.pictures:  # FLAC, Ogg
                tags.cover = full.pictures[0].data
                tags.cover_ext = ".png" if full.pictures[0].mime == "image/png" else ".jpg"
            elif full.tags is not None and "covr" in full.tags:  # MP4/M4A
                cover = full.tags["covr"][0]
                tags.cover = bytes(cover)
                tags.cover_ext = ".png" if getattr(cover, "imageformat", 0) == 14 else ".jpg"
            elif full.tags is not None:  # ID3
                for key in full.tags.keys():
                    if key.startswith("APIC"):
                        frame = full.tags[key]
                        tags.cover = frame.data
                        tags.cover_ext = ".png" if frame.mime == "image/png" else ".jpg"
                        break
        except Exception:
            log.debug("No readable artwork in %s", path, exc_info=True)
    if not tags.title:
        stem = path.stem.replace("_", " ").strip()
        number = re.match(r"^(\d{1,3})(?:\s*[-.]\s*|\s+)(.+)$", stem)  # "01 - Song", "01. Song"
        if number:
            tags.track_number = tags.track_number or int(number.group(1))
            stem = number.group(2).strip()
        if " - " in stem and not tags.artist:
            tags.artist, tags.title = (part.strip() for part in stem.split(" - ", 1))
        else:
            tags.title = stem
    return tags


def write_basic_tags(path: Path, title: str, artist: str, album: str) -> float | None:
    """Tag a downloaded file and return its length. Tags are a nicety; failures are ignored."""
    try:
        import mutagen
        audio = mutagen.File(path, easy=True)
    except Exception:
        return None
    if audio is None:
        return None
    length = getattr(audio.info, "length", None)
    try:
        audio["title"], audio["artist"], audio["album"] = title, artist, album
        audio.save()
    except Exception:
        pass  # DASH m4a without ffmpeg can refuse tags
    return length
