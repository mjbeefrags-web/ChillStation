# ChillStation roadmap

> **Status (2026):** the move off Django is **done**. FastAPI backend, React web
> app, the live music-reactive UI, the Windows app, Docker and CI all ship on
> branch `chillstation-rebuild`. Django is removed. For the live, authoritative
> backlog and how to build each item, see **[AGENT_HANDOFF.md](AGENT_HANDOFF.md) §2**.
> This file is kept as the original migration plan and design rationale.

Where ChillStation went after the Django version: a **FastAPI** backend, a
**React** frontend, and a **Three.js** visualiser, plus what it takes to make it
something more than one person can use.

Every phase ends with something you can run, so nothing has to switch over in
one big jump.

---

## Why move off Django templates

| Today | Problem | Target |
|---|---|---|
| Server-rendered pages + ~1,800 lines of hand-written JS | Every new feature touches HTML, CSS and JS in three places; in-page navigation is a home-made router | React components with typed state |
| Downloads run in a thread pool inside the web server | A restart drops running downloads; can't scale past one process | A real job queue with workers |
| The browser polls `/api/downloads` every 1.2 s | Wasteful, and progress lags | WebSocket or server-sent events push progress |
| SQLite | Fine for one person; locks under parallel writes | PostgreSQL (SQLite still supported for single-user installs) |
| Static visuals | The "8D" in the library has no visual counterpart | Three.js audio-reactive scenes |

Django isn't the bottleneck for a single user. The move is about the frontend
getting too big for templates and the download pipeline needing to outlive the
web process.

---

## Target architecture

```
┌──────────────────────────── browser / desktop / phone ─────────────────────────────┐
│ React 19 + TypeScript (Vite)                                                       │
│  ├─ TanStack Router + Query   pages, caching, optimistic likes and playlist edits  │
│  ├─ Zustand player store      queue, shuffle, repeat, persisted to IndexedDB       │
│  ├─ Web Audio graph           <audio> → gain → AnalyserNode → (visualiser)          │
│  ├─ React Three Fiber         Three.js scenes driven by the analyser               │
│  └─ Service worker (PWA)      offline playback of cached songs, install to home    │
└───────────────▲─────────────────────────────────────▲──────────────────────────────┘
                │ REST (OpenAPI)                      │ WebSocket /ws/downloads
┌───────────────┴─────────────────────────────────────┴──────────────────────────────┐
│ FastAPI (Python 3.12, async)                                                       │
│  ├─ routers: catalog, library, playlists, downloads, lyrics, auth                  │
│  ├─ SQLModel / SQLAlchemy 2 + Alembic migrations                                   │
│  ├─ Pydantic schemas → generated TypeScript client (openapi-typescript)            │
│  └─ Range-request audio streaming (seeking without full downloads)                 │
└───────────────▲─────────────────────────────────────▲──────────────────────────────┘
                │ enqueue                              │ progress events (Redis pub/sub)
┌───────────────┴──────────────┐        ┌──────────────┴──────────────┐
│ Worker (arq or Celery)       │        │ PostgreSQL / SQLite         │
│  catalog.py + downloader.py  │        │ Redis (queue + pub/sub)     │
│  moved over almost unchanged │        │ media/ on disk or S3/R2     │
└──────────────────────────────┘        └─────────────────────────────┘
```

`radio/catalog.py` and `radio/downloader.py` contain almost no Django code
already. They move to the worker with only the ORM calls swapped.

---

## Phase 1: FastAPI backend next to Django (2–3 weeks)

Goal: every JSON endpoint the frontend uses exists in FastAPI and passes the same tests.

1. New `backend/` package: FastAPI app, SQLModel models mirroring `radio/models.py`.
2. Alembic baseline migration generated from the current schema, so existing
   `db.sqlite3` libraries open without data loss.
3. Port the API one to one (paths below), keeping response shapes identical so
   the current frontend can point at FastAPI unchanged:

   | Django today | FastAPI |
   |---|---|
   | `GET /api/catalog/search` | `GET /api/catalog/search` |
   | `POST /api/downloads/new` | `POST /api/downloads` |
   | `GET /api/downloads` | `GET /api/downloads` + `WS /ws/downloads` |
   | `POST /api/tracks/{id}/like` | `PUT /api/tracks/{id}/like` |
   | `POST /api/playlists/{id}/add` … | `POST /api/playlists/{id}/tracks` … (REST-style) |
   | Django page views | `GET /api/home`, `/api/albums/{id}`, `/api/library` returning JSON |

4. Audio served by a streaming endpoint with HTTP range support.
5. Port `radio/tests.py` to pytest + httpx `AsyncClient`.
6. The starter library moves to a startup hook: on an empty database, enqueue
   ASTROWORLD, Rodeo and Birds In The Trap Sing McKnight, exactly as today.

## Phase 2: job queue and live progress (1–2 weeks)

1. Redis + **arq** (async, lightweight) workers; Celery if we ever need
   scheduling-heavy features.
2. Downloads survive restarts; failed ones retry with backoff (YouTube 403s are
   usually temporary).
3. Progress events go to Redis pub/sub, then a WebSocket, then the React store.
   No more polling.
4. Concurrency limit configurable (`CHILL_WORKERS`), and per-source rate limits.
5. Optional ffmpeg step: loudness normalisation (EBU R128) so songs from
   different uploads play at the same volume; embed cover art and tags.

## Phase 3: React frontend (3–4 weeks)

Rebuild the current UI as components, keeping the design system: night/dusk/haze
colours, Bricolage Grotesque + Figtree, and the album-colour tint.

- **Stack:** Vite, React 19, TypeScript, TanStack Router + Query, Zustand,
  CSS Modules carrying over the tokens from `app.css` (or vanilla-extract).
- **Component map:** `Shell`, `Sidebar`, `Topbar`, `Dock`, `Stage` (full screen),
  `SidePanel` (queue/lyrics), `TrackRow`, `TrackList`, `Card`, `Hero`, `Menu`,
  `Toast`, `Dialog`, `DownloadButton`, `DownloadOptions`.
- **Player:** a single `PlayerProvider` owning one `<audio>` and the Web Audio
  graph; the queue rules from `player.js` (play next, shuffle order, repeat one)
  ported with unit tests (Vitest).
- **Motion:** Framer Motion for shared-element transitions: album art morphing
  from a card into the hero, and from the dock into the full-screen player.
- **Accessibility:** keep today's keyboard shortcuts, focus handling and
  reduced-motion support; add Playwright end-to-end tests.
- Django templates are retired at the end of this phase.

## Phase 4: Three.js visualiser (2 weeks)

The library is full of 8D audio, so the visuals should feel spatial too.

- **React Three Fiber + drei**, fed by an `AnalyserNode` (FFT size 2048) from the player.
- **Scenes**, switchable in the full-screen player:
  1. **Orbit:** the album cover as a floating disc; frequency bands push a ring of
     particles outward. For 8D tracks the particle cloud circles the listener,
     following the left/right balance from a stereo `ChannelSplitter`.
  2. **Horizon:** a low-poly terrain that scrolls toward the camera, its height
     driven by the spectrum, coloured by the album's extracted tint.
  3. **Lava lamp:** metaballs (marching cubes) that swell on kicks. A calm one for
     late nights.
- Beat detection (energy flux) for camera pulses; tempo estimation for particle speed.
- Performance budget: 60 fps on integrated GPUs; a "low power" mode that drops
  to 30 fps and pauses when the tab is hidden; respects `prefers-reduced-motion`.
- Optional: post-processing bloom and chromatic aberration via `@react-three/postprocessing`.

## Phase 5: everywhere (ongoing)

- **PWA:** installable on phones; songs you've played are cached for offline listening.
- **Desktop app:** Tauri wrapper (small, native media keys and tray controls).
- **Multi-user:** accounts (FastAPI Users or Auth.js), each person with their own
  likes and playlists over a shared music folder.
- **Docker Compose:** `api`, `worker`, `redis`, `postgres`, `web` with one
  `docker compose up`, starter albums included.
- **Smart features:** "radio" from a seed song (related artists from the Deezer
  API), crossfade and gapless playback, a ReplayGain-style volume match,
  listening stats ("On repeat" already exists), and a smart shuffle that avoids
  the same artist twice in a row.
- **Sources:** pluggable resolvers so legal free catalogues (Jamendo, Free Music
  Archive, Internet Archive) are tried before YouTube.

---

## Housekeeping before any of this

- **Git history:** the first commit contains about 2.1 GB of songs and two
  movies (890 MB and 737 MB). GitHub rejects files over 100 MB, so that history
  can't be pushed as it is. Rewrite it (or start a fresh history) before the
  first push.
- **Secrets:** `SECRET_KEY` is hard-coded and `DEBUG` is on. Read both from the
  environment before exposing the app beyond your own network.
- **Movies:** the `Movies` model and `movie.html` are unused leftovers. Decide
  whether video belongs in ChillStation or delete them.
- **CI:** a GitHub Actions workflow running `python manage.py test radio` on
  every push.
