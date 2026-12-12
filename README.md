# ChillStation

> **Music nurtures the soul. Never pay for music again.**
> Take your music with you — on the web, on your computer, on your phone.

ChillStation is a self-hosted music library, downloader and player. Search for any
song (Spotify / Apple Music / Deezer catalog), press download, and it finds the
audio on YouTube, saves it, and files it into the right album or a playlist you
pick. Your library lives on **your** machine. No songs ship with the app; a fresh
install can download three starter albums on first launch so there's something
playing straight away.

![Home](docs/screenshots/after-home.png)

The player is **alive**: the room takes on the colours of the album art and moves
with the music — drifting, glowing, grooving or rushing with the beat. (Settings →
Motion to calm it or turn it off.)

---

## Get it

### Desktop app
Download the build for your computer from the [latest release](https://github.com/mjbeefrags-web/ChillStation/releases/latest):
**ChillStation-Setup.exe** (Windows 10/11 x64), **ChillStation.dmg** (macOS 12+,
Apple silicon) or **ChillStation.AppImage** / **ChillStation.deb** (Linux x64).
Run it and you're done. The desktop app adds a tray icon, an always-on-top mini
player, global media hotkeys, taskbar controls, "open a music file with
ChillStation", jump-list tasks and automatic updates. It runs its own local
server — nothing else to install. The builds are unsigned, so Windows and macOS
show a first-launch warning.

### Self-host with Docker
```bash
docker compose up -d           # → http://localhost:8765
docker compose logs chillstation   # the first-visit pairing link is printed here
```
Use PostgreSQL instead of the built-in SQLite with `docker compose --profile postgres up -d`.

### Web app
Any browser pointed at a running station. On your phone, add it to the home
screen for a full-screen, offline-capable app (offline needs HTTPS — put it
behind a reverse proxy with a certificate).

---

## Develop

Needs **Python 3.13** and **Node 22+**.

```bash
pip install -r backend/requirements-dev.txt
npm install

# backend + web app (two terminals; or use .claude/launch.json)
cd backend && python -m chillstation serve --data-dir ../data --port 8765
npm run dev -w apps/web

# verify what CI runs
cd backend && ruff check chillstation tests && pytest
npm run typecheck && npm run build
```

Monorepo layout:

| Path | What |
|------|------|
| `backend/` | FastAPI server (SQLAlchemy 2, Alembic, SQLite **or** PostgreSQL, yt-dlp) |
| `apps/web/` | React 19 + Vite 7 player (the web app and the window inside the desktop app) |
| `apps/site/` | Marketing website (GitHub Pages) |
| `apps/desktop/` | Electron Windows app that wraps the server + web app |

See **[docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md)** for the architecture and
**[docs/AGENT_HANDOFF.md](docs/AGENT_HANDOFF.md)** to pick up the roadmap.

---

## Deploy it (free)

PostgreSQL on Neon/Supabase, the backend+web container on Render/Railway/Fly, the
website on GitHub Pages. Step by step in **[docs/DEPLOY.md](docs/DEPLOY.md)**.

---

## A note on music and copyright

ChillStation downloads audio from public sources for personal use, the way a
browser extension or `yt-dlp` does. You are responsible for how you use it and
for the rights in your country. Support the artists you love. A **public** hosted
instance should run in browse-and-preview mode (`CHILL_DOWNLOADS=false`) unless the
operator has the rights to do otherwise.

## License

[MIT](LICENSE).
