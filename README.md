# ChillStation

Something to listen to when you don't have Spotify. ChillStation is a
self-hosted music player that runs on your own computer. You search for any song
on Apple Music, Deezer or Spotify, press download, and it finds the audio on
YouTube, saves it, and files it into the right album or a playlist you pick.

![Home](docs/screenshots/after-home.png)

## Start it on any device

You need **Python 3.11+** and an internet connection. The repository holds only
the software (about 350 KB). No songs ship with it.

```powershell
git clone https://github.com/mjbeefrags-web/ChillStation.git
cd ChillStation
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 0.0.0.0:8000
```

Open <http://127.0.0.1:8000>. On first launch the library is empty, so
ChillStation downloads three starter albums in the background:

- **ASTROWORLD** (Travis Scott, 17 songs)
- **Rodeo** (Travis Scott, 16 songs)
- **Birds In The Trap Sing McKnight** (Travis Scott, 14 songs)

Songs start appearing on the home page within a minute. All 47 take a few
minutes, depending on your connection. A banner on the home page shows
progress, and the Downloads page shows each song.

![Fresh install](docs/screenshots/after-fresh-install.png)

To listen from your phone, keep the server running with `0.0.0.0:8000` and open
`http://<your computer's IP>:8000` on any device on the same Wi-Fi.

Prefer the terminal? `python manage.py starter_library` downloads the starter
albums in the foreground with a progress counter. To start with an empty
library instead, set `CHILL_STARTER=0` before running the server.

## What you can do

**Listen**
- Albums, playlists, Liked songs and a library view with filters.
- Shuffle, repeat (off / all / one), "Play next" and "Add to queue".
- The music keeps playing while you move between pages.
- Full-screen player with large artwork; press `F`.
- Synced lyrics that follow the song (from [LRCLIB](https://lrclib.net)); click a line to jump to it.
- Sleep timer (15, 30, 45, 60 minutes or end of song) with a fade-out.
- Picks up where you left off after a reload, at the same song and position.
- Media keys and lock-screen controls work.
- Keyboard shortcuts; press `?` to see them all.

**Get new music**
- Search Apple Music, Deezer and Spotify at once. Originals rank above remixes and covers.
- Paste a link: Spotify, Apple Music or Deezer songs, albums and playlists, or a YouTube video.
- Preview 30 seconds before downloading.
- Choose where downloads go: the song's own album, an existing playlist, or a new one.
  A pasted Spotify playlist becomes a playlist with the same name.
- Choose the version: **Original** or **8D audio**.
- Two downloads run at a time, with live progress on every download button and on the Downloads page.
- Songs you already have aren't downloaded twice.

**Organise**
- Create, rename, reorder (drag and drop) and delete playlists.
- Right-click any song, or use its ⋯ button, for Play next, Add to playlist, Like and Go to album.
- The Django admin at `/admin/` still works for manual edits.

## How downloading works

```
search box ──► Apple Music + Deezer search APIs (no keys needed)
pasted link ─► Spotify embed page / Apple lookup / Deezer API
                         │
                         ▼  title, artist, album, cover, length, track number
               DownloadJob (database row, shown on the Downloads page)
                         │  background worker, 2 at a time
                         ▼
               yt-dlp searches YouTube for "artist - title audio",
               scores the top 10 results on length, artist, "Topic"
               channels and words like live/remix/cover, then
               downloads the best one's audio (m4a)
                         │
                         ▼
               Track saved to media/tracks/, cover to media/album_cover/,
               filed into its album (created if new) and your playlist
```

Downloads are for personal listening. Downloading copyrighted music from YouTube
is against YouTube's terms and may be illegal where you live. You're responsible
for what you download.

## Project layout

```
ChillStation/                 Django project settings and root URLs
radio/
  models.py                   Album, Track, Playlist, PlaylistItem, DownloadJob
  views.py                    Pages and the JSON API used by the frontend
  catalog.py                  Apple Music / Deezer / Spotify search and link parsing
  downloader.py               YouTube matching and the background download queue
  starter.py                  First-launch starter albums
  context_processors.py       Sidebar data on every page
  templatetags/chill.py       mm:ss, runtime and cache-busted static URLs
  management/commands/        enrich_library, starter_library
  templates/radio/            Pages and partials (sidebar, player, track row, …)
  static/radio/css/app.css    The whole design system
  static/radio/js/app.js      In-page navigation, menus, search, downloads, playlists
  static/radio/js/player.js   Audio engine, queue, lyrics, full-screen player, sleep timer
  tests.py                    26 tests (no network needed)
docs/
  PROJECT_REPORT.md           What the project was before and after the rebuild
  ROADMAP.md                  Plan for FastAPI + React + Three.js
  screenshots/
```

## API

All endpoints return JSON. POST endpoints take a JSON body and need the CSRF
token (the pages send it automatically).

| Method | Path | What it does |
|---|---|---|
| GET | `/api/catalog/search?q=` | Search the catalogs, or resolve a pasted link |
| GET | `/api/lyrics/<track>` | Synced and plain lyrics for a library song |
| GET | `/api/downloads` | Recent download jobs and how many are running |
| POST | `/api/downloads/new` | Queue songs: `{songs: [...], playlist?, newPlaylist?, variant?}` or `{url}` |
| POST | `/api/downloads/<id>/retry` | Try a failed download again |
| POST | `/api/downloads/clear` | Remove finished and failed jobs from the list |
| GET | `/api/tracks?ids=1,2` | Track details for the player |
| POST | `/api/tracks/<id>/like` | Like or unlike: `{liked?: bool}` |
| POST | `/api/tracks/<id>/played` | Count a play; also stores the length for old uploads |
| GET | `/api/playlists` | All playlists |
| POST | `/api/playlists/new` | `{name, description?, tracks?}` |
| POST | `/api/playlists/<id>/update` | `{name?, description?}` |
| POST | `/api/playlists/<id>/add` | `{tracks: [ids]}` |
| POST | `/api/playlists/<id>/remove` | `{track: id}` |
| POST | `/api/playlists/<id>/reorder` | `{tracks: [ids in order]}` |
| POST | `/api/playlists/<id>/delete` | Delete the playlist (songs stay) |

## Settings

| Environment variable | Default | Meaning |
|---|---|---|
| `CHILL_STARTER` | `1` | `0` turns off the first-launch starter albums |
| `CHILL_ALLOWED_HOSTS` | `*` | Comma-separated hosts allowed to open the app |

## Useful commands

```powershell
python manage.py test radio              # run the test suite
python manage.py starter_library         # download the starter albums now
python manage.py enrich_library          # fill in song lengths and album artists for old uploads
python manage.py createsuperuser         # then open /admin/
```

## Troubleshooting

- **Page looks broken after an update:** press Ctrl + F5 once. Static files are
  versioned now, so this shouldn't come back.
- **A download says "HTTP Error 403":** YouTube refused that stream. Press the
  retry button on the Downloads page. Updating yt-dlp often helps:
  `pip install -U yt-dlp`.
- **"No close match found on YouTube":** paste a YouTube link for the song into
  the search box and download it directly.
- **Optional extras:** installing [ffmpeg](https://ffmpeg.org) lets yt-dlp tidy
  up the audio files. Installing [Deno](https://deno.com) lets yt-dlp read
  YouTube pages the way it prefers. Both are optional; downloads work without them.
