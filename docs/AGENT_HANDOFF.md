# ChillStation — Agent Handoff

> Read this first, then [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) for the architecture
> and [`../README.md`](../README.md) for the user-facing pitch.

ChillStation is a self-hosted music library, downloader and player. It ships one
codebase three ways: a **desktop app** (Windows, macOS arm64, Linux x64), a
**Docker image**, and the **web app** in any browser or on a phone as a PWA.

---

## 1. Current state

Everything below is committed on branch `chillstation-rebuild`.

| Area | State | Where |
|------|-------|-------|
| FastAPI backend | 45 tests pass, ruff clean, SQLite + PostgreSQL | `backend/chillstation/` |
| Catalog search + download | Deezer/iTunes metadata → yt-dlp → tagged library file | `backend/chillstation/services/` |
| React web app (Vite 7, React 19, TS) | typecheck + build clean | `apps/web/` |
| Live "vibe" UI | built and calibrated on real tracks | `apps/web/src/player/vibe.ts`, `styles/alive.css` |
| Marketing website | builds, GitHub Pages workflow | `apps/site/` |
| Desktop app (Electron) | tray, mini player, hotkeys, jump list, file associations, auto-update | `apps/desktop/` |
| PyInstaller server bundle | one-folder build, boots and serves | `backend/chillstation-server.spec` |
| Docker + Compose | full stack in one image; Postgres profile | `Dockerfile`, `compose.yaml` |
| CI | backend on SQLite + Postgres, web/site build, Docker health check | `.github/workflows/ci.yml` |
| Release | one tag → one release with Windows/macOS/Linux assets + Docker image | `.github/workflows/release.yml` |
| License | MIT | `LICENSE` |

The app is **single-user and self-hosted**: loopback is trusted, other devices
pair by QR/code, and an optional password can protect a hosted instance.

---

## 2. How to run, build, test

Needs Python 3.13 and Node 22+.

```bash
pip install -r backend/requirements-dev.txt
npm install

# dev: backend + web app (two terminals)
cd backend && python -m chillstation serve --data-dir ../data --port 8765
npm run dev -w apps/web

# checks (what CI runs)
cd backend && ruff check chillstation tests && pytest
npm run typecheck && npm run build

# desktop app
npm run build -w apps/web
npm run server:build -w apps/desktop
npx electron-builder --win --dir -w apps/desktop   # drop --dir for the installer

# Docker
docker compose up -d                                # http://localhost:8765
docker compose --profile postgres up -d             # also set CHILL_DATABASE_URL (see below)
```

Regenerate the typed API client after changing backend schemas:
`npm run gen:api -w apps/web`.

### Release

Tag a version. The release workflow builds all three desktop apps, uploads their
files, and creates **one** GitHub release:

```bash
git tag v2.0.2 && git push origin v2.0.2
```

Assets: `ChillStation-Setup.exe` + `latest.yml`, `ChillStation.dmg`,
`ChillStation.AppImage`, `ChillStation.deb`. The build also publishes
`ghcr.io/<owner>/chillstation`. Keep the version in the package files in step
with the tag.

---

## 3. Architecture map

```
backend/chillstation/
  app.py            FastAPI app factory, lifespan, security headers, static files
  config.py         CHILL_* settings; SQLite default, Postgres via DATABASE_URL
  db.py             engine (WAL on SQLite), Alembic migrate()
  models.py         Album, Track, Playlist, PlaylistItem, DownloadJob, Device,
                    LibraryFolder, Suggestion, SuggestionVote, Play
  events.py         SSE bus (job/library/playlists/downloads)
  jobs.py           DB-backed download worker, resume on boot
  api/              system, library, catalog, downloads, playlists, media,
                    suggestions, insights, imports, shelves
  services/         downloader, catalog, scanner, library_ops, lyrics, starter,
                    shelves, importer, legacy
  migrations/       Alembic; add new revisions, never edit 0001
apps/web/src/
  player/           store (zustand), engine (one <audio>, Web Audio), vibe, lyrics
  lib/              native bridge, tint, offline (service worker), actions, format
  components/       Shell, Dock, SidePanel, Stage, Visualizer, Aura, tracks, ui
  pages/            Home, Search, Library, Album, Liked, Playlist, CatalogAlbum,
                    Downloads, Settings, Suggest, Recap, Portrait, Import, Shelf, Mini
apps/site/          vanilla TS marketing site; SITE_BASE for Pages
apps/desktop/src/   main.js (Electron shell), preload.js, server.js, settings.js
```

---

## 4. Conventions and gotchas

- **Keep the user's data.** Never delete `db.sqlite3`, `media/` or `data/`.
- **Commits:** branch `chillstation-rebuild`; only commit or push when asked.
- **New Alembic migrations** go in `migrations/versions/`; `migrate()` runs on boot.
- **Postgres portability:** strings are trimmed to their column length on insert;
  use `.nulls_last()` on nullable ORDER BY; avoid loose GROUP BY. CI runs both.
- **ruff:** line length 120. **Web:** `tsc --noEmit` must pass before build.
- **Service worker** is disabled inside the desktop app; it is for the browser
  and HTTPS PWA only.
- **yt-dlp needs a JS runtime** for YouTube: the desktop passes Electron-as-node
  (`CHILL_JS_RUNTIME`), Docker bundles Deno, CI downloads the standalone copies.
- **ffmpeg** comes from the `imageio-ffmpeg` wheel during release builds and is
  copied to `backend/vendor/ffmpeg/`; the PyInstaller spec bundles it.
- **The frozen server** watches its parent PID (`CHILL_PARENT_PID`) and exits if
  the app dies.

---

## 5. Known gaps (not blockers)

- Builds are **unsigned**: Windows SmartScreen and macOS Gatekeeper warnings.
- macOS is **Apple silicon only** (the Python server is built on the arm64 runner).
- `docker compose --profile postgres` starts Postgres but does not set
  `CHILL_DATABASE_URL`. Set it explicitly:
  `CHILL_DATABASE_URL=postgresql://chill:chill@postgres/chill`.
- The "8D" option finds an existing 8D upload on YouTube; it does not convert audio.
- Podcast/audiobook resume exists in the API (`resume_at`, `POST /tracks/{id}/progress`)
  but the web player does not use it yet. No speed control.
- No frontend unit or end-to-end tests. No `pip-audit` in CI.
- Upload has no byte-size limit.

---

## 6. Backlog (not built)

Ordered. A-D from the earlier list (import, recap, portrait, shelves) are **done**.

### A. Accounts and auth (hosted only)
Self-hosted stays single-user. For a hosted instance, add `User` and sessions,
scope every library query by `user_id`, hash with argon2id, keep the existing
pairing for `CHILL_MULTIUSER=false`.

### B. Social hub
Depends on A. Friends, chat, sharing a song, notifications, real-time over SSE
or WebSockets. Only on a hosted multi-user instance.

### C. Podcast/audiobook finish
Wire resume, speed control, ±30 s skip, chapters, RSS follow, video podcasts.

### D. Discovery
Artist radio, autoplay at the end of the queue, smart shuffle, "new from artists
you follow", mood mixes, natural-language playlists (local rules first).

### E. Multi-device sessions
Server-side session state, "Play on" picker, remote control, offline packs on the
phone, background audio through a thin native shell.

### F. Security hardening before a public deploy
Run `pip-audit` and `npm audit` in CI. Add CSP/HSTS headers, an upload size cap,
and a startup cleanup of abandoned temp folders. Write findings to `SECURITY.md`.

---

## 7. Git and release state

- Default branch: `chillstation-rebuild`.
- Release `v2.0.2` is the first complete release (all desktop platforms).
- Older `v2.0.0` releases were partial and are kept only as history; `latest`
  now points at `v2.0.2`.
- Do not add media, databases, `.env` files or build output to git; see
  `.gitignore`.
