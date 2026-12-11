# ChillStation: before and after

A record of what the project was at the first commit (`488cdec Initial commit`)
and what it is after the rebuild. Screenshots are in [`screenshots/`](screenshots/).

---

## In one paragraph

**Before:** a Django app called "Applefy" that showed album covers in a grid and
played the MP3 files you had uploaded through the admin, using the browser's
built-in audio bar. There was no search, no playlists, no way to get new music,
and the 2.3 GB of songs and movies lived inside the git repository.

**After:** ChillStation, a full music player. It searches Apple Music, Deezer and
Spotify, downloads any song from YouTube with one click, files it into the right
album or playlist, and plays it all with a queue, synced lyrics, a full-screen
view and a sleep timer. The repository is 364 KB of software, and a fresh install
downloads three Travis Scott albums by itself on first launch.

---

## Side by side

| | Before | After |
|---|---|---|
| Name | Applefy | ChillStation |
| Pages | Album grid, album page | Home, Search, Library, Album, Playlist, Liked songs, Downloads, Catalog album |
| Get new music | Upload files in `/admin/` | Search or paste a link, press Download |
| Music sources | None | Apple Music, Deezer, Spotify (search and links), YouTube (audio) |
| Playlists | "New Playlist (soon)" button, no feature | Create, rename, reorder by drag, delete, add from any menu |
| Liked songs | A fake album named "Liked songs" | A real ♥ on every song, migrated from the old album |
| Player | Browser's default `<audio>` bar | Custom dock: seek, volume, shuffle, repeat, queue, lyrics, full screen, sleep timer |
| Navigation | Full page reload; music stops | In-page navigation; music keeps playing |
| Lyrics | None | Synced lyrics from LRCLIB, click a line to jump |
| Resume | None | Same song and position after a reload |
| Phone layout | Not designed | Bottom tab bar, compact player, tested at 390 px |
| Keyboard | None | Space, ←/→ (seek), Shift+←/→ (skip), ↑/↓, L, F, S, R, M, Q, `/`, `?` |
| Fresh install | Empty, or a 2.3 GB clone | 364 KB clone, starter albums download on first launch |
| Tests | 0 (empty file) | 26, no network needed |
| Docs | None | README, this report, roadmap |

---

## Before: the original project

![Original home page](screenshots/before-original-home.png)

### What was there

```
ChillStation/settings.py   Django 4.2, SQLite, ALLOWED_HOSTS = 3 fixed IPs
radio/models.py            Album(name, cover), Track(album, title, file, is_8d, order)    22 lines
radio/views.py             home, album_detail                                             11 lines
radio/urls.py              "" and album/<pk>/                                              9 lines
radio/admin.py             Album with a Track inline                                      10 lines
radio/tests.py             empty                                                           3 lines
templates/radio/
  base.html, index.html, album_detail.html,
  partials/navbar.html, partials/player.html,
  movie.html (not linked from anywhere)
static/radio/css/app.css   blue/green glow theme                                         289 lines
static/radio/js/player.js  play a row, prev/next                                         122 lines
media/                     ~110 songs (MP3), 9 covers, 2 movies (1.6 GB)          about 2.3 GB
db.sqlite3                 7 albums, 86 songs                                           tracked in git
```

### How it worked

- You added an album and its songs in the Django admin, uploading each file.
- The home page listed albums. Clicking one showed its songs. Clicking a song
  played it in the browser's own audio control at the bottom.
- "Search", "Library", "Shuffle" and "New Playlist" were buttons labelled
  "(soon)" that did nothing.
- Every track defaulted to "8D", because the collection was mostly 8D audio
  rips.
- Moving to another page reloaded everything and stopped the music.

### Problems found during inspection

1. **The repository held the music.** About 2.1 GB of songs and two films (890 MB
   and 737 MB) were committed. GitHub refuses files over 100 MB, so this
   couldn't be pushed, and nobody else could use the app without downloading
   your whole collection.
2. **The database was committed**, with your personal library in it, so every
   clone pointed to songs that might not exist on that machine.
3. **A migration referred to a removed model.** Migration `0003` created a
   `Movies` table that no longer existed in `models.py`, so `makemigrations`
   wanted to delete it.
4. **Stray tables** (`radio_communitypost`, `radio_featureflag`,
   `radio_siteasset`, `radio_communityvote`) were in the database with no
   migrations or models.
5. **Liked songs was an album**, so a song couldn't be in its real album and
   also be liked.
6. **No song lengths or artists** were stored; most songs showed only a title.
7. **Unfinished redesign.** Uncommitted work had started a Spotify-style
   "Applefy" look (sidebar, top bar, a 1,155-line stylesheet) but wasn't
   wired up. Its screenshot is kept as `screenshots/before-redesign-in-progress.png`.
8. `__pycache__` files were committed; there was no `requirements.txt`,
   `.gitignore` or README.

---

## After: what was built

![Home](screenshots/after-home.png)

### 1. Research: what Spotify and Apple Music do

Before redesigning, I went through the patterns the big streaming apps share and
kept the ones that suit a personal library:

- A persistent **left sidebar** with your library, and a **player dock** that
  never leaves the screen.
- **Music keeps playing** while you browse.
- A **"Play next" / "Add to queue"** split, and a visible queue you can open.
- **Right-click menus** on every song.
- **Synced lyrics** (Spotify, Apple Music) and a **full-screen "Now playing"**
  view that takes its colour from the album art (Apple Music).
- **Search that mixes your library with the catalogue** (Spotify's "Top result"
  layout).
- **Sleep timer** and **resume where you left off** (both apps on mobile).

### 2. New design

The look is "a late-night listening room": warm and dim rather than a clone of
Spotify's green or Apple's red.

| Token | Colour | Use |
|---|---|---|
| night | `#15131C` | Page background |
| dusk | `#1E1B28` | Panels |
| haze | `#2E2A3B` | Borders, hover |
| moon | `#EEEAF4` | Text |
| fog | `#9A94AB` | Secondary text |
| lamp | `#FFB45E` | The one accent: play, download, active states |

- **Fonts:** Bricolage Grotesque for headings, Figtree for everything else.
- **The signature detail:** the page and the full-screen player take on a tint
  sampled from the current album cover, and it fades between songs.
- **Motion:** page transitions, the dock's progress, download rings and dialogs
  animate; everything respects "reduce motion".
- **Accessible:** visible keyboard focus, labelled buttons, live regions for
  toasts and progress, and real `<dialog>` elements.

| Album | Search | Phone |
|---|---|---|
| ![](screenshots/after-album.png) | ![](screenshots/after-search.png) | ![](screenshots/after-mobile.png) |

### 3. Search any song and download it

This was the main feature you asked for.

1. **Search** queries Apple Music and Deezer in parallel (both are free and need
   no keys), merges the results, removes duplicates, and ranks originals above
   remixes, covers, sped-up and 8D versions unless you searched for those.
2. **Paste a link** from Spotify, Apple Music, Deezer or YouTube: a song, a whole
   album or a whole playlist. Spotify links are read from Spotify's public embed
   page, so no Spotify account is needed.
3. Press **Download**. A background worker:
   - fills in missing details (album, year, track number, cover) from Apple Music;
   - searches YouTube for the song and scores the top 10 results on length
     (within a few seconds), artist name, official "Topic" channels, and words
     like *live*, *remix* or *cover* that you didn't ask for;
   - downloads the best match's audio with `yt-dlp`;
   - tags it, measures its length, saves the cover, and files it into the album
     (creating it if needed) and any playlist you picked.
4. **Options** before downloading: save to the song's album, an existing playlist,
   or a new playlist; **Original** or **8D** version.
5. **Progress** shows live on every download button, in the top-bar badge and on
   the Downloads page, where failed songs can be retried.

Tested for real: "Blinding Lights" matched *The Weeknd - Blinding Lights
(Official Audio)* and played with synced lyrics; a Spotify playlist link
resolved to 50 songs; an Apple Music album link resolved to 17.

### 4. The player

`player.js` was rewritten from 122 to 733 lines:

- Queue with "Play next" and "Add to queue", shuffle that keeps the current song,
  and repeat (off / all / one).
- Queue and lyrics side panel; synced lyrics scroll and highlight line by line.
- Full-screen stage with large art and the album tint.
- Sleep timer: 15, 30, 45 or 60 minutes, or end of song, with a fade-out.
- Saves the queue, song, position, volume, shuffle and repeat to the browser,
  and resumes after a reload.
- Media Session support, so headphone buttons and the lock screen work.
- Counts plays, which drive "On repeat" and "Jump back in" on the home page.

### 5. Data model

| Model | Before | After |
|---|---|---|
| Album | name, cover | + artist, year, catalogue ID |
| Track | album, title, file, is_8d, order | + artist, duration, liked, play count, last played, source (upload/YouTube), source URL, catalogue ID |
| Playlist | — | name, description, ordered songs |
| PlaylistItem | — | playlist, song, position |
| DownloadJob | — | song details, status, progress, matched video, resulting song |

Migrations `0004` (new fields and models) and `0005` (turns the old "Liked
songs" album into real likes) run on existing databases without losing
anything. `manage.py enrich_library` filled in lengths for all 86 old songs and
the artist and year for four albums.

### 6. Works on any device, starts with music

You asked for a fresh install that already has ASTROWORLD, Rodeo and Birds In
The Trap Sing McKnight, without shipping your heavy collection.

- `.gitignore` keeps `media/` and `db.sqlite3` out of git. Your files are still
  on your disk; they're just no longer committed.
- On first launch, `radio/starter.py` sees an empty library and queues all 47
  songs of the three albums. The home page shows a progress banner and fills in
  as songs finish.
- `python manage.py starter_library` does the same from the terminal.
  `CHILL_STARTER=0` turns it off.
- `ALLOWED_HOSTS` accepts any host by default, so phones on the same Wi-Fi can
  open `http://<computer-ip>:8000`.

![Fresh install](screenshots/after-fresh-install.png)

**Verified on a clean copy** of exactly what's committed: migrate, run, open the
home page. Within a minute songs started appearing; at the time of writing 29 of
47 were done, 15 were still downloading, and 3 had failed (two YouTube 403
errors, now retried automatically once, and one song with no confident match).
Failed songs can be retried from the Downloads page.

### 7. Bugs fixed along the way

| Bug | Fix |
|---|---|
| Album pages crashed when an album had no cover | `Album.cover_url` returns an empty string instead of raising |
| Deezer returned artist names in Arabic | Send `Accept-Language: en-US` |
| A remix replaced the original in search results | Keep bracketed text when de-duplicating |
| Enter in a dialog pressed Cancel | Cancel is no longer a submit button |
| Page looked broken after updates | Static files get `?v=<modified time>` so browsers fetch new versions |
| A restart marked new downloads as failed | Only jobs from before the restart are marked failed |
| One-off YouTube 403 errors failed a download | Retry once with a fresh extraction |

### 8. Files

```
added     radio/catalog.py               367 lines   Apple / Deezer / Spotify search and links
added     radio/downloader.py            431 lines   YouTube matching, download queue
added     radio/starter.py               109 lines   First-launch albums
added     radio/static/radio/js/app.js  1106 lines   Navigation, menus, search, downloads, playlists
rewritten radio/static/radio/js/player.js 122 → 733
rewritten radio/static/radio/css/app.css  289 → 843
rewritten radio/views.py                   11 → 402  8 pages + 16 JSON endpoints
rewritten radio/models.py                  22 → 134
rewritten radio/tests.py                    3 → 295  26 tests
added     7 page templates, 5 partials, a template tag library, 2 management commands
added     README.md, docs/ROADMAP.md, docs/PROJECT_REPORT.md, requirements.txt, .gitignore
removed   partials/navbar.html, media/ and db.sqlite3 from git (kept on disk)
```

In total the app went from about 600 lines to about 5,500.

---

## What's next

See [ROADMAP.md](ROADMAP.md): FastAPI backend, a real job queue with live
progress over WebSockets, a React frontend, Three.js audio-reactive visuals
(especially for 8D tracks), then a PWA, desktop app and Docker setup.

**One thing to do before pushing to GitHub:** the first commit still contains
the 2.3 GB of media, including two films over GitHub's 100 MB limit. Removing
them from the latest commit doesn't remove them from history, so the push will
be rejected until that history is rewritten or replaced.
