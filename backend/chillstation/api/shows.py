"""Show scripts: the festival's plan for a song (beats, bars, sections, drops).

The client analyses a song once (in a web worker) and stores the result here, so every
device on the station gets the same show without analysing again. Plain JSON files in
<data>/shows/<track id>.json; deleting them only means songs get analysed again.

What a person decided about a song's show (its direction, its act, cues switched off) is
kept apart, in <data>/showbook/<track id>.json, because that can't be worked out again.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..context import Context
from ..models import Track
from .deps import access, get_ctx, get_db, get_or_404

router = APIRouter(dependencies=[Depends(access)], tags=["shows"])

MAX_BYTES = 2_000_000
MAX_PLAN_BYTES = 64_000


def _path(ctx: Context, track_id: int) -> Path:
    folder = ctx.settings.data_dir / "shows"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{int(track_id)}.json"


def _plan_path(ctx: Context, track_id: int) -> Path:
    folder = ctx.settings.data_dir / "showbook"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{int(track_id)}.json"


# Before /shows/{track_id}, or "plans" would be read as a song.
@router.get("/shows/plans")
def all_plans(ctx: Context = Depends(get_ctx)) -> dict[str, dict]:
    plans = {}
    for path in (ctx.settings.data_dir / "showbook").glob("*.json"):
        try:
            data = json.loads(path.read_bytes())
        except (OSError, ValueError):
            continue
        if isinstance(data, dict):
            plans[path.stem] = data
    return plans


@router.put("/shows/{track_id}/plan", status_code=204)
async def put_plan(track_id: int, request: Request, session: Session = Depends(get_db),
                   ctx: Context = Depends(get_ctx)):
    get_or_404(session, Track, track_id, "That song")
    body = await request.body()
    if len(body) > MAX_PLAN_BYTES:
        raise HTTPException(413, "That show is too big.")
    try:
        data = json.loads(body)
    except ValueError as exc:
        raise HTTPException(422, "Not a show.") from exc
    if not isinstance(data, dict) or not isinstance(data.get("v"), int):
        raise HTTPException(422, "Not a show.")
    path = _plan_path(ctx, track_id)
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(body)
    os.replace(tmp, path)
    return Response(status_code=204)


@router.delete("/shows/{track_id}/plan", status_code=204)
def delete_plan(track_id: int, ctx: Context = Depends(get_ctx)):
    _plan_path(ctx, track_id).unlink(missing_ok=True)
    return Response(status_code=204)


@router.get("/shows/{track_id}")
def get_show(track_id: int, ctx: Context = Depends(get_ctx)):
    path = _path(ctx, track_id)
    if not path.exists():
        raise HTTPException(404, "No show for this song yet.")
    return Response(path.read_bytes(), media_type="application/json",
                    headers={"Cache-Control": "private, max-age=3600"})


@router.put("/shows/{track_id}", status_code=204)
async def put_show(track_id: int, request: Request, session: Session = Depends(get_db),
                   ctx: Context = Depends(get_ctx)):
    get_or_404(session, Track, track_id, "That song")
    body = await request.body()
    if len(body) > MAX_BYTES:
        raise HTTPException(413, "That show is too big.")
    try:
        data = json.loads(body)
    except ValueError as exc:
        raise HTTPException(422, "Not a show script.") from exc
    if not isinstance(data, dict) or not isinstance(data.get("v"), int) or not isinstance(data.get("beats"), list):
        raise HTTPException(422, "Not a show script.")
    path = _path(ctx, track_id)
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(body)
    os.replace(tmp, path)
    return Response(status_code=204)
