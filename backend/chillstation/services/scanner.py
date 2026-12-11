"""Import music you already have: a folder scanned in place, or uploaded files."""
from __future__ import annotations

import logging
import os
import shutil
import threading
from collections.abc import Callable, Iterable
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from ..config import Settings
from ..db import utcnow
from ..models import LibraryFolder, Track
from .library_ops import (
    AUDIO_EXTENSIONS,
    find_or_create_album,
    next_track_number,
    read_tags,
    safe_name,
    save_cover,
    to_stored,
    unique_path,
)

log = logging.getLogger(__name__)


def audio_files(folder: Path) -> Iterable[Path]:
    for root, dirs, files in os.walk(folder):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        for name in files:
            path = Path(root) / name
            if path.suffix.lower() in AUDIO_EXTENSIONS:
                yield path


def import_file(settings: Settings, session: Session, path: Path, source: str = "import",
                known: set[str] | None = None) -> Track | None:
    """Add one audio file to the library. Returns None if it's already there."""
    stored = to_stored(settings, path)
    if known is not None:
        if stored in known:
            return None
    elif session.scalar(select(Track.id).where(Track.file_path == stored)):
        return None
    tags = read_tags(path)
    album_title = tags.album or (path.parent.name if source == "import" else "Uploads")
    album = find_or_create_album(session, album_title, tags.album_artist or tags.artist, tags.year)
    if tags.cover and not album.cover_path:
        save_cover(settings, album, tags.cover, tags.cover_ext)
    elif not album.cover_path and source == "import":
        for name in ("cover.jpg", "folder.jpg", "cover.png", "front.jpg", "Folder.jpg", "Cover.jpg"):
            art = path.parent / name
            if art.is_file():
                album.cover_path = str(art.resolve())
                break
    track = Track(
        album_id=album.id, title=tags.title[:200], artist=tags.artist[:200], duration=tags.duration,
        file_path=stored, is_8d="8d" in path.stem.lower(),
        track_number=tags.track_number or next_track_number(session, album), source=source,
    )
    session.add(track)
    session.flush()
    if known is not None:
        known.add(stored)
    return track


def scan_folder(settings: Settings, session: Session, folder: Path,
                on_progress: Callable[[int], None] | None = None) -> dict:
    folder = folder.resolve()
    if not folder.is_dir():
        raise FileNotFoundError(f"{folder} isn't a folder.")
    known = set(session.scalars(select(Track.file_path)))
    albums_before = {t.album_id for t in session.scalars(select(Track))}
    added = skipped = 0
    for path in audio_files(folder):
        try:
            track = import_file(settings, session, path, "import", known)
        except Exception:
            log.warning("Couldn't import %s", path, exc_info=True)
            skipped += 1
            continue
        if track is None:
            skipped += 1
        else:
            added += 1
            if added % 25 == 0:
                session.commit()
                if on_progress:
                    on_progress(added)
    record = session.scalar(select(LibraryFolder).where(LibraryFolder.path == str(folder)))
    if record:
        record.last_scanned = utcnow()
        record.track_count = sum(1 for p in known if p.startswith(str(folder)))
    session.commit()
    albums_after = {t.album_id for t in session.scalars(select(Track))}
    return {"added": added, "skipped": skipped, "albums": len(albums_after - albums_before)}


def save_upload(settings: Settings, session: Session, filename: str, stream) -> Track | None:
    suffix = Path(filename).suffix.lower()
    if suffix not in AUDIO_EXTENSIONS:
        raise ValueError(f"{filename} isn't an audio file ChillStation can play.")
    target = unique_path(settings.media_root / "uploads", safe_name(Path(filename).stem), suffix)
    with open(target, "wb") as out:
        shutil.copyfileobj(stream, out, length=1024 * 1024)
    track = import_file(settings, session, target, "upload")
    session.commit()
    return track


class FolderWatcher:
    """Adds files dropped into watched folders while the app runs (desktop feature)."""

    def __init__(self, settings: Settings, Session: sessionmaker, on_change: Callable[[], None]) -> None:
        self.settings, self.Session, self.on_change = settings, Session, on_change
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def restart(self) -> None:
        self.stop()
        with self.Session() as session:
            paths = [f.path for f in session.scalars(select(LibraryFolder).where(LibraryFolder.watch))
                     if Path(f.path).is_dir()]
        if not paths:
            return
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, args=(paths, self._stop), daemon=True,
                                        name="chill-watch")
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=3)
            self._thread = None

    def _run(self, paths: list[str], stop: threading.Event) -> None:
        try:
            from watchfiles import Change, watch
        except ImportError:
            return
        try:
            for changes in watch(*paths, stop_event=stop, debounce=2000, recursive=True):
                new = [Path(p) for kind, p in changes
                       if kind in (Change.added, Change.modified) and Path(p).suffix.lower() in AUDIO_EXTENSIONS]
                if not new:
                    continue
                with self.Session() as session:
                    added = 0
                    for path in new:
                        if path.is_file():
                            try:
                                added += import_file(self.settings, session, path) is not None
                            except Exception:
                                log.warning("Couldn't import %s", path, exc_info=True)
                    session.commit()
                if added:
                    self.on_change()
        except Exception:
            log.exception("Folder watcher stopped")
