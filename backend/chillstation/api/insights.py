"""Looking back at what you played: the yearly recap and the taste portrait.

Both read the `plays` history table. Everything here works on a self-hosted box with no
external services; the portrait can optionally use an LLM when CHILL_LLM_API_KEY is set.
"""
from __future__ import annotations

import re
from collections import Counter
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import present
from ..db import utcnow
from ..models import Play, Track
from ..schemas import (
    PortraitOut,
    PortraitTrait,
    RecapArtist,
    RecapOut,
    RecapTrack,
)
from .deps import access, get_db

router = APIRouter(dependencies=[Depends(access)], tags=["insights"])

# Words that carry no feeling, skipped when mining song titles for a listener's "words".
STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "of", "to", "in", "on", "for", "with", "my", "your", "me", "you",
    "i", "im", "is", "it", "its", "be", "we", "they", "this", "that", "feat", "ft", "remix", "version",
    "interlude", "intro", "outro", "pt", "part", "prod", "ii", "iii", "live", "edit", "remaster", "remastered",
    "original", "mix", "deluxe", "bonus", "track", "no", "do", "dont", "got", "get", "all", "up", "down",
    "out", "so", "if", "as", "at", "by", "from", "are", "was", "aint", "gonna", "wanna", "yeah", "oh", "la",
}
# Catalog/filename noise that isn't a feeling or a theme.
FILLER = {"full", "album", "deluxe", "bonus", "disc", "vol", "volume", "official", "audio",
          "video", "lyric", "lyrics", "mix", "radio", "clean", "explicit", "feat", "prod", "side"}
FEELING_WORDS = {
    "love": "love", "lovers": "love", "heart": "love", "kiss": "love", "baby": "love", "girl": "love",
    "lonely": "longing", "alone": "longing", "miss": "longing", "gone": "longing", "goodbye": "longing",
    "cry": "melancholy", "tears": "melancholy", "sad": "melancholy", "blue": "melancholy", "rain": "melancholy",
    "pain": "melancholy", "lost": "melancholy", "sorry": "melancholy", "cold": "melancholy",
    "night": "nocturnal", "midnight": "nocturnal", "moon": "nocturnal", "dark": "nocturnal", "stars": "nocturnal",
    "dream": "dreaming", "dreams": "dreaming", "sky": "dreaming", "fly": "dreaming", "high": "dreaming",
    "fire": "fervor", "burn": "fervor", "wild": "fervor", "run": "fervor", "fight": "fervor", "power": "fervor",
    "god": "searching", "soul": "searching", "life": "searching", "time": "searching", "mind": "searching",
    "money": "hustle", "gold": "hustle", "rich": "hustle", "win": "hustle", "boss": "hustle",
    "home": "belonging", "friend": "belonging", "together": "belonging", "us": "belonging",
    "free": "freedom", "road": "freedom", "drive": "freedom", "away": "freedom", "world": "freedom",
}


def _year_bounds(year: int) -> tuple[datetime, datetime]:
    return datetime(year, 1, 1), datetime(year + 1, 1, 1)


def _available_years(session: Session) -> list[int]:
    years = {p.year for p in session.scalars(select(Play.played_at))}
    return sorted(years, reverse=True)


@router.get("/recap", response_model=RecapOut)
def recap(year: int | None = Query(default=None, ge=1970, le=2100), session: Session = Depends(get_db)):
    available = _available_years(session)
    year = year or (available[0] if available else utcnow().year)
    start, end = _year_bounds(year)

    rows = session.execute(
        select(Play.played_at, Play.seconds, Track)
        .join(Track, Track.id == Play.track_id)
        .where(Play.played_at >= start, Play.played_at < end, Track.file_path != "")
        .options(selectinload(Track.album))
        .order_by(Play.played_at)
    ).all()

    if not rows:
        return RecapOut(year=year, available_years=available, total_plays=0, total_minutes=0,
                        unique_songs=0, unique_artists=0, top_tracks=[], top_artists=[],
                        headline="No listening recorded yet for this year.")

    track_plays: Counter[int] = Counter()
    artist_plays: Counter[str] = Counter()
    day_plays: Counter[str] = Counter()
    hour_plays: Counter[int] = Counter()
    tracks: dict[int, Track] = {}
    seconds_total = 0.0
    for played_at, seconds, track in rows:
        track_plays[track.id] += 1
        tracks[track.id] = track
        artist_plays[track.display_artist or "Unknown"] += 1
        day_plays[played_at.date().isoformat()] += 1
        hour_plays[played_at.hour] += 1
        seconds_total += seconds or track.duration or 0

    top_tracks = [RecapTrack(track=present.track_out(tracks[tid]), plays=n)
                  for tid, n in track_plays.most_common(20)]
    art_for = {t.display_artist or "Unknown": present.cover_url(t.album) for t in tracks.values()}
    top_artists = [RecapArtist(name=name, plays=n, art=art_for.get(name, ""))
                   for name, n in artist_plays.most_common(12)]
    busiest = day_plays.most_common(1)[0]
    busiest_date = datetime.fromisoformat(busiest[0])
    first_track = rows[0][2]
    replay_id, replay_n = track_plays.most_common(1)[0]

    night = sum(hour_plays[h] for h in (*range(21, 24), *range(0, 5)))
    morning = sum(hour_plays[h] for h in range(5, 12))
    share = night / sum(hour_plays.values())
    if share > 0.45:
        vibe, head = "a night owl", f"{year} happened after dark"
    elif morning / sum(hour_plays.values()) > 0.4:
        vibe, head = "an early riser", f"{year} started with the sun"
    else:
        vibe, head = "all hours", f"the soundtrack to all of {year}"

    return RecapOut(
        year=year, available_years=available,
        total_plays=len(rows), total_minutes=round(seconds_total / 60),
        unique_songs=len(track_plays), unique_artists=len(artist_plays),
        top_tracks=top_tracks, top_artists=top_artists,
        busiest_day=f"{busiest_date:%B} {busiest_date.day}",
        busiest_day_plays=busiest[1],
        first_song=present.track_out(first_track),
        most_replayed=RecapTrack(track=present.track_out(tracks[replay_id]), plays=replay_n),
        vibe=vibe, headline=head,
    )


@router.get("/portrait", response_model=PortraitOut)
def portrait(session: Session = Depends(get_db)):
    tracks = session.scalars(
        select(Track).where(Track.file_path != "", Track.kind == "music")
        .options(selectinload(Track.album))
    ).all()
    plays = session.scalars(select(Play.played_at)).all()

    if len(tracks) < 5:
        return PortraitOut(name="A library in the making", tagline="Play a few more songs",
                           portrait="Your portrait appears once ChillStation has heard a little of what you love. "
                                    "Play some music and come back.",
                           traits=[], top_artists=[], keywords=[], color="#7a64d8", energy=0.4, enough_data=False)

    artist_weight: Counter[str] = Counter()
    word_feelings: Counter[str] = Counter()
    words: Counter[str] = Counter()
    artist_words: set[str] = set()  # don't let the artist's own name become a "keyword"
    years: list[int] = []
    replays = 0
    for t in tracks:
        weight = 1 + (t.play_count or 0)
        name = t.display_artist or "Unknown"
        artist_weight[name] += weight
        artist_words.update(w for w in re.findall(r"[a-z']+", name.lower()) if len(w) > 2)
        replays += t.play_count or 0
        if t.album and t.album.year:
            years.append(t.album.year)
        for raw in re.findall(r"[a-zA-Z']+", t.title.lower()):
            word = raw.strip("'")
            if len(word) < 3 or word in STOPWORDS or word in FILLER:
                continue
            words[word] += 1
            if word in FEELING_WORDS:
                word_feelings[FEELING_WORDS[word]] += weight

    top_artists = [name for name, _ in artist_weight.most_common(6)]
    keywords = [w for w, _ in words.most_common(24) if w not in artist_words][:8]
    feelings = [f for f, _ in word_feelings.most_common(3)] or ["restless"]
    hour_counts = Counter(p.hour for p in plays)
    night_share = (sum(hour_counts[h] for h in (*range(21, 24), *range(0, 5))) / len(plays)) if plays else 0.4
    era = sorted(years)[len(years) // 2] if years else None
    breadth = len(artist_weight)

    traits: list[PortraitTrait] = []
    if feelings:
        traits.append(PortraitTrait(title=_feeling_title(feelings[0]),
                                    detail=f"Your songs keep circling back to {_join(feelings)}."))
    if night_share > 0.45:
        traits.append(PortraitTrait(title="Nocturnal", detail="Most of your listening happens after dark."))
    elif night_share < 0.2:
        traits.append(PortraitTrait(title="Daylight listener", detail="You play through the day, not the night."))
    if breadth > 40:
        traits.append(PortraitTrait(title="Omnivore", detail=f"You roam across {breadth} different artists."))
    elif breadth < 12:
        traits.append(PortraitTrait(title="Devoted", detail=f"You go deep on a close circle of {breadth} artists."))
    if replays > len(tracks) * 2:
        traits.append(PortraitTrait(title="Repeat offender", detail="When you love a song, you wear it out."))
    if era and era < 2010:
        traits.append(PortraitTrait(title="Time traveller", detail=f"Your centre of gravity sits back around {era}."))
    elif era and era >= 2018:
        traits.append(PortraitTrait(title="Of the moment", detail="You live on the newest releases."))

    color = _color_for(top_artists[0] if top_artists else "chill")
    energy = round(min(1.0, 0.35 + replays / max(1, len(tracks)) * 0.1 + (0.2 if "fervor" in feelings else 0)), 2)
    name = _portrait_name(feelings, night_share, breadth)
    tagline = f"{_join(feelings).capitalize()}, mostly {'after dark' if night_share > 0.4 else 'in the open air'}"
    portrait_text = _portrait_prose(top_artists, feelings, keywords, era, night_share, breadth, replays, len(tracks))

    return PortraitOut(name=name, tagline=tagline, portrait=portrait_text, traits=traits[:5],
                       top_artists=top_artists, keywords=keywords, color=color, energy=energy,
                       enough_data=True, generated_by="local")


# ------------------------------------------------------------------ local prose helpers

def _join(items: list[str]) -> str:
    items = list(dict.fromkeys(items))
    if len(items) <= 1:
        return items[0] if items else ""
    return f"{', '.join(items[:-1])} and {items[-1]}"


def _feeling_title(feeling: str) -> str:
    return {"love": "A romantic", "longing": "The one who longs", "melancholy": "Beautifully melancholic",
            "nocturnal": "Child of the night", "dreaming": "The dreamer", "fervor": "Pure fire",
            "searching": "The seeker", "hustle": "On a mission", "belonging": "Here for the warmth",
            "freedom": "Born to run", "restless": "Restless soul"}.get(feeling, "A feeling")


def _portrait_name(feelings: list[str], night: float, breadth: int) -> str:
    lead = feelings[0] if feelings else "restless"
    base = {"love": "The Hopeless Romantic", "longing": "The Long-Distance Heart",
            "melancholy": "The Beautiful Melancholic", "nocturnal": "The Night Driver",
            "dreaming": "The Daydreamer", "fervor": "The Firestarter", "searching": "The Seeker",
            "hustle": "The Hustler's Ear", "belonging": "The Warm Room", "freedom": "The Open Road",
            "restless": "The Restless Soul"}.get(lead, "The Listener")
    return base


def _portrait_prose(artists, feelings, keywords, era, night, breadth, replays, total) -> str:
    lead = artists[0] if artists else "the music you love"
    parts = [f"You listen like someone who feels things in {_join(feelings)}."]
    if artists:
        others = f", with {_join(artists[1:3])} close behind" if len(artists) > 1 else ""
        parts.append(f"{lead} sits at the centre of your world{others}.")
    if keywords:
        parts.append(f"The words that keep surfacing in your songs — {_join(keywords[:4])} — say the rest.")
    if night > 0.45:
        parts.append("You reach for music when the lights go down; this is a night-time soul.")
    elif night < 0.2:
        parts.append("Yours is daytime music, played in the open rather than the small hours.")
    if breadth > 40:
        parts.append(f"And you refuse to sit still — {breadth} artists and counting.")
    elif breadth < 12:
        parts.append("You don't chase everything; you find your people and stay.")
    if replays > total * 2:
        parts.append("When a song lands, you play it until it's part of you.")
    return " ".join(parts)


_PALETTE = ["#ff6b9d", "#7a64d8", "#49c6b7", "#ffb45e", "#5aa9ff", "#f2616b", "#9b6bff", "#38c172", "#ff8c42"]


def _color_for(seed: str) -> str:
    total = sum(ord(c) for c in seed) if seed else 0
    return _PALETTE[total % len(_PALETTE)]
