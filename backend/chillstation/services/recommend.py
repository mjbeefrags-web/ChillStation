"""A free, local music recommender.

Everything here runs on the self-hosted box with no paid services and no API
keys. It learns from two things you already have on disk: the play history
(`plays`) and the library itself. From those it works out which artists you keep
returning to, what you like, and what you have not heard in a while, then:

* recommends library songs you would enjoy right now (``recommend_songs``),
* builds "Because you listened to …" mixes (``mixes``),
* extends a queue that has run dry into artist radio (``radio`` / ``next_up``),
* and surfaces brand-new songs you do not own yet (``discover``), reusing the
  public catalog search filtered to things outside your library.

The model is deliberately simple and explainable: a recency-decayed affinity per
artist and album, nudged by likes and play counts. No training, no external
call for the core — only ``discover`` touches the network.
"""
from __future__ import annotations

import random
import re
from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import present
from ..db import utcnow
from ..models import Album, Play, Track
from . import catalog

# How fast an old play stops counting: a listen 30 days ago is worth half of one today.
HALF_LIFE_DAYS = 30.0
# Songs heard in the last few days are pushed down so recommendations feel fresh.
RECENT_PENALTY_DAYS = 3.0


@dataclass
class Taste:
    """A snapshot of what the listener gravitates toward, derived from history."""

    artist: dict[str, float]
    album: dict[int, float]
    plays: int

    def top_artists(self, n: int) -> list[str]:
        return [a for a, _ in sorted(self.artist.items(), key=lambda kv: kv[1], reverse=True)[:n]]

    @property
    def has_signal(self) -> bool:
        return bool(self.artist)


def _decay(age_days: float) -> float:
    return 0.5 ** (max(0.0, age_days) / HALF_LIFE_DAYS)


def _artist_of(track: Track) -> str:
    return (track.artist or (track.album.artist if track.album else "") or "Unknown").strip()


def build_taste(session: Session) -> Taste:
    """Weigh every artist and album by recency-decayed listens, likes and replays."""
    now = utcnow()
    artist: dict[str, float] = defaultdict(float)
    album: dict[int, float] = defaultdict(float)

    rows = session.execute(
        select(Play.played_at, Play.seconds, Track.album_id, Track.artist, Album.artist)
        .join(Track, Track.id == Play.track_id)
        .join(Album, Album.id == Track.album_id)
        .where(Track.kind == "music")
    ).all()
    plays = 0
    for played_at, seconds, album_id, track_artist, album_artist in rows:
        plays += 1
        age = (now - played_at).total_seconds() / 86400
        engagement = 1.0 + min(1.0, (seconds or 0) / 180.0)  # a longer listen is a stronger vote
        weight = _decay(age) * engagement
        name = (track_artist or album_artist or "Unknown").strip()
        artist[name] += weight
        album[album_id] += weight

    # Likes and play counts are a weaker, timeless signal, so a library with no
    # recorded plays yet still produces sensible taste.
    owned = session.execute(
        select(Track.artist, Album.artist, Track.album_id, Track.play_count, Track.liked)
        .join(Album, Album.id == Track.album_id)
        .where(Track.kind == "music", Track.file_path != "")
    ).all()
    for track_artist, album_artist, album_id, play_count, is_liked in owned:
        bonus = (0.6 if is_liked else 0.0) + min(2.0, (play_count or 0) * 0.15)
        if not bonus:
            continue
        name = (track_artist or album_artist or "Unknown").strip()
        artist[name] += bonus
        album[album_id] += bonus * 0.5

    return Taste(artist=dict(artist), album=dict(album), plays=plays)


def _library(session: Session) -> list[Track]:
    return list(session.scalars(present.playable("music")).all())


def recommend_songs(
    session: Session, limit: int = 30, exclude_ids: set[int] | None = None, taste: Taste | None = None
) -> list[Track]:
    """Library songs the listener would enjoy now: high artist affinity, not worn out."""
    taste = taste or build_taste(session)
    exclude = set(exclude_ids or ())
    now = utcnow()

    scored: list[tuple[float, Track]] = []
    for t in _library(session):
        if t.id in exclude:
            continue
        name = _artist_of(t)
        score = taste.artist.get(name, 0.0) + taste.album.get(t.album_id, 0.0) * 0.4
        if t.liked:
            score += 0.5
        if t.last_played:
            age = (now - t.last_played).total_seconds() / 86400
            if age < RECENT_PENALTY_DAYS:
                score -= (RECENT_PENALTY_DAYS - age) * 0.8
        # A little newness so a cold library (no plays, no likes) still orders well,
        # and a little noise so the shelf is not identical every refresh.
        if (now - t.created_at).total_seconds() / 86400 < 30:
            score += 0.15
        score += random.random() * 0.3
        scored.append((score, t))

    scored.sort(key=lambda s: s[0], reverse=True)
    return [t for _, t in scored[:limit]]


def radio(session: Session, seed_track_id: int, limit: int = 40, taste: Taste | None = None) -> list[Track]:
    """Songs that go with a seed: same artist first, then the wider taste, then the album."""
    seed = session.get(Track, seed_track_id)
    if not seed:
        return recommend_songs(session, limit, taste=taste)
    taste = taste or build_taste(session)
    seed_artist = _artist_of(seed).lower()

    scored: list[tuple[float, Track]] = []
    for t in _library(session):
        if t.id == seed_track_id:
            continue
        name = _artist_of(t)
        score = taste.artist.get(name, 0.0) * 0.3
        if seed_artist and name.lower() == seed_artist:
            score += 3.0
        if t.album_id == seed.album_id:
            score += 1.0
        if t.liked:
            score += 0.3
        score += random.random()
        scored.append((score, t))

    scored.sort(key=lambda s: s[0], reverse=True)
    return [t for _, t in scored[:limit]]


def next_up(session: Session, seed_track_id: int | None, limit: int = 25) -> list[Track]:
    """What to play when the queue empties: radio off the current song, or plain picks."""
    taste = build_taste(session)
    exclude = {seed_track_id} if seed_track_id else None
    if seed_track_id:
        return radio(session, seed_track_id, limit, taste=taste)
    return recommend_songs(session, limit, exclude_ids=exclude, taste=taste)


def mixes(session: Session, max_mixes: int = 5, per_mix: int = 25) -> list[dict]:
    """"Because you listened to …" lists, one per favourite artist with enough songs."""
    taste = build_taste(session)
    by_artist: dict[str, list[Track]] = defaultdict(list)
    for t in _library(session):
        by_artist[_artist_of(t)].append(t)

    out: list[dict] = []
    for name in taste.top_artists(max_mixes * 3):
        if name.strip().lower() in ("", "unknown"):
            continue
        pool = by_artist.get(name) or []
        if len(pool) < 3:
            continue
        random.shuffle(pool)
        picked = pool[:per_mix]
        art: list[str] = []
        for t in picked:
            cover = present.cover_url(t.album)
            if cover and cover not in art:
                art.append(cover)
            if len(art) == 4:
                break
        out.append({
            "id": f"artist-{re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-') or 'mix'}",
            "title": name,
            "subtitle": f"Because you listened to {name}",
            "art": art,
            "tracks": picked,
        })
        if len(out) >= max_mixes:
            break
    return out


def _owned_keys(session: Session) -> set[str]:
    return set(session.scalars(select(Track.external_id).where(Track.external_id != "", Track.file_path != "")))


def discover(session: Session, limit: int = 24) -> list[dict]:
    """Brand-new songs you do not own, from the artists you love. Best-effort over the network."""
    taste = build_taste(session)
    terms = [a for a in taste.top_artists(8) if a.strip().lower() not in ("", "unknown")][:5]
    if not terms:
        return []
    owned = _owned_keys(session)
    out: list[dict] = []
    seen: set[tuple[str, str]] = set()

    for term in terms:
        try:
            songs = catalog.search(term)["songs"]
        except catalog.CatalogError:
            continue
        for song in songs:
            if song.get("key") in owned:
                continue
            sig = (song.get("title", "").lower().strip(), song.get("artist", "").lower().strip())
            if not sig[0] or sig in seen:
                continue
            seen.add(sig)
            song["owned"] = False
            out.append(song)
            if len(out) >= limit:
                return out
    return out
