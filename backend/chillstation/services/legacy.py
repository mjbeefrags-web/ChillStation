"""Bring a library over from the old Django version (db.sqlite3 + media/).

Files stay where they are; the new library points at them.
"""
from __future__ import annotations

import sqlite3
from datetime import datetime
from pathlib import Path

from sqlalchemy.orm import Session

from ..models import Album, Playlist, PlaylistItem, Track


def _rows(conn: sqlite3.Connection, table: str) -> list[sqlite3.Row]:
    exists = conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
    return conn.execute(f'SELECT * FROM "{table}"').fetchall() if exists else []


def _when(value) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "").split("+")[0])
    except ValueError:
        return None


def import_django(session: Session, db_path: Path, media_dir: Path) -> dict:
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    media_dir = media_dir.resolve()
    album_ids: dict[int, int] = {}
    track_ids: dict[int, int] = {}
    stats = {"albums": 0, "tracks": 0, "missing": 0, "playlists": 0}

    for row in _rows(conn, "radio_album"):
        if row["name"].strip().lower() == "liked songs":
            continue  # became the "liked" flag
        keys = row.keys()
        cover = media_dir / row["cover"] if row["cover"] else None
        album = Album(
            title=row["name"][:200], artist=(row["artist"] if "artist" in keys else "") or "",
            year=row["year"] if "year" in keys else None,
            external_id=(row["external_id"] if "external_id" in keys else "") or "",
            cover_path=str(cover) if cover and cover.is_file() else "",
            created_at=_when(row["created_at"]) or datetime.now(),
        )
        session.add(album)
        session.flush()
        album_ids[row["id"]] = album.id
        stats["albums"] += 1

    liked_album = {r["id"] for r in _rows(conn, "radio_album") if r["name"].strip().lower() == "liked songs"}
    fallback: Album | None = None
    for row in _rows(conn, "radio_track"):
        keys = row.keys()
        path = media_dir / row["file"] if row["file"] else None
        if not path or not path.is_file():
            stats["missing"] += 1
            continue
        album_id = album_ids.get(row["album_id"])
        if album_id is None:  # songs that only lived in the old "Liked songs" album
            if fallback is None:
                fallback = Album(title="Liked songs (imported)", artist="")
                session.add(fallback)
                session.flush()
            album_id = fallback.id
        liked = bool(row["liked"]) if "liked" in keys else False
        track = Track(
            album_id=album_id, title=row["title"][:200], artist=(row["artist"] if "artist" in keys else "") or "",
            duration=row["duration"] if "duration" in keys else None, file_path=str(path.resolve()),
            is_8d=bool(row["is_8d"]), track_number=row["order"] or 0,
            liked=liked or row["album_id"] in liked_album,
            liked_at=_when(row["liked_at"]) if "liked_at" in keys else None,
            play_count=(row["play_count"] if "play_count" in keys else 0) or 0,
            last_played=_when(row["last_played"]) if "last_played" in keys else None,
            source="download" if "source" in keys and row["source"] == "youtube" else "import",
            source_url=(row["source_url"] if "source_url" in keys else "") or "",
            external_id=(row["external_id"] if "external_id" in keys else "") or "",
        )
        session.add(track)
        session.flush()
        track_ids[row["id"]] = track.id
        stats["tracks"] += 1

    playlist_ids: dict[int, int] = {}
    for row in _rows(conn, "radio_playlist"):
        playlist = Playlist(name=row["name"][:120], description=row["description"] or "")
        session.add(playlist)
        session.flush()
        playlist_ids[row["id"]] = playlist.id
        stats["playlists"] += 1
    for row in _rows(conn, "radio_playlistitem"):
        if row["playlist_id"] in playlist_ids and row["track_id"] in track_ids:
            session.add(PlaylistItem(playlist_id=playlist_ids[row["playlist_id"]],
                                     track_id=track_ids[row["track_id"]], position=row["position"]))
    session.commit()
    conn.close()
    return stats
