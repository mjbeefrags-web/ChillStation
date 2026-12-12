# ChillStation system design

> Music nurtures the soul. Never pay for music again. Take your music with you
> everywhere: on the web, on your computer, on your phone.

This document reviews the Django version honestly, then describes the system
that replaces it: a FastAPI backend, one React client that runs in three places
(browser, phone, Windows), and the delivery pipeline around them.

---

## 1. Review of the Django version

The Django rebuild worked for one person on one computer. As a product that
"goes everywhere", it fell short in these places:

| # | Problem | Why it matters |
|---|---|---|
| 1 | **Downloads ran in a thread pool inside the web server.** A restart marked every running download as failed. | Closing the app loses work. On a laptop that sleeps, that's every day. |
| 2 | **The browser polled `/api/downloads` every 1.2 s.** | Wasted requests, laggy progress, and a phone's battery pays for it. |
| 3 | **Two renderers for the same data.** Pages were Django templates, but the player, menus and search were hand-written JS that rebuilt the same rows from JSON. A home-made router swapped HTML fragments. | Every feature was written twice; the two copies drifted. |
| 4 | **No API contract.** RPC-style POSTs (`/playlists/3/delete`), untyped JSON. | Nothing else (a phone, a desktop shell, a script) could safely build on it. |
| 5 | **No security at all**, and `ALLOWED_HOSTS = *` to make phones work. Hard-coded `SECRET_KEY`, `DEBUG = True`. | Anyone on the same Wi-Fi could delete your playlists or make your PC download things. |
| 6 | **Audio served by Django's dev static handler**, which doesn't support HTTP range requests well. | Seeking breaks on iPhone/Safari, which needs `206 Partial Content`. |
| 7 | **"Install" meant Python + pip + git.** | "Any device" really meant "any developer's device". |
| 8 | **Side effects in GET.** Opening the home page started the starter-album download. | Crawlers, prefetches and health checks could trigger downloads. |
| 9 | **Library = only what the app downloaded.** No way to import the music folder you already have. | Desktop users already own music. |
| 10 | **No offline mode.** | "Take your music with you" fails the moment the phone leaves Wi-Fi. |

---

## 2. Goals

1. **One codebase, three surfaces.** The same React client is the web app, the
   installable phone app (PWA) and the Windows app's UI.
2. **Local first.** Your library lives on your machine. The server is a small
   process you own: inside the Windows app, in Docker, or `python -m chillstation`.
3. **Downloads survive anything.** Persisted jobs that resume after a restart,
   pushed live to every open client.
4. **Safe on a network.** Nothing on the LAN can touch your library without
   being paired first.
5. **Typed contract.** OpenAPI from FastAPI, TypeScript types generated from it.

---

## 3. Architecture

```
            ┌──────────────── one React client (apps/web) ────────────────┐
            │  browser tab        phone (PWA, offline)     Windows window  │
            └──────┬───────────────────────┬──────────────────────┬───────┘
                   │ REST /api/v1 + SSE /api/v1/events (cookies)  │ preload bridge
                   │                                              ▼
                   │                                   ┌─────────────────────┐
                   │                                   │ Electron main       │
                   │                                   │ (apps/desktop)      │
                   │                                   │ tray, taskbar,      │
                   │                                   │ hotkeys, protocol,  │
                   │                                   │ mini player, update │
                   │                                   └──────────┬──────────┘
                   ▼                                              │ spawns
   ┌──────────────────────────────────────────────────────────────▼──────────┐
   │ FastAPI server (backend/chillstation)                                     │
   │  api/        catalog · library · playlists · downloads · lyrics ·         │
   │              media (range streaming) · system · devices · suggestions     │
   │  services/   catalog (Apple, Deezer, Spotify; TTL cache) · matcher        │
   │              (YouTube scoring) · downloader · library ops · scanner       │
   │              (import folders, read tags) · lyrics · starter · legacy      │
   │  jobs.py     persistent queue → N workers (threads for yt-dlp)            │
   │  events.py   in-process pub/sub → Server-Sent Events                       │
   │  security.py localhost bootstrap · device pairing · optional password     │
   └──────────────┬───────────────────────────────────────┬──────────────────┘
                  │ SQLAlchemy 2 + Alembic                 │ files
          SQLite (WAL) in data dir                 media/ (downloads, covers)
                                                   + folders you imported, in place
```

### Why these choices

| Decision | Chosen | Instead of | Reason |
|---|---|---|---|
| Backend | **FastAPI** + Uvicorn | Django | Async I/O for SSE and streaming, OpenAPI for free, small enough to bundle into a desktop exe. |
| ORM / migrations | **SQLAlchemy 2** (typed) + **Alembic** | SQLModel | Mature, explicit, no extra layer; Alembic upgrades existing libraries automatically on start. |
| Database | **SQLite in WAL mode** | Postgres | A personal library is one writer; WAL lets readers stream while downloads write. Postgres stays possible via `CHILL_DATABASE_URL`. |
| Job queue | **Persistent table + in-process workers** | Redis + Celery/arq | Zero extra services, so the Windows app is one install. Jobs resume after restarts. A Redis backend fits behind the same interface if we ever run many workers. |
| Live updates | **Server-Sent Events** | WebSockets, polling | One-way is all we need; SSE reconnects by itself and passes through proxies. |
| Client | **React 19 + TypeScript + Vite** | Templates, Next.js | One SPA works from a file server, a phone and Electron. No SSR needed for a private library. |
| Server state | **TanStack Query** | Hand-rolled fetch | Caching, invalidation from SSE events, optimistic likes. |
| Player state | **Zustand** | Redux, Context | Small, works outside React (media keys, Electron commands). |
| Visuals | **Three.js**, lazy-loaded | — | Audio-reactive full-screen visualiser; only downloaded when opened. |
| Phone | **PWA** with a service worker | React Native | Installable from the browser, offline albums, no app store. |
| Desktop | **Electron** | Tauri | Ships Chromium (one rendering engine to test), full Windows taskbar APIs, and its bundled Node runs yt-dlp's YouTube challenge solver, so users need nothing else installed. |
| Packaging | **PyInstaller** (server) + **electron-builder** (NSIS) | — | One `ChillStation-Setup.exe`; no Python needed on the user's PC. |

---

## 4. Key flows

### Download a song

```
client ──POST /api/v1/downloads {songs, target, variant}──► API
API: validate → insert DownloadJob rows (status=queued) → jobs.submit(ids) → 202
worker: queued → searching (YouTube, scored) → downloading (progress) → saving → done
        each change → events.publish("job", JobOut) ──SSE──► every client
client: TanStack Query cache updated in place; finished job → invalidate library
Windows: taskbar progress bar + "Saved to ASTROWORLD" notification
```

Restart in the middle? On startup, jobs still `queued/searching/downloading/saving`
go back to `queued` and run again. Nothing is lost.

### Play a song anywhere

```
<audio src="/api/v1/tracks/42/stream">  ──Range: bytes=…──►  FileResponse (206)
```

The same URL works in the browser, in Electron, and on the phone. A phone that
saved an album offline answers the same URL from its service-worker cache,
including range requests.

### Pair a phone

```
Windows app ▸ Settings ▸ Connect a phone → POST /api/v1/devices/pairing
   → { url: "http://192.168.1.4:8765/pair?code=K7Q2-9F", expires_in: 300 } → QR code
phone scans → GET /pair?code=… → server checks code (single use, 5 min)
   → creates Device, sets HttpOnly SameSite=Lax cookie → redirect /app/
```

| Who | How they get in |
|---|---|
| The computer running the server | Trusted automatically, but only when both the socket peer **and** the `Host` header are loopback (blocks DNS-rebinding attacks). |
| Phones and other computers on your network | Pair with a QR code from a trusted device. Revoke any device in Settings. |
| A server you host online (Docker) | `CHILL_PASSWORD`, or the one-time setup link printed in the logs on first start. |

Every mutating request also needs `Content-Type: application/json` (FastAPI's
strict content type), which forces a CORS preflight that other websites fail.

---

## 5. Data model

```
Album(id, title, artist, year, cover_path, external_id, created_at)
Track(id, album_id→Album, title, artist, duration, file_path, is_8d, track_number,
      liked, liked_at, play_count, last_played, source[download|import|upload],
      source_url, external_id, created_at)
Playlist(id, name, description, created_at, updated_at)
PlaylistItem(id, playlist_id, track_id, position, added_at)
DownloadJob(id, title, artist, album, album_artist, album_external_id, artwork_url,
      duration, track_number, year, external_id, direct_url, variant, playlist_id,
      status, progress, message, matched_url, matched_title, track_id, attempts,
      created_at, updated_at)
Device(id, name, token_hash, created_at, last_seen)
LibraryFolder(id, path, watch, last_scanned)          -- imported folders
Suggestion(id, title, body, kind, votes, status, created_at)  -- feature board
SuggestionVote(suggestion_id, voter)                  -- one vote per voter
```

`Track.file_path` is either relative to the media folder (downloads) or an
absolute path inside an imported folder (files stay where you keep them).

---

## 6. API surface (v1)

All under `/api/v1`. Full schema at `/api/docs`.

| Area | Endpoints |
|---|---|
| System | `GET /health`, `GET /system` (version, mode, features, LAN address), `GET /events` (SSE) |
| Catalog | `GET /catalog/search?q=`, `GET /catalog/albums/{key}` |
| Library | `GET /home`, `GET /library`, `GET /search?q=`, `GET /albums/{id}`, `GET /tracks?ids=`, `PUT /tracks/{id}/like`, `POST /tracks/{id}/played`, `DELETE /tracks/{id}`, `POST /library/upload`, `POST /library/folders`, `GET /library/folders` |
| Media | `GET /tracks/{id}/stream` (range), `GET /albums/{id}/cover`, `GET /lyrics/{track_id}` |
| Playlists | `GET/POST /playlists`, `GET/PATCH/DELETE /playlists/{id}`, `POST /playlists/{id}/tracks`, `DELETE /playlists/{id}/tracks/{track_id}`, `PUT /playlists/{id}/order`, `GET /playlists/{id}/export.m3u8` |
| Downloads | `GET /downloads`, `POST /downloads`, `POST /downloads/{id}/retry`, `POST /downloads/{id}/cancel`, `DELETE /downloads/finished` |
| Devices | `GET /devices`, `POST /devices/pairing`, `DELETE /devices/{id}`, `GET /pair?code=` (page) |
| Suggestions | `GET /suggestions`, `POST /suggestions`, `POST /suggestions/{id}/vote` (public, rate-limited) |

---

## 7. Delivery

| Artifact | Built by | Where it goes |
|---|---|---|
| Website (`apps/site`) | `pages.yml` | GitHub Pages |
| Web app (`apps/web`) | `ci.yml`, bundled into the server | Served at `/app/` by every server |
| Windows installer | `release.yml` on a `v*` tag (windows-latest): PyInstaller + electron-builder | GitHub Releases, `ChillStation-Setup.exe`; the app auto-updates from there |
| Docker image | `release.yml` | `ghcr.io/<owner>/chillstation` |
| Tests | `ci.yml` on every push | pytest (backend), `tsc` + build (web, site) |

---

## 8. What's deliberately not here yet

- **Multiple user accounts.** One library per server. Devices are the unit of
  access. Accounts are the next step if friends share one server.
- **Redis/Postgres.** Supported by the interfaces, not needed for a personal library.
- **Signed desktop builds.** macOS (Apple silicon) and Linux (x64) installers are
  built and attached to each release, but all platforms are unsigned for now.
