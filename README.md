# Festi

**Your music library, with a festival inside.** Festi keeps your music on a computer you own and plays it on every
device you have. Then it puts you in the pit for it: a 3D festival, timed to the song, that you stand inside.

![Inside the crowd at a drop](docs/screenshots/festi-pit.jpg)

**[Open the website](https://mjbeefrags-web.github.io/FestiFy/)** to walk into the festival in your browser, open
your station, or download the apps.

Festi is what ChillStation is called from version 3. The library, settings and paired phones carry over. The repository,
the data folder and the `CHILL_` settings keep their old names, so nothing you've set up breaks.

## Get it

| For | Download |
|---|---|
| Windows 10 and 11 | [Festi-Setup.exe](https://github.com/mjbeefrags-web/FestiFy/releases/latest/download/Festi-Setup.exe) |
| Android 8 and newer | [Festi.apk](https://github.com/mjbeefrags-web/FestiFy/releases/latest/download/Festi.apk) |
| macOS 12 and newer, Apple silicon | [Festi.dmg](https://github.com/mjbeefrags-web/FestiFy/releases/latest/download/Festi.dmg) |
| Linux, 64-bit | [Festi.AppImage](https://github.com/mjbeefrags-web/FestiFy/releases/latest/download/Festi.AppImage) |
| iPhone and iPad | No download: open your station in Safari, then Share, Add to Home Screen |

The computer apps hold the library and run everything. Phones and browsers connect to them. None of the apps are signed
by a store, so Windows, macOS and Android ask you to confirm the first time.

**Connect a phone:** in Festi on your computer, open Settings and choose Connect a phone. Scan the code with the camera,
or type the address and code into the Android app. To reach your music away from home, follow
[REMOTE-ACCESS.md](REMOTE-ACCESS.md). It's free.

**Run it on a server:**

```bash
docker compose up -d               # http://localhost:8765
docker compose logs chillstation   # prints the link that pairs your first browser
```

Use PostgreSQL instead of the built-in SQLite with `docker compose --profile postgres up -d`.

## What it does

- **The festival.** Walk, look round, jump, push, get carried over the crowd. Festi studies each song once, on your own
  machine, so the show knows every beat and when the drop is coming. "Run it back" takes a drop again from just before
  it, on the beat. The stage, the performer, the dancers and the crowd were modelled and animated in Blender, and the
  [files are here](art/festival). Photosafe is on by default and limits strobes to three flashes a second.
- **A show for every song.** Each song gets its own lights, screens, sky, cameras and big moments, timed to its recording.
  The **control desk** shows every cue and lets you change it, take over by hand, or play a 21-song headline set from
  your library. [How it was designed](docs/PRODUCTION_BIBLE.md).
- **Your library.** Search songs, albums and artists across the Apple Music, Deezer and Spotify catalogs, or paste a
  link. Festi finds a free copy, tags it and files it. It also plays the music folders you already have.
- **The sound.** One loudness for every song, a true-peak limiter, crossfade, an equaliser that adapts, and room for
  headphones.
- **On the desktop.** Media keys, a tray icon, a mini player, automatic updates.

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
npm run typecheck && npm test && npm run build
```

Monorepo layout:

| Path | What |
|------|------|
| `backend/` | FastAPI server (SQLAlchemy 2, Alembic, SQLite **or** PostgreSQL, yt-dlp) |
| `apps/web/` | React 19 + Vite 7 player (the web app and the window inside the desktop app) |
| `apps/site/` | The website (GitHub Pages) |
| `apps/desktop/` | Electron app for Windows, macOS and Linux: the server and the web app together |
| `apps/android/` | Android app: a small Java shell around the web app |

See **[docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md)** for the architecture and
**[docs/AGENT_HANDOFF.md](docs/AGENT_HANDOFF.md)** to pick up the roadmap.

---

## Deploy it (free)

PostgreSQL on Neon/Supabase, the backend+web container on Render/Railway/Fly, the
website on GitHub Pages. Step by step in **[docs/DEPLOY.md](docs/DEPLOY.md)**.

---

## A note on music and copyright

Festi downloads audio from public sources for personal use, the way a
browser extension or `yt-dlp` does. You are responsible for how you use it and
for the rights in your country. Support the artists you love. A **public** hosted
instance should run in browse-and-preview mode (`CHILL_DOWNLOADS=false`) unless the
operator has the rights to do otherwise.

## License

[MIT](LICENSE).
