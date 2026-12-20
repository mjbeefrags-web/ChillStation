"""The FastAPI application."""
from __future__ import annotations

import asyncio
import html
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse, Response
from sqlalchemy.orm import Session
from starlette.middleware.base import BaseHTTPMiddleware

from . import __version__
from .api import (
    catalog,
    downloads,
    imports,
    insights,
    library,
    media,
    playlists,
    recommend,
    shelves,
    shows,
    suggestions,
    system,
)
from .api.deps import get_ctx, get_db
from .config import Settings
from .context import Context
from .security import device_name, new_device

log = logging.getLogger("chillstation")


class SecurityHeaders(BaseHTTPMiddleware):
    def __init__(self, app, origins: list[str]):
        super().__init__(app)
        self.origins = set(origins)

    async def dispatch(self, request: Request, call_next):
        origin = request.headers.get("origin", "").rstrip("/")
        public = request.url.path.startswith("/api/v1/suggestions")
        # Only the feature board may be called from other sites (the project website).
        if public and request.method == "OPTIONS" and origin in self.origins:
            response: Response = Response(status_code=204)
        else:
            response = await call_next(request)
        if public and origin in self.origins:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type"
            response.headers["Access-Control-Max-Age"] = "600"
            response.headers["Vary"] = "Origin"
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        return response


def _page(title: str, body: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(title)}</title>
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#15131c;color:#eeeaf4;
font:16px/1.5 system-ui,sans-serif}}main{{max-width:30rem;padding:2rem}}h1{{font-size:1.6rem;margin:0 0 .5rem}}
p{{color:#9a94ab}}a{{color:#ffb45e}}</style></head><body><main>{body}</main></body></html>""",
                        status_code=status)


def _serve_dir(root: Path, path: str, fallback: str | None = "index.html") -> Response:
    target = (root / path).resolve() if path else root / "index.html"
    if path and root.resolve() in target.parents and target.is_file():
        immutable = "/assets/" in target.as_posix()
        cache = "public, max-age=31536000, immutable" if immutable else "no-cache"
        return FileResponse(target, headers={"Cache-Control": cache})
    if fallback and (root / fallback).is_file():
        return FileResponse(root / fallback, headers={"Cache-Control": "no-cache"})
    return Response(status_code=404)


def create_app(settings: Settings | None = None, start: bool = True) -> FastAPI:
    settings = settings or Settings()
    ctx = Context(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        ctx.events.bind(asyncio.get_running_loop())
        if start:
            await run_in_threadpool(ctx.startup)
            if not settings.trust_local and not settings.password:
                code = ctx.pairing.create(ttl=3600, name="Owner")
                base = settings.public_url or f"http://<this-server>:{settings.port}"
                log.warning("First visit? Open %s/pair?code=%s within an hour to unlock ChillStation "
                            "in your browser (or set CHILL_PASSWORD).", base.rstrip("/"), code.code)
        yield
        ctx.shutdown()

    app = FastAPI(title="ChillStation", version=__version__, lifespan=lifespan,
                  docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json",
                  description="Your music library, downloader and player.")
    app.state.ctx = ctx
    app.add_middleware(SecurityHeaders, origins=settings.allowed_origins)

    api = APIRouter(prefix="/api/v1")
    api.include_router(system.public)
    api.include_router(system.router)
    for module in (library, media, playlists, downloads, catalog, suggestions, insights, imports, shelves, recommend, shows):
        api.include_router(module.router)
    app.include_router(api)

    @app.get("/pair", include_in_schema=False)
    def pair(code: str, request: Request, session: Session = Depends(get_db)):
        system.throttle(f"pair:{request.client.host if request.client else ''}", 20, 600)
        if not get_ctx(request).pairing.redeem(code):
            return _page("Code expired", "<h1>That code has expired</h1><p>Codes work once, for five minutes. "
                         "On your computer, open ChillStation ▸ Settings ▸ Connect a phone and scan the new "
                         "code.</p>", 400)
        token = new_device(session, device_name(request.headers.get("user-agent", "")))
        response = RedirectResponse("/app/", status_code=303)
        system.set_device_cookie(response, request, token)
        return response

    @app.get("/app", include_in_schema=False)
    def app_redirect():
        return RedirectResponse("/app/")

    @app.get("/app/{path:path}", include_in_schema=False)
    def web_app(path: str = ""):
        if settings.web_root:
            return _serve_dir(settings.web_root, path)
        return _page("ChillStation", "<h1>The web app isn't built yet</h1><p>Run <code>npm run build</code> "
                     "in <code>apps/web</code>, or use <code>npm run dev</code> and open "
                     "<a href='http://localhost:5173/app/'>localhost:5173</a>.</p>", 503)

    @app.get("/{path:path}", include_in_schema=False)
    def website(path: str = ""):
        if path.startswith("api/"):
            return Response(status_code=404)
        if not settings.site_root:
            return RedirectResponse("/app/")
        if not path or path.endswith("/"):
            path += "index.html"
        response = _serve_dir(settings.site_root, path, fallback=None)
        if response.status_code == 404 and (settings.site_root / "404.html").is_file():
            return FileResponse(settings.site_root / "404.html", status_code=404)
        return response

    return app
