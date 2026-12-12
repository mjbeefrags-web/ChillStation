# ChillStation — the project, explained

> Music nurtures the soul. Never pay for music again. Take your music with you
> everywhere — on the web, on your computer, on your phone.

ChillStation is a **self-hosted music library, downloader and player**. You search
for any song, it finds a free copy and files it into your own library, and then
that library plays anywhere you are. One codebase ships three ways: a **desktop
app** (Windows, macOS, Linux), a **Docker image**, and the **web app** that also
installs on a phone as a PWA.

This document is the human-readable tour. For the architecture rationale see
[`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md); for the build/test/release commands and the
current backlog see [`AGENT_HANDOFF.md`](AGENT_HANDOFF.md).

---

## 1. What it does

- **Search any song** — Apple Music, Deezer and Spotify catalogs, no API keys. Paste
  a Spotify / Apple / Deezer / YouTube link too.
- **Download it, free** — yt-dlp finds a copy on YouTube, scored to match, tagged and
  filed into the right album or a playlist. Downloads are persistent: close the app
  mid-download and they resume on the next start.
- **Play it anywhere** — one audio stream URL works in the browser, the desktop app,
  and on a phone (including offline, from the service-worker cache). Proper range
  requests, so seeking works on iPhone/Safari.
- **Bring your own music** — import a folder you already own; the files stay where
  they are.
- **Feel it** — a live, audio-reactive "vibe" UI and a full-screen Three.js visualiser.

### Made for you (the recommender)
A **free, local** recommendation engine — no paid API, no keys, nothing leaves your
machine. It learns from your play history and library (a recency-decayed affinity per
artist and album, nudged by likes and replays) and produces:

- **On your radar** — library songs you'll want right now.
- **Because you listened to X** — auto-built mixes around your favourite artists.
- **Artist radio / Autoplay** — when the queue runs dry it keeps going with songs
  like the current one.
- **New for you** — brand-new songs you *don't own yet*, pulled from your top artists
  via the catalogs, ready to download.

Lives on the **Made for you** page and inside the queue's "Suggested for you" section.

### Other recent touches
- **Right-click any album or single cover** → Play, Shuffle, Play next, Add to queue,
  Go to album — without opening it. (A hover kebab does the same for touch.)
- **Queue**: drag to reorder, an Autoplay toggle, live suggestions.
- **Top tabs**: Music / Podcasts / Audiobooks.
- **Ctrl/Cmd +, −, 0** zooms the whole interface.
- **Recap** ("your year"), **Portrait** (your taste as a personality), **Import** from
  a link or a pasted list, and **Shelves** for podcasts / audiobooks / esoteric.

---

## 2. How it's built

```
          one React client (apps/web)
   browser tab   ·   phone PWA   ·   desktop window
                      │
        REST /api/v1 + SSE events (cookies)
                      │
            FastAPI server (backend/)
   catalog · library · downloads · media (range) · recommend · …
   persistent job queue · SSE bus · device pairing
                      │
        SQLite (WAL)  +  media/ files on disk
```

| Layer | Choice | Why |
|---|---|---|
| Backend | **FastAPI** + SQLAlchemy 2 + Alembic | async I/O, OpenAPI for free, small enough to bundle into an exe |
| Database | **SQLite (WAL)**, Postgres optional | a personal library is one writer; zero services to install |
| Jobs | **DB-backed queue + in-process workers** | downloads survive restarts; no Redis/Celery |
| Live updates | **Server-Sent Events** | one-way is all we need; reconnects itself |
| Client | **React 19 + TypeScript + Vite** | one app for web, phone and desktop |
| Desktop | **Electron** + **PyInstaller** server + **electron-builder** | one installer, no Python needed on the user's PC |

Types flow end to end: FastAPI emits OpenAPI, and the TypeScript client is generated
from it (`npm run gen:api`).

---

## 3. Run it

Needs Python 3.13 and Node 22+.

```bash
pip install -r backend/requirements-dev.txt
npm install

# dev: two terminals
cd backend && python -m chillstation serve --data-dir ../data --port 8765
npm run dev -w apps/web          # open http://localhost:5173/app/

# or Docker
docker compose up -d             # http://localhost:8765
```

Download the desktop app instead from the website:
**https://mjbeefrags-web.github.io/ChillStation/** → Download. (Windows SmartScreen
warns because the build is unsigned — *More info → Run anyway*.)

---

## 4. Updates — push once, users get the new version

Updates are **release-driven**. One command bumps the version everywhere, commits,
tags and pushes:

```bash
npm run release            # 2.0.4 -> 2.0.5 (patch)
npm run release -- minor   # 2.0.4 -> 2.1.0
npm run release -- 2.5.0   # an exact version
```

Pushing the `vX.Y.Z` tag runs [`release.yml`](../.github/workflows/release.yml), which
builds the Windows / macOS / Linux desktop apps and the Docker image and publishes
**one GitHub release**. The installed desktop app checks that release feed, downloads
the new version in the background, and shows an in-app bar:

> **ChillStation X is ready** — *Restart to update.*

One click relaunches straight into the new version (VS Code style). If the user never
clicks, it installs on the next quit.

> **Note:** the app that is *running* controls the update experience, so a brand-new
> in-app prompt only appears for updates shipped *after* the version a user already
> has. Releasing every single commit is deliberately **not** automated — it would burn
> CI and flood users; bump a version when a change is worth shipping.

---

## 5. Privacy and safety

- Your **library, database and media never leave your machine** and are never in git
  (`data/`, `media/`, `db.sqlite3`, `.env` are all ignored).
- The server is **safe on a network**: loopback is trusted only when both the socket
  peer and the Host header are local (blocks DNS-rebinding); other devices must pair
  with a QR code; a hosted instance can require a password.
- The recommender and taste portrait run **locally** — no account, no external calls
  (discovery of new songs is the one best-effort catalog lookup, and degrades to empty
  offline).

---

## 6. Where it's going

Shipped: the three surfaces, downloads, import, the live UI, recap/portrait/shelves,
the recommender, and the update flow above. Next, roughly in order:

1. **Player UX polish** — richer search, more motion, podcast/audiobook playback
   (resume, speed, chapters).
2. **Accounts & auth** — for a shared/hosted instance (self-hosted stays single-user).
3. **Discovery depth** — artist radio, mood mixes, natural-language playlists.
4. **Monetization** — considered honestly: the realistic model is charging for
   *software features* (e.g. an AI taste/analysis tier, multi-device sync, hosting)
   rather than for the music, which keeps it out of the legal and anti-piracy traps
   that come with monetizing downloaded audio. Any ads/subscriptions require a real
   payout identity at the provider — there is no way around that.

See [`AGENT_HANDOFF.md`](AGENT_HANDOFF.md) §6 for the full backlog.
