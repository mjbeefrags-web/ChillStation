"""Health, server info, live events, devices and pairing."""
from __future__ import annotations

import asyncio
import secrets
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import __version__
from ..context import Context
from ..models import Device
from ..schemas import DeviceOut, LoginIn, PairingOut, SystemOut
from ..security import COOKIE, COOKIE_MAX_AGE, device_name, lan_addresses, new_device
from .deps import access, get_ctx, get_db, get_or_404

public = APIRouter(tags=["system"])
router = APIRouter(dependencies=[Depends(access)], tags=["system"])

_attempts: dict[str, deque] = defaultdict(deque)


def throttle(key: str, limit: int, window: float) -> None:
    now = time.monotonic()
    hits = _attempts[key]
    while hits and hits[0] < now - window:
        hits.popleft()
    if len(hits) >= limit:
        raise HTTPException(429, "Too many tries. Wait a few minutes and try again.")
    hits.append(now)


def set_device_cookie(response: Response, request: Request, token: str) -> None:
    response.set_cookie(COOKIE, token, max_age=COOKIE_MAX_AGE, httponly=True, samesite="lax",
                        secure=request.url.scheme == "https", path="/")


def lan_urls(ctx: Context) -> list[str]:
    s = ctx.settings
    urls = [s.public_url.rstrip("/")] if s.public_url else []
    if s.host not in ("127.0.0.1", "localhost", "::1"):
        urls += [f"http://{ip}:{s.port}" for ip in lan_addresses()]
    return urls


@public.get("/health")
def health(ctx: Context = Depends(get_ctx)):
    return {"ok": True, "version": __version__, "ready": ctx.started}


@public.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response, session: Session = Depends(get_db),
          ctx: Context = Depends(get_ctx)):
    throttle(f"login:{request.client.host if request.client else ''}", 10, 600)
    expected = ctx.settings.password
    if not expected or not secrets.compare_digest(body.password.encode(), expected.encode()):
        raise HTTPException(401, "That password isn't right.")
    token = new_device(session, device_name(request.headers.get("user-agent", "")))
    set_device_cookie(response, request, token)
    return {"ok": True}


@router.get("/system", response_model=SystemOut)
def system(request: Request, how: str = Depends(access), ctx: Context = Depends(get_ctx)):
    s = ctx.settings
    return SystemOut(
        version=__version__, mode=s.mode, access=how, auth=s.auth, password_login=bool(s.password),
        lan_urls=lan_urls(ctx), listening_on_lan=s.host not in ("127.0.0.1", "localhost", "::1"),
        media_dir=str(s.media_root) if how in ("local", "open") else None, ffmpeg=bool(s.ffmpeg),
        starter=s.starter, feedback=s.feedback, downloads=s.downloads, github_repo=s.github_repo,
    )


@router.get("/events")
async def events(request: Request, ctx: Context = Depends(get_ctx)):
    """Server-Sent Events: job, library, playlists, downloads."""
    async def stream():
        async with ctx.events.subscribe() as queue:
            yield "retry: 3000\nevent: hello\ndata: {}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    yield await asyncio.wait_for(queue.get(), timeout=15)
                except TimeoutError:
                    yield ": keep-alive\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/devices", response_model=list[DeviceOut])
def devices(session: Session = Depends(get_db)):
    return session.scalars(select(Device).order_by(Device.created_at.desc())).all()


@router.post("/devices/pairing", response_model=PairingOut)
def pairing(ctx: Context = Depends(get_ctx)):
    urls = lan_urls(ctx)
    code = ctx.pairing.create(ttl=300)
    pretty = f"{code.code[:4]}-{code.code[4:]}"
    links = [f"{u}/pair?code={pretty}" for u in urls]
    return PairingOut(code=pretty, url=links[0] if links else "", urls=links, expires_in=300,
                      reachable=bool(urls))


@router.delete("/devices/{device_id}", status_code=204)
def forget_device(device_id: int, session: Session = Depends(get_db)):
    session.delete(get_or_404(session, Device, device_id, "That device"))
    session.commit()
