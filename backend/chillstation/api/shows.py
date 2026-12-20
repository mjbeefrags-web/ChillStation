"""Show scripts: the festival's plan for a song (beats, bars, sections, drops).

The client analyses a song once (in a web worker) and stores the result here, so every
device on the station gets the same show without analysing again. Plain JSON files in
<data>/shows/<track id>.json; deleting them only means songs get analysed again.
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


def _path(ctx: Context, track_id: int) -> Path:
    folder = ctx.settings.data_dir / "shows"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{int(track_id)}.json"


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
