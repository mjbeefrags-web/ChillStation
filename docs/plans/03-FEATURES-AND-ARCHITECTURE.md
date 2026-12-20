# 03 · Features & Architecture — beating the big streamers

> Status: **APPROVED 2026-12-20.** Roadmap reordered **festival first**, then phone
> (doc 04), see §6.
> Companion docs: [01-UI-DESIGN-OPTIONS.md](01-UI-DESIGN-OPTIONS.md) ·
> [02-FESTIVAL-BACKGROUND.md](02-FESTIVAL-BACKGROUND.md)
> Builds on the existing [`SYSTEM_DESIGN.md`](../SYSTEM_DESIGN.md) and
> [`AGENT_HANDOFF.md`](../AGENT_HANDOFF.md) backlog (A–F).

---

## 0. Where we stand vs. Spotify / Apple Music / Tidal / YouTube Music

| Capability | Big streamers | ChillStation today | Gap |
|---|---|---|---|
| Catalog search | ✅ | ✅ Apple/Deezer/Spotify catalog, link paste | — |
| Own your files, offline forever | ❌ (DRM, rented) | ✅ | **our edge** |
| Import your own folder | Apple only (partly) | ✅ | edge |
| Desktop + web + phone | ✅ native | ✅ Electron + PWA | phone is PWA only |
| Gapless playback | ✅ | ❌ single `<audio>` | **must fix** |
| Crossfade | ✅ Spotify | ❌ | must fix |
| Volume normalisation | ✅ | ❌ | must fix |
| Equalizer | ✅ (mobile) | ❌ | add |
| Lossless / hi-res | Apple/Tidal | depends on source | partial |
| Synced lyrics | ✅ | ✅ (`lyrics.ts`) | add translation/karaoke |
| Recommendations | ✅ cloud ML | ✅ local recency-affinity | depth |
| Smart shuffle / DJ | Spotify DJ | autoplay only | **opportunity** |
| Play on other device (Connect) | ✅ | pairing exists, no remote control | add |
| Listening together | Spotify Jam | ❌ | add |
| Year-in-review | Wrapped | ✅ Recap + Portrait | polish/share |
| Podcasts & audiobooks | ✅ | shelves, no resume/speed in UI | finish |
| Visual experience | Canvas loops | vibe aura + visualiser | **festival = edge** (doc 02) |
| Car / CarPlay | ✅ | ❌ | car mode only |
| Scrobbling | via Last.fm | ❌ | add |
| Tests on the frontend | — | none | must add |

**Positioning:** we won't out-catalog them. We win on **ownership + experience**:
*"Your music, forever yours, performed live for you."* Every feature below should
support one of three pillars:

1. **Sound** — it must sound better than a streamer (gapless, normalised, EQ, lossless, DJ transitions).
2. **Show** — the festival (doc 02) + UI (doc 01).
3. **Smart & social** — local intelligence and listening together, with privacy.

---

## 1. Feature plan by pillar

Priority: **P0** = needed to claim "better than", **P1** = strong differentiator,
**P2** = later.

### Pillar 1 — Sound

| ID | Feature | P | Notes |
|---|---|---|---|
| S1 | **Gapless playback** | P0 | Dual-deck engine (see §3.2); preload next track 15 s before end |
| S2 | **Crossfade** 0–12 s + "smart" (skip on gapless albums/live albums) | P0 | Equal-power curves on two gain nodes |
| S3 | **Loudness normalisation** (−14 LUFS target, album mode) | P0 | ReplayGain from analysis (doc 02 §4a); also written into file tags |
| S4 | **10-band EQ + presets** (Bass boost, Vocal, Night, Festival) and per-device profiles | P1 | `BiquadFilterNode` chain |
| S5 | **Auto-DJ transitions**: beat-matched mixes using BPM/key/downbeats, tempo nudge ≤ ±6 %, EQ swap of bass on the mix | P1 | Uses `TrackAnalysis`; ties to DJ Booth UI (doc 01 D) — *no mainstream app does real beatmatching for your own library* |
| S6 | **Better source quality**: prefer highest-bitrate audio stream, keep Opus/M4A without re-encode, optional FLAC for imports; show quality badge | P1 | `downloader.py` format selection + `Track.codec/bitrate` |
| S7 | **Podcast/audiobook finish**: resume (API exists), speed 0.5–3×, ±15/30 s, chapters, sleep at chapter end | P0 | Backlog C; pitch-preserving `playbackRate` |
| S8 | **Spatial / real 8D**: convert to 8D locally with a panner instead of searching YouTube for "8D" uploads | P2 | `PannerNode` automation on the fly — no extra file |
| S9 | **Output device picker** (desktop) | P2 | `setSinkId` |

### Pillar 2 — Show
Covered fully in docs 01 and 02. Feature hooks needed from the platform:
`TrackAnalysis` API (A1), waveform peaks (A3), festival settings sync (§3.5).

### Pillar 3 — Smart & social

| ID | Feature | P | Notes |
|---|---|---|---|
| M1 | **Smart shuffle** — shuffle that avoids same-artist runs, respects energy flow | P0 | Pure client function + tests |
| M2 | **Mood / energy mixes** ("Late night", "Workout 128+ BPM", "Focus") from analysis features | P1 | Rule-based on BPM/energy/key, no ML needed |
| M3 | **Sonic similarity** — "sounds like this" using audio embeddings computed locally | P2 | Small ONNX audio model (CPU) in the analysis job; vectors in `TrackEmbedding`; cosine search (SQLite: brute force is fine < 50k tracks) |
| M4 | **Natural-language playlists** — "chill rap for a rainy drive, 40 min" | P1 | v1: local rules parser (mood words → features). v2 optional: LLM provider key in Settings (off by default, privacy note) |
| M5 | **Daily "Tonight's Lineup"** home hero (doc 01) | P1 | From recommender + time of day |
| M6 | **Recap share card** — poster PNG export | P1 | Canvas render of Recap |
| M7 | **Smart playlists** (rules: liked, BPM range, added in last 30 d, never played…) auto-updating | P1 | `Playlist.rules` JSON |
| M8 | **Remote control / Play on** — phone controls desktop playback; desktop shows on phone | P0 | §3.4 session service |
| M9 | **Listening party** — friends on your server (or same LAN) hear the same song in sync, shared queue, reactions that show up as fireworks in the festival | P1 | Needs accounts (A) for remote friends; LAN guests can be paired devices |
| M10 | **Scrobbling** — Last.fm / ListenBrainz | P1 | Opt-in; token stored server-side encrypted |
| M11 | **Synced lyrics++** — karaoke word highlighting where available, translation toggle | P2 | |
| M12 | **Car mode** — giant buttons, voice-less, high contrast | P2 | A route + layout |
| M13 | **Library health** — find duplicates, missing art, bad tags; one-click fix | P1 | Uses fingerprints (chromaprint) |
| M14 | **Follow artists → auto-download new releases** (opt-in, per artist) | P1 | Scheduled job against catalogs |

### Platform / product hygiene

| ID | Item | P |
|---|---|---|
| P1 | Accounts & multi-user for hosted instances (Backlog A) | P1 |
| P2 | Native mobile shell via **Capacitor** for background audio + lock-screen controls on iOS/Android | P1 |
| P3 | Security hardening (Backlog F: pip-audit, npm audit, CSP/HSTS, upload cap) | P0 |
| P4 | Signed builds (Windows code-signing, macOS notarisation) | P1 |
| P5 | Frontend tests (Vitest + Playwright) | P0 |
| P6 | Telemetry: **none by default**; opt-in local crash log export only | P0 |
| P7 | i18n scaffolding (strings in one catalog) | P2 |

---

## 2. Architecture changes

### 2.1 Target picture

```
             React client (apps/web) — UI (doc 01) + Festival (doc 02)
   ┌────────────────────────────────────────────────────────────────────┐
   │ Player engine v2 (dual-deck Web Audio, EQ, crossfade, normaliser)   │
   │ Festival engine (worker, OffscreenCanvas)                           │
   │ Session client (WebSocket)  ·  TanStack Query (REST)  ·  SSE        │
   └────────┬─────────────────────────────┬──────────────────────────────┘
            │ REST /api/v1 + SSE          │ WS /api/v1/session
   ┌────────▼─────────────────────────────▼──────────────────────────────┐
   │ FastAPI                                                              │
   │  existing: catalog · library · downloads · media · recommend · …     │
   │  NEW api/: analysis · session · party · smartlists · scrobble · auth │
   │  NEW services/: analysis (beats/sections/loudness/peaks/key)         │
   │                 embeddings (optional) · fingerprint · automix        │
   │                 session hub (in-proc; Redis adapter optional)        │
   │  jobs.py: + priorities (download > analyse > embed) + job kinds     │
   └────────┬─────────────────────────────────────────────────────────────┘
            │
   SQLite (WAL) / Postgres   +   media/   +   analysis cache
```

### 2.2 Player engine v2 (`apps/web/src/player/`)

Today: one `HTMLAudioElement` → `MediaElementSource` → analysers → gain.
That can't do gapless or crossfade.

**New design — two decks:**
```
deckA <audio> → MediaElementSource → trimGain(ReplayGain) → fadeGain ┐
deckB <audio> → MediaElementSource → trimGain(ReplayGain) → fadeGain ┤→ EQ(10×Biquad) → analysers → master gain → out
```
- `engine.ts` splits into `decks.ts` (two elements, who is active), `graph.ts`
  (nodes), `transitions.ts` (gapless / crossfade / automix strategies), keeping the
  public API (`toggle`, `seek`, `skip`, `setVolume`, …) unchanged so the rest of the
  app and the Electron bridge (`lib/native.ts`) don't change.
- **Gapless:** preload next on the idle deck; at `ended − outputLatency`, start it
  (for true sample-accurate gapless on albums, optionally decode both into
  `AudioBuffer`s when the file is < 20 MB).
- **Automix (S5):** `transitions.automix(a, b, analysisA, analysisB)` picks mix-out
  bar of A / mix-in bar of B (outro/intro sections), sets `playbackRate` for BPM
  match, schedules gain + low-shelf swaps on downbeats.
- iOS: keep a single-deck path (Web Audio limits) with gapless via preloading.

### 2.3 Analysis pipeline (backend)

Detailed in doc 02 §4a. Platform pieces:
- New job kind `analyse` in `jobs.py` with priority lower than downloads.
- Triggered on: download done, import scan, manual "Re-analyse".
- Backfill CLI: `python -m chillstation analyse --all [--force]`.
- Versioned: `TrackAnalysis.version` so algorithm upgrades re-run lazily.

### 2.4 Session service (remote control, Play on, parties)

- **WebSocket** `/api/v1/session` (FastAPI native). SSE stays for library/job events.
- In-process hub (dict of rooms) like `events.py`; `RedisHub` adapter later.
- Messages (JSON, versioned): `hello`, `state` (track, position, playing, at=server
  time), `command` (play/pause/seek/next/queue ops), `presence`, `reaction`.
- **Clock sync:** NTP-style ping (4 samples, take min RTT) → every client knows
  server time offset → parties start playback at `server_t + 1.5 s` for sub-50 ms sync.
- Device = existing `Device` row; a "room" = one playback owner + followers.

### 2.5 Settings sync
Visual/playback prefs (festival world, quality, EQ, crossfade) move from
`localStorage` to `GET/PUT /api/v1/prefs` per device with a "copy to all devices"
action; localStorage stays as cache.

### 2.6 Accounts (hosted only — Backlog A)
`User`, `Session`; argon2id; all library queries scoped by `user_id` when
`CHILL_MULTIUSER=true`; single-user mode untouched. Required before remote
listening parties with friends outside the LAN.

### 2.7 Mobile shell (P2)
Wrap `apps/web` with **Capacitor** (`apps/mobile/`): background audio, lock-screen
media session, local file cache for offline packs. Same React code; native plugins
behind `lib/native.ts` (it already abstracts Electron).

---

## 3. Data model additions (Alembic `0003`+)

```
TrackAnalysis(track_id PK→Track, version, bpm, key, mode, loudness_lufs,
              replaygain_track, replaygain_album, beats BLOB(json+zlib),
              downbeats BLOB, sections JSON, drops JSON, energy_curve BLOB,
              waveform_peaks BLOB, analysed_at)
TrackEmbedding(track_id PK, model, vector BLOB)                 -- M3, optional
Track += codec, bitrate, sample_rate, fingerprint                -- S6, M13
Playlist += rules JSON NULL, kind ('manual'|'smart'|'mix')       -- M7, M2
DevicePrefs(device_id PK, prefs JSON, updated_at)                -- §2.5
ArtistFollow(id, artist_name, catalog_ids JSON, auto_download BOOL, last_checked)  -- M14
ScrobbleAccount(id, service, token_enc, username)                -- M10
User / Session / user_id FKs                                      -- §2.6 (later migration)
PartyRoom(id, owner_device_id, code, created_at, ended_at)       -- M9
```
Rules from AGENT_HANDOFF still apply: new revisions only, Postgres-portable,
`.nulls_last()`, trimmed strings.

## 4. API additions (`/api/v1`)

| Area | Endpoints |
|---|---|
| Analysis | `GET /tracks/{id}/analysis` (ETag), `POST /tracks/{id}/analyse`, `GET /analysis/status` |
| Mixes | `GET /mixes` (mood/energy), `POST /playlists/generate {prompt|rules}` |
| Smart playlists | `POST /playlists {rules}`, `GET /playlists/{id}` resolves rules |
| Similar | `GET /tracks/{id}/similar` |
| Session | `WS /session`, `GET /session/devices` |
| Party | `POST /party`, `POST /party/{code}/join`, `DELETE /party/{id}` |
| Prefs | `GET/PUT /prefs` |
| Follow | `GET/POST/DELETE /artists/follow` |
| Scrobble | `POST /scrobble/connect/{service}`, `DELETE /scrobble/{service}` |
| Library health | `GET /library/health`, `POST /library/health/fix` |

After each change: `npm run gen:api -w apps/web` keeps types end-to-end.

---

## 5. Testing & quality (P5) — needed before the big UI/Festival work

| Layer | Tool | What |
|---|---|---|
| Backend | pytest (existing 45) | + analysis on synthetic audio (click tracks, silence→drop), session hub, smart-playlist rules |
| Frontend unit | **Vitest** | smart shuffle, director cues, transitions math, tint palette, PLL |
| E2E | **Playwright** | play/pause/seek, gapless between two fixture tracks (no silence > 50 ms via analyser), queue, festival mounts/unmounts, contrast check (doc 01 DS4), photosafe flash test |
| Perf | Playwright + `performance.measure` | festival frame-time budget, bundle-size budget in CI |
| Visual | Playwright screenshots | 375/1440 baselines for key pages |
| Security | pip-audit, npm audit in CI | Backlog F |

CI (`ci.yml`) gets a `web-test` job (Vitest) and an `e2e` job (Playwright, Chromium,
backend started with a fixture library of 3 generated tones — no copyrighted audio in the repo).

---

## 6. Master roadmap

### 6.0 Approved order (2026-12-20): festival first, then phone

| # | Milestone | From |
|---|---|---|
| 1 | **Festival lab**: real 3D stage with beams, lasers, pyro, fireworks, crowd, confetti and bloom, driven by a song's beat; viewed in `festival-lab.html` | doc 02 F0+F3 |
| 2 | **Analysis pipeline** (beats, bars, drops, energy) so the show hits drops exactly | doc 02 F1, this doc M1 |
| 3 | **Director + more worlds + controls**, festival mounted behind the real app | doc 02 F2, F4, F5 |
| 4 | **Phone**: HTTPS (Tailscale), update button, Edge channel, phone-first UI | doc 04 M-1…M-5 |
| 5 | **Sound core**: gapless, crossfade, loudness | this doc M2 |
| 6 | Test foundations land alongside each step (Vitest for director/listen, Playwright later) | this doc M0 |
| 7 | Smart & social, Auto-DJ, and the rest of the table below | this doc M8–M11 |

The table below is the original dependency-ordered list and is kept for reference.

### 6.1 Original order (superseded)

Dependencies drive the order: tests first, then analysis (feeds both festival and
sound), then UI shell (so the festival is visible), then the show.

| Milestone | Contents | Depends on | Est. (dev-days) |
|---|---|---|---|
| **M0 Foundations** | P5 test setup (Vitest+Playwright), P3 security hardening, CSS split (UI DS1) | — | 3 |
| **M1 Analysis** | doc 02 F1: `TrackAnalysis`, analysis job, backfill, API | M0 | 3 |
| **M2 Sound core** | S1 gapless, S2 crossfade, S3 normalisation, S7 podcast finish, engine v2 split | M1 (S3 uses ReplayGain) | 5 |
| **M3 UI shell** | doc 01 UI-1 + UI-2 for the chosen option (glass, rail, dock with waveform, palette, responsive) | M0, M1 (peaks) | 4 |
| **M4 Festival spike → decision gate** | doc 02 F0 | M3 | 2 |
| **M5 Festival core** | doc 02 F2 + F3 (listen, director, renderer, Main Stage) | M1, M4 approved | 7 |
| **M6 UI pages & motion** | doc 01 UI-3 + UI-4 incl. "Enter the festival" | M3, M5 | 4 |
| **M7 Worlds & controls** | doc 02 F4 (3 more worlds) + F5 | M5 | 6 |
| **M8 Smart** | M1 smart shuffle, M2 mood mixes, M5 lineup, M7 smart playlists, M4 NL playlists v1 | M1 | 5 |
| **M9 Together** | §2.4 session service, M8 remote control/Play on, M9 LAN listening party | M2 | 6 |
| **M10 Perf & release** | doc 02 F6, signed builds (P4), release v3.0.0 | all above | 4 |
| **M11 Beyond** | S5 Auto-DJ + DJ Booth mode, S4 EQ, M3 embeddings, M10 scrobbling, M13 health, M14 follow, P1 accounts, P2 Capacitor | v3.0 | ~20 |

**v3.0 (M0–M10) ≈ 49 dev-days.** Each milestone ends with: tests green, screenshots
or a short screen recording, a version bump via `npm run release -- minor` only when
you say ship.

### How execution will work (once you approve)
1. You pick the UI option (doc 01 §9) and answer doc 02 §12.
2. I write a detailed step-by-step implementation plan per milestone
   (`docs/plans/impl/M0.md`, …) with exact files, code-level tasks and test cases.
3. Work happens on a feature branch per milestone off `chillstation-rebuild`;
   commits only when you ask; each milestone is reviewable on its own.
4. Decision gates: after **M4** (festival look) and after **M6** (full UI) you review
   before we continue.

---

## 7. Risks & honest notes

| Risk | Mitigation |
|---|---|
| **PyInstaller size** with numpy/librosa | Lightweight analyser first (aubio/numpy); heavy libs as optional extra |
| **Low-end GPUs** | Quality tiers, worker rendering, Lite = today's aura |
| **iOS Web Audio limits** | Timeline-driven festival; single-deck playback path; Capacitor later |
| **Scope creep** — this is a lot | Milestones are independently shippable; we can stop after any of them |
| **Legal** — the app downloads copyrighted audio from YouTube via yt-dlp | Already noted in `PROJECT.md`. Features here don't change that exposure, but anything public-facing (hosted multi-user, parties with strangers, sharing files) raises it. Parties stream from the host's library to paired listeners only; no public file sharing. Monetisation stays on software features, as `PROJECT.md` already concludes. |
| **Photosensitive epilepsy** | Photosafe default, automated flash test (doc 02 §8) |

---

## 8. Decisions I need from you

1. Approve the **pillars & P0 list** (or tell me what to cut/add).
2. Approve the **roadmap order** — or do you want the **festival first** (M4/M5 right
   after M1) and sound features later?
3. **Accounts / internet parties** — in scope for v3, or LAN-only for now?
4. **Optional LLM** for natural-language playlists — allowed as an opt-in setting, or
   rules-only forever?
5. Mobile: stay **PWA** for v3, or start the **Capacitor** shell?
