"""Search Apple Music, Deezer and Spotify; resolve pasted links."""
from __future__ import annotations

import copy

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import present
from ..models import Track
from ..schemas import ArtistOut, CatalogAlbumDetail, CatalogSearchOut, LinkOut
from ..services import catalog
from .deps import access, get_db

router = APIRouter(prefix="/catalog", dependencies=[Depends(access)], tags=["catalog"])


def _owned(session: Session) -> set[str]:
    return set(session.scalars(select(Track.external_id).where(Track.external_id != "", Track.file_path != "")))


@router.get("/search", response_model=CatalogSearchOut)
def search(q: str = Query(min_length=1, max_length=500), session: Session = Depends(get_db)):
    q = q.strip()
    try:
        if q.startswith(("http://", "https://")):
            result = copy.deepcopy(catalog.resolve_link(q))
            if result["type"] == "youtube":
                return CatalogSearchOut(songs=[], albums=[], link=LinkOut(type="youtube", url=result["url"]))
            owned = _owned(session)
            for song in result["tracks"]:
                song["owned"] = song["key"] in owned
            link = LinkOut(type=result["type"], name=result.get("name", ""), artist=result.get("artist", ""),
                           artwork=result.get("artwork", ""), album_key=result.get("album_key", ""))
            return CatalogSearchOut(songs=result["tracks"], albums=[], link=link)
        result = copy.deepcopy(catalog.search(q))
    except catalog.CatalogError as exc:
        raise HTTPException(502, str(exc)) from exc
    owned = _owned(session)
    for song in result["songs"]:
        song["owned"] = song["key"] in owned
    return CatalogSearchOut(**result)


@router.get("/albums/{key}", response_model=CatalogAlbumDetail)
def album(key: str, session: Session = Depends(get_db)):
    try:
        data = copy.deepcopy(catalog.album_details(key))
    except catalog.CatalogError as exc:
        raise HTTPException(404, str(exc)) from exc
    owned = _owned(session)
    for song in data["tracks"]:
        song["owned"] = song["key"] in owned
    data["duration"] = sum(t.get("duration") or 0 for t in data["tracks"])
    return CatalogAlbumDetail(**data)


@router.get("/artist", response_model=ArtistOut)
def artist(name: str = Query(min_length=1, max_length=200), session: Session = Depends(get_db)):
    """An artist: the songs of theirs you have, and the ten the public services play most."""
    error = ""
    try:
        data = copy.deepcopy(catalog.artist(name.strip()))
    except catalog.CatalogError as exc:
        error, data = str(exc), {"name": name.strip()}

    def theirs(t: Track) -> bool:
        credit = t.artist or (t.album.artist if t.album else "")
        return any(catalog.is_by(n, credit, t.title) for n in (name, data["name"]))

    mine = present.tracks_out(filter(theirs, session.scalars(present.playable("music"))))
    if error and not mine:
        raise HTTPException(404, error)
    have = {catalog.song_key(t.title): t for t in mine}
    owned = _owned(session)
    for song in data.get("songs", []):
        song["track"] = have.get(catalog.song_key(song["title"]))
        song["owned"] = song["track"] is not None or song["key"] in owned
    return ArtistOut(**data, library=mine)
