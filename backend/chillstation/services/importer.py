"""Bring a playlist or album across from another service.

No streaming credentials: we read what a public link exposes (or a list the listener
pastes), resolve it to a track list, and queue each one as an ordinary download. Spotify,
Apple Music and Deezer links go through the catalog resolver; Anghami and anything else
fall back to a pasted "Artist - Title" list, which always works.
"""
from __future__ import annotations

import re
from urllib.parse import urlparse

import requests

from . import catalog

UA = {"User-Agent": "Mozilla/5.0 (ChillStation import)"}
TIMEOUT = 20


class ImportError(Exception):
    pass


def _song(title: str, artist: str = "", album: str = "", artwork: str = "",
          duration: float | None = None, key: str = "", source: str = "") -> dict:
    return {"key": key, "source": source, "title": title.strip(), "artist": artist.strip(),
            "album": album.strip(), "album_artist": artist.strip(), "album_id": "", "artwork": artwork,
            "artwork_small": artwork, "duration": duration, "track_number": 0, "year": None,
            "preview": "", "explicit": False}


def from_text(text: str) -> dict:
    """Parse a pasted list: one song per line, "Artist - Title" (or just a title)."""
    tracks = []
    for raw in text.splitlines():
        line = raw.strip().lstrip("0123456789.)-• \t").strip()
        if not line or len(line) < 2:
            continue
        # Strip a trailing " - Album" or duration; split artist from title on the first dash.
        parts = re.split(r"\s[-–—]\s", line, maxsplit=1)
        if len(parts) == 2:
            artist, title = parts[0], parts[1]
        else:
            artist, title = "", line
        # "Artist, Title" when there's a comma and no dash split.
        if not artist and "," in title and title.count(",") == 1:
            left, right = (p.strip() for p in title.split(","))
            if left and right:
                artist, title = left, right
        tracks.append(_song(title=title, artist=artist))
        if len(tracks) >= 500:
            break
    if not tracks:
        raise ImportError("No songs found. Paste one song per line, like 'Artist - Title'.")
    return {"name": "Imported songs", "source": "list", "artwork": "", "tracks": tracks}


def _deezer_playlist(playlist_id: str) -> dict:
    data = catalog._get_json(f"https://api.deezer.com/playlist/{playlist_id}")
    if not data or "error" in data:
        raise ImportError("That Deezer playlist couldn't be read.")
    tracks = [_song(title=t.get("title", ""), artist=(t.get("artist") or {}).get("name", ""),
                    album=(t.get("album") or {}).get("title", ""),
                    artwork=(t.get("album") or {}).get("cover_xl", ""),
                    duration=t.get("duration"), key=f"deezer:{t.get('id')}", source="deezer")
              for t in (data.get("tracks") or {}).get("data", []) if t.get("title")]
    return {"name": data.get("title", "Deezer playlist"), "source": "deezer",
            "artwork": data.get("picture_xl", ""), "tracks": tracks}


def _anghami(url: str) -> dict:
    """Anghami has no public API; read what the share page embeds, best effort."""
    try:
        html = requests.get(url, headers=UA, timeout=TIMEOUT).text
    except requests.RequestException as exc:
        raise ImportError(f"Couldn't reach Anghami: {exc}") from exc
    name = ""
    title_match = re.search(r'<meta property="og:title" content="([^"]+)"', html)
    if title_match:
        name = title_match.group(1)
    tracks = []
    jsonld = r'"MusicRecording"[^}]*?"name"\s*:\s*"([^"]+)"[^}]*?"byArtist"[^}]*?"name"\s*:\s*"([^"]+)"'
    for block in re.findall(jsonld, html):
        tracks.append(_song(title=block[0], artist=block[1], source="anghami"))
    if not tracks:
        for item in re.findall(r'"title"\s*:\s*"([^"]{2,120})"\s*,\s*"artist"\s*:\s*"([^"]{1,120})"', html):
            tracks.append(_song(title=item[0], artist=item[1], source="anghami"))
    if not tracks:
        raise ImportError("Anghami didn't expose this playlist's songs. Open it in Anghami, copy the "
                          "track list, and paste it here as 'Artist - Title' lines instead.")
    return {"name": name or "Anghami playlist", "source": "anghami", "artwork": "", "tracks": tracks[:500]}


def resolve(url: str) -> dict:
    """A pasted link -> {name, source, artwork, tracks[]}. Raises ImportError with a clear message."""
    url = url.strip()
    host = (urlparse(url).hostname or "").lower()

    if "anghami.com" in host:
        return _anghami(url)
    if "deezer.com" in host:
        parts = [p for p in urlparse(url).path.split("/") if p]
        if "playlist" in parts:
            ids = [p for p in parts if p.isdigit()]
            if ids:
                return _deezer_playlist(ids[-1])

    try:
        result = catalog.resolve_link(url)
    except catalog.CatalogError as exc:
        raise ImportError(str(exc)) from exc
    if result.get("type") == "youtube":
        raise ImportError("Paste a Spotify, Apple Music, Deezer or Anghami album or playlist link. "
                          "A single YouTube video can be downloaded from Search instead.")
    tracks = [_song(title=t.get("title", ""), artist=t.get("artist", ""), album=t.get("album", ""),
                    artwork=t.get("artwork", ""), duration=t.get("duration"),
                    key=t.get("key", ""), source=t.get("source", ""))
              for t in result.get("tracks", []) if t.get("title")]
    if not tracks:
        raise ImportError("That link didn't contain any songs we could read.")
    return {"name": result.get("name") or "Imported playlist", "source": tracks[0]["source"] or "link",
            "artwork": result.get("artwork", ""), "tracks": tracks}
