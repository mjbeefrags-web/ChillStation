# ChillStation — Agent Handoff

> For the next agent (or a fresh session) picking up this project.
> Read this first, then `docs/SYSTEM_DESIGN.md` for the architecture and `README.md` for the user-facing pitch.

**Core promise:** *Music nurtures the soul. Never pay for music again. Take your music with you — on the web, on the OS, on the phone.*

ChillStation is a self-hosted music library + downloader + player. You search any song (Spotify/Apple Music/Deezer catalog metadata), click download, and it finds a free source (YouTube via `yt-dlp`) and files it into your library as an album or playlist. One codebase ships three ways: a **Windows app**, a **Docker image** (self-host / free cloud), and a **web app**.

---

## 1. Current state (what works today)

Everything below is built, verified, and **uncommitted** on branch `chillstation-rebuild` (see §7).

| Area | State | Where |
|------|-------|-------|
| FastAPI backend | ✅ 35 tests pass, ruff clean | `backend/chillstation/` |
| SQLite **and** PostgreSQL | ✅ `CHILL_DATABASE_URL` / `DATABASE_URL`, Alembic migrations run on boot | `backend/chillstation/db.py`, `config.py` |
| Catalog search + free download | ✅ Deezer/iTunes metadata → yt-dlp download → library | `backend/chillstation/services/` |
| React web app (Vite 7, React 19, TS) | ✅ typecheck + build clean | `apps/web/` |
| **Live "vibe" UI** (music-reactive room) | ✅ built, calibrated on real tracks | `apps/web/src/player/vibe.ts`, `lib/tint.ts`, `components/Aura.tsx`, `styles/alive.css` |
| Marketing website | ✅ build clean, GitHub Pages ready | `apps/site/` |
| Windows app (Electron) | ✅ packaged + smoke-tested; tray, mini player, global hotkeys, jump list, file assoc, auto-update, mini-player, `--data-dir` | `apps/desktop/` |
| PyInstaller server bundle | ✅ 55 MB onedir, boots & serves | `backend/chillstation-server.spec` |
| Docker + Compose (+ Postgres profile) | ✅ builds the full stack in one image | `Dockerfile`, `compose.yaml` |
| GitHub Actions (CI, Pages, Release) | ✅ YAML valid; CI matrixes SQLite+Postgres | `.github/workflows/` |
| Django removed | ✅ `ChillStation/`, `radio/`, `manage.py`, `requirements.txt` deleted | — |
| Git privacy | ✅ `db.sqlite3`, `media/`, `data/`, `.env`, desktop builds all gitignored & untracked; no email/secrets in tracked files | `.gitignore` |

**Desktop shortcut:** `C:\Users\<you>\Desktop\ChillStation.lnk` → the packaged `ChillStation.exe` with `--data-dir="E:\Products\concept app1\ChillStation\data"` (the user's real 151-song library). The app is self-contained; it does not need this repo to run.

---

## 2. Requested backlog (not yet built)

The user asked for all of these, in this order. Each is written so you can pick one up cold. **Build in this order** — later items depend on auth/accounts from #6.

### A. Import your library from Spotify / Apple Music / Anghami
Reuse the existing download pipeline. Realistic approach (no official "export my library" API without OAuth):
- New page `Import` (sidebar entry). User pastes a **playlist or album link** (Spotify `open.spotify.com/playlist/…`, Apple Music `music.apple.com/…/playlist/…`, Anghami `play.anghami.com/playlist/…`) **or** uploads an export file (Spotify's `.csv` from Exportify, Apple Music `Library.xml`, Anghami share).
- Backend `POST /api/v1/import`: resolve the link to a track list (title + artist). For Spotify/Apple/Anghami, `yt_dlp` can extract playlist metadata for some; otherwise scrape the public page's JSON-LD / embedded JSON for track names. **Do not require the user's streaming credentials.**
- For each track, enqueue a `DownloadJob` (the existing `services/downloader.py` already matches "artist - title" → YouTube and files it). Group them into one new playlist named after the source.
- Show progress with the existing SSE job stream.
- Files to touch: `backend/chillstation/api/` (new `import.py` router), `services/` (new `importers.py`), `apps/web/src/pages/Import.tsx`, sidebar in `components/Shell.tsx`.

### B. Yearly "This is what you listened to" (Rewind/Recap)
Needs a **plays history table** (today only `Track.play_count` + `Track.last_played` exist — no per-play rows, so no time ranges).
- New model `Play(id, track_id FK, played_at, ms_played)`; record one row in the existing `POST /api/v1/tracks/{id}/played` handler (`backend/chillstation/api/library.py:123`) in addition to bumping the counters.
- Migration: add it as a new Alembic revision in `backend/chillstation/migrations/versions/` (don't edit `0001_…`). `alembic revision --autogenerate` with the app's env, or hand-write it.
- `GET /api/v1/recap?year=2026`: top songs, top artists, top albums, total minutes, busiest day, a "first listen" and "most replayed", plus a derived "vibe of your year" from the catalog metadata.
- `apps/web/src/pages/Recap.tsx`: a full-screen, shareable, animated recap (reuse `--tint`/vibe tokens). Make it export a PNG card (canvas) to share.

### C. AI music-soul portrait ("analyze you as an entity")
A fun, shareable profile built from the user's taste + the words/feelings in their music.
- Backend `GET /api/v1/portrait`: aggregate the library + plays (artists, eras, energy from the vibe metrics if stored, lyric sentiment from cached LRC in `services/lyrics.py`). Produce traits (e.g. "Night-drive romantic", "Maximalist", "Lives in the low end"), a short prose portrait, and a colour.
- **No external LLM key required by default** — write a local heuristic/templated generator so it works on a self-hosted box with no API key. *Optionally* support `CHILL_LLM_API_KEY` + a provider to generate richer prose (Claude via the Anthropic API — see the `claude-api` skill for current model ids; default to the latest model). Gate it behind the env var; never hardcode a key.
- `apps/web/src/pages/Portrait.tsx`: a poster-style, shareable card.

### D. Podcasts + audiobooks + "esoteric" shelf
Long-form YouTube content as first-class library "kinds".
- Add `kind` to `Track`/`Album` (`music | podcast | audiobook`) via a new migration; default `music`.
- Download pipeline already does YouTube; add a "paste a YouTube link/playlist" flow that tags the result with the chosen kind (the desktop clipboard watcher + `download-link:` already exist).
- Curated starter shelves (opt-in, like the three starter albums in `services/starter.py`): Joe Rogan + top podcasts, Carl Jung + top audiobooks, plus an "esoteric" shelf. Store these as curated lists of search terms / known YouTube links; **respect copyright** — prefer official/CC uploads and let the user choose.
- Player tweaks for long-form: remember position per episode, 1.25×/1.5× speed, skip ±30 s, chapter list.
- New views: `Podcasts.tsx`, `Audiobooks.tsx`, or a unified `Shelf.tsx` filtered by kind.

### E. Accounts + auth (prerequisite for social)
Today's model is **single-user self-hosted**: loopback is trusted, other devices pair by QR/code, optional global password (`backend/chillstation/security.py`, `api/system.py`). Social features need real multi-user accounts, which only make sense on the **hosted** instance.
- Add `User` (email + argon2/bcrypt hash), `Session`/token, sign-up/sign-in, per-user libraries (scope every library query by `user_id`).
- Keep the self-hosted single-user mode working: when `CHILL_MULTIUSER=false` (default for desktop/Docker), skip accounts entirely and keep today's pairing. Only the free hosted deploy sets `CHILL_MULTIUSER=true`.
- Security review is part of this — see §4.

### F. Social "Hub": friends, chat, song shares, notifications
Depends on E. Only on the hosted multi-user instance.
- `Friend` (requester/addressee/status), friend search by name/handle, `POST /friends/request`, accept/block.
- Chat: `Message(from, to, body?, track_id?, created_at)`. Real-time via the existing SSE `events` bus (`backend/chillstation/events.py`) or add WebSockets; the web app already consumes SSE in `api/hooks.ts`.
- "Send a song": share a `Track` into a chat; the recipient can play the preview or one-click download it into their own library.
- Notifications: reuse the desktop `notify()` bridge (`apps/desktop` → `chillNative.notify`) and web Notification API; add a bell/inbox in the web app.
- New views: `Hub.tsx`, `Chat.tsx`, `Friends.tsx`.

### G. Free cloud deploy (backend + frontend + Postgres)
- **Database:** Neon or Supabase (free Postgres). Set `DATABASE_URL`.
- **Backend + web app (one container):** the `Dockerfile` already serves both. Deploy on Render (free web service), Railway, or Fly.io. Set `CHILL_TRUST_LOCAL=false`, `CHILL_PUBLIC_URL`, `DATABASE_URL`, and (for social) `CHILL_MULTIUSER=true`.
- **Website:** GitHub Pages via `.github/workflows/pages.yml` (already written; set repo vars `FEEDBACK_API`, `WEB_APP_URL`). Point `VITE_WEB_APP_URL` at the deployed station.
- **Note on downloads in the cloud:** downloading copyrighted audio on a public host is legally different from a user doing it at home. Default the hosted instance to **catalog browse + preview only** (disable the YouTube downloader there) unless the operator opts in. Add `CHILL_DOWNLOADS=false` to gate it.
- See `docs/DEPLOY.md` (write this) for step-by-step.

---

## 3. How to run, build, test

Prereqs: Python 3.13, Node 22+ (this machine: Node at `C:\Program Files\nodejs`; in Git Bash run `export PATH="$PATH:/c/Program Files/nodejs"`).

```bash
# install
pip install -r backend/requirements-dev.txt
npm install                                  # root workspaces: apps/web, apps/site, apps/desktop

# dev: backend + web app (two terminals, or use .claude/launch.json)
cd backend && python -m chillstation serve --data-dir ../data --port 8765
npm run dev -w apps/web                       # proxies /api to 8765

# verify (what CI runs)
cd backend && ruff check chillstation tests && pytest     # SQLite
CHILL_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost/chill pytest   # Postgres
npm run typecheck && npm run build            # web + site

# Windows app
npm run build -w apps/web
npm run server:build -w apps/desktop          # PyInstaller → apps/desktop/build/server
npx electron-builder --win --dir -w apps/desktop   # unpacked; drop --dir for the installer

# Docker
docker compose up -d                          # http://localhost:8765 ; logs show the pairing link
docker compose --profile postgres up -d       # with Postgres
```

Regenerate the typed API client after changing backend schemas: `npm run gen:api -w apps/web` (runs `python -m chillstation openapi` → `openapi-typescript`).

---

## 4. Security — the "try to hack it, then harden" task

Do a focused review before the hosted/multi-user deploy. Known surface:
- **Trusted loopback** (`security.py:check_access`, `trust_local`): correct for desktop, **must be off** on the hosted instance (`CHILL_TRUST_LOCAL=false` — already the Docker default). Verify `CHILL_FORWARDED_IPS` is set to the proxy only, so a spoofed `X-Forwarded-For` can't claim loopback.
- **Pairing codes** (`api/system.py`): check TTL, rate-limit attempts, ensure codes are single-use and high-entropy.
- **CORS** (`config.py:cors_origins`, `SecurityHeaders` middleware in `app.py`): confirm the allowlist is tight on the hosted build.
- **Upload endpoint** (`/api/v1/library/upload`): validate type/size; it writes files — check path traversal on filename.
- **Suggestions / any public POST**: already has a honeypot; add rate limiting.
- For multi-user (#E/#F): every library/playlist/chat query must be scoped by `user_id`; no IDOR. Hash passwords with argon2id. Sign session tokens; HttpOnly+Secure+SameSite cookies (the device cookie pattern is already there).
- Run `pip-audit` / `npm audit` in CI.
Write findings + fixes into `docs/SECURITY.md`.

---

## 5. Architecture map (where things live)

```
backend/chillstation/
  app.py            FastAPI app factory, lifespan, security headers, static serving (/app web, / site)
  config.py         Settings (env CHILL_*); SQLite default, Postgres via DATABASE_URL; is_sqlite, web_root
  db.py             engine (SQLite PRAGMAs vs Postgres pooling), Alembic migrate(), string-trim event
  models.py         Album, Track, Playlist, PlaylistItem, DownloadJob, Device, LibraryFolder, Suggestion…
  events.py         SSE bus (hello/job/library/playlists/downloads)
  jobs.py           DB-backed download job worker (ThreadPool), resume on boot
  api/              system, library, catalog, downloads, playlists, media, suggestions
  services/         downloader (yt-dlp), catalog, scanner, library_ops, lyrics (LRC), starter, legacy (Django import)
  migrations/       Alembic; versions/0001_initial_schema.py — ADD new revisions, don't edit 0001
apps/web/src/
  player/           store.ts (zustand), engine.ts (one <audio>, Web Audio graph, gain AFTER analysers),
                    vibe.ts (the live-UI engine), lyrics.ts
  lib/              native.ts (ChillNative bridge), tint.ts (3-colour palette from art), offline.ts (SW),
                    actions.ts, format.ts
  components/       Shell, Dock, SidePanel, Stage, Visualizer (three.js, lazy), Aura (vibe room), tracks, downloads, ui, Icon, Gate, collection
  pages/            Home, Search, Library, Album, Liked, Playlist, CatalogAlbum, Downloads, Settings, Suggest, Mini
  styles/           app.css (base), extra.css (v2), alive.css (vibe motion)
apps/site/          vanilla TS marketing site; SITE_BASE env for Pages
apps/desktop/src/   main.js (Electron shell), preload.js (chillNative), server.js (spawns the backend)
```

**The vibe UI, in one paragraph** (the newest, least-obvious piece): `player/vibe.ts` reads the playing audio every frame via a second `AnalyserNode` (decibel domain, calibrated on real masters — see the comments), detects kicks and tempo, and every 2.5 s classifies the song into one of four vibes: `drift / glow / groove / rush`. It writes CSS custom properties (`--beat --bass --energy --treble --sway --tempo`) onto only the few elements that move (`.aura .dock .stage .vibeChip`, via the `alive` ref) so the rest of the app never re-renders. `alive.css` turns those into motion; each vibe sets how far things move (`--swing --swell --kick --lean`). Volume is a `GainNode` **after** the analysers, so lowering the volume never dims the motion. iPhone/Safari and "Calm"/"Off" modes fall back to slow breathing (Settings → Motion). `lib/tint.ts` pulls three colours from the album art (`--tint`, `--tint-2`, `--tint-3`).

---

## 6. Conventions & gotchas

- **Commits:** branch `chillstation-rebuild`; main branch is `main`. Only commit/push when the user asks.
- **Keep the user's data:** never delete `db.sqlite3`, `media/`, or `data/` (their real 151-song library lives in `data/`).
- **Don't expose on the LAN** (`--lan` / `allowPhones`) without reason.
- **Mute playback while testing** — the user listens on this machine.
- **ruff**: line-length 120; migrations/versions excluded. **Web**: `tsc --noEmit` must pass before build.
- **New Alembic migrations** go in `migrations/versions/` as new revisions; `migrate()` runs on every boot (SQLite + Postgres).
- **Postgres portability:** a `before_insert/update` event trims strings to column length (SQLite ignores length, Postgres rejects). Avoid loose `GROUP BY`, use `.nulls_last()` on nullable `ORDER BY`. CI runs the suite on both.
- **Service worker** is disabled inside the Windows app (same-machine server); only the browser/HTTPS web app uses it for offline. It does **not** work in the dev browser pane.
- **Electron in this repo** was hand-extracted once (npm blocked its install script); `electron-builder` needs an exact `electronVersion` (pinned `39.8.10` in `apps/desktop/package.json`).
- **yt-dlp needs a JS runtime** for YouTube: desktop passes Electron-as-node (`CHILL_JS_RUNTIME`), Docker bundles Deno.
- **The frozen server** watches its parent PID (`CHILL_PARENT_PID`) and exits if the app dies, so no orphaned server.

---

## 7. Git state

Branch `chillstation-rebuild`, 2 commits (`488cdec` initial, `6fe1fe0` first rebuild). **All work from this session is uncommitted** — 131 files would be added, none private. Suggested first commit for the next agent to build on:

```
git add -A
git commit -m "ChillStation 2.0: FastAPI + Postgres, React live-vibe UI, Windows app, Docker, CI"
```

Then work the backlog (§2) in order, one feature per branch/PR off `chillstation-rebuild`.
