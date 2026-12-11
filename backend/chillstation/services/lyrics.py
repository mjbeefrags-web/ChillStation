"""Synced lyrics from LRCLIB (lrclib.net), a free and open lyrics database."""
from __future__ import annotations

import requests

from ..models import Track
from . import catalog


class LyricsUnavailable(Exception):
    pass


@catalog.ttl_cache(86400, maxsize=512)
def _fetch(title: str, artist: str, album: str, duration: int) -> dict:
    params = {"track_name": title, "artist_name": artist}
    if album:
        params["album_name"] = album
    if duration:
        params["duration"] = duration
    try:
        response = requests.get("https://lrclib.net/api/get", params=params, headers=catalog.UA, timeout=8)
        if response.status_code == 404:
            response = requests.get("https://lrclib.net/api/search",
                                    params={"track_name": title, "artist_name": artist},
                                    headers=catalog.UA, timeout=8)
            hits = response.json() if response.ok else []
            data = hits[0] if hits else {}
        else:
            data = response.json() if response.ok else {}
    except (requests.RequestException, ValueError) as exc:
        raise LyricsUnavailable("The lyrics service didn't respond.") from exc
    return {
        "synced": data.get("syncedLyrics") or "",
        "plain": data.get("plainLyrics") or "",
        "instrumental": bool(data.get("instrumental")),
    }


def for_track(track: Track) -> dict:
    album = track.album.title if track.album else ""
    if album.endswith(("(Single)", "downloads", "Uploads")):
        album = ""
    album = album.removesuffix(" (8D)")
    return _fetch(track.title, track.display_artist, album, round(track.duration or 0))
