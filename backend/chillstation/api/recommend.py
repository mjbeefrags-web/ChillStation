"""Recommendations: what to play next, mixes made for you, and new songs to find.

All of this is computed locally from your own play history and library (see
``services/recommend.py``). Only ``/recommend/discover`` reaches out to the public
catalogs, and it degrades to an empty list if they are unreachable.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from .. import present
from ..schemas import Because, DiscoverOut, Mix, NewFrom, RecommendOut, TracksOut
from ..services import recommend
from .deps import access, get_db

router = APIRouter(prefix="/recommend", dependencies=[Depends(access)], tags=["recommend"])


@router.get("", response_model=RecommendOut)
def recommendations(session: Session = Depends(get_db)):
    taste = recommend.build_taste(session)
    songs = recommend.recommend_songs(session, limit=30, taste=taste)
    mixes = [
        Mix(id=m["id"], title=m["title"], subtitle=m["subtitle"], art=m["art"],
            tracks=present.tracks_out(m["tracks"]))
        for m in recommend.mixes(session)
    ]
    because = [
        Because(track=present.tracks_out([b["track"]])[0], plays=b["plays"], last_played=b["last_played"],
                songs=present.tracks_out(b["songs"]))
        for b in recommend.because(session)
    ]
    return RecommendOut(has_taste=taste.has_signal, songs=present.tracks_out(songs), mixes=mixes, because=because)


@router.get("/next", response_model=TracksOut)
def next_up(
    seed: int | None = Query(default=None, description="The track to build radio from"),
    limit: int = Query(default=25, ge=1, le=100),
    session: Session = Depends(get_db),
):
    tracks = recommend.next_up(session, seed, limit=limit)
    return TracksOut(tracks=present.tracks_out(tracks))


@router.get("/discover", response_model=DiscoverOut)
def discover(limit: int = Query(default=24, ge=1, le=60), session: Session = Depends(get_db)):
    groups = recommend.discover(session, limit=limit)
    return DiscoverOut(songs=[s for g in groups for s in g["songs"]], because=[NewFrom(**g) for g in groups])
