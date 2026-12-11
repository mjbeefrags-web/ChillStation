"""Settings, read from environment variables prefixed with CHILL_ (or a .env file)."""
from __future__ import annotations

import os
import shutil
import sys
from functools import cached_property
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PACKAGE_DIR = Path(__file__).resolve().parent
FROZEN = getattr(sys, "frozen", False)
# Where bundled files live: next to the package from source, or PyInstaller's temp dir.
BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", PACKAGE_DIR.parent.parent))


def _default_data_dir() -> Path:
    if FROZEN or os.environ.get("CHILL_MODE") == "desktop":
        base = os.environ.get("APPDATA") or os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local/share")
        return Path(base) / "ChillStation"
    return Path.cwd() / "data"


def _first_existing(*candidates: Path) -> Path | None:
    return next((p for p in candidates if (p / "index.html").is_file()), None)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CHILL_", env_file=".env", extra="ignore", populate_by_name=True)

    # Where the library lives. Desktop: %APPDATA%\ChillStation. Source checkout: ./data. Docker: /data.
    data_dir: Path = Field(default_factory=_default_data_dir)
    media_dir: Path | None = None
    # SQLite in data_dir by default. For PostgreSQL set CHILL_DATABASE_URL, or the DATABASE_URL that hosts
    # such as Neon, Render and Railway provide: postgres://user:pass@host/db is accepted as is.
    database_url: str | None = Field(default=None, validation_alias=AliasChoices("CHILL_DATABASE_URL", "DATABASE_URL",
                                                                                 "database_url"))

    host: str = "127.0.0.1"
    port: int = 8765
    mode: Literal["server", "desktop"] = "server"

    # local: this computer is trusted, other devices pair first. none: no checks (tests, dev only).
    auth: Literal["local", "none"] = "local"
    # Trust requests from this computer without pairing. The Docker image turns this off.
    trust_local: bool = True
    password: str | None = None
    public_url: str | None = None  # e.g. https://music.example.com when behind a proxy

    starter: bool = True
    workers: int = 2
    # "node:C:\\path\\to\\node.exe" or "deno". The Windows app passes its own bundled runtime.
    js_runtime: str | None = None

    web_dist: Path | None = None
    site_dist: Path | None = None

    feedback: bool = True
    downloads: bool = True  # a public instance can set CHILL_DOWNLOADS=false for browse + preview only
    cors_origins: str = "https://mjbeefrags-web.github.io,http://localhost:5174,http://127.0.0.1:5174"
    github_repo: str = "mjbeefrags-web/ChillStation"

    @cached_property
    def media_root(self) -> Path:
        root = (self.media_dir or self.data_dir / "media").resolve()
        for sub in ("tracks", "covers", "uploads"):
            (root / sub).mkdir(parents=True, exist_ok=True)
        return root

    @cached_property
    def db_url(self) -> str:
        if self.database_url:
            return self.database_url
        self.data_dir.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{(self.data_dir / 'chillstation.db').resolve().as_posix()}"

    @field_validator("database_url")
    @classmethod
    def _normalise_db_url(cls, url: str | None) -> str | None:
        if not url:
            return None
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url

    @property
    def is_sqlite(self) -> bool:
        return self.db_url.startswith("sqlite")

    @cached_property
    def web_root(self) -> Path | None:
        if self.web_dist:
            return self.web_dist
        return _first_existing(BUNDLE_DIR / "web", BUNDLE_DIR / "apps" / "web" / "dist")

    @cached_property
    def site_root(self) -> Path | None:
        if self.site_dist:
            return self.site_dist
        return _first_existing(BUNDLE_DIR / "site", BUNDLE_DIR / "apps" / "site" / "dist")

    @property
    def allowed_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def ffmpeg(self) -> str | None:
        bundled = BUNDLE_DIR / "ffmpeg" / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
        return str(bundled) if bundled.is_file() else shutil.which("ffmpeg")

    @property
    def js_runtimes(self) -> dict:
        """yt-dlp needs a JavaScript runtime to solve YouTube's player challenges."""
        if self.js_runtime:
            name, _, path = self.js_runtime.partition(":")
            return {name: {"path": path} if path else {}}
        return {"deno": {}, "node": {}}
