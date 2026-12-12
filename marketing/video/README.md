# ChillStation — Cinematic Campaign (`YOUR MUSIC. YOUR WORLD.`)

A code-driven motion-graphics advertisement for ChillStation, built with
[Remotion](https://remotion.dev) (React + TypeScript). It renders to both a
vertical (9:16) and a horizontal (16:9) MP4 from the same source.

Everything in it is authentic: the album artwork, UI screens and brand mark come
straight from the running app, and the score is **synthesised from scratch** — no
sampled or licensed music.

## Deliverables

| File | Format | Spec |
|---|---|---|
| `chillstation-vertical.mp4` | 9:16 | 1080 × 1920, 30 fps, H.264 |
| `chillstation-horizontal.mp4` | 16:9 | 1920 × 1080, 30 fps, H.264 |

Duration: **42 seconds**.

## Storyboard (the six scenes)

| # | Scene | Time | Beat |
|---|---|---|---|
| 01 | **Hook** | 0–4s | Waveform → bass-hit → **YOUR MUSIC.** |
| 02 | **One place** | 4–9s | Scattered album art converges into one collection |
| 03 | **The experience** | 9–18s | Real app screens: discover · library · every album |
| 04 | **The living player** | 18–26s | The player, recoloured by the album art · **LISTEN. FEEL. EXPERIENCE.** |
| 05 | **Everywhere** | 26–34s | Desktop · browser · mobile + mini-player · **WHEREVER YOU ARE.** |
| 06 | **Finale** | 34–42s | Logo reveal · **YOUR MUSIC. YOUR WORLD.** · CTA |

## Project layout

```
marketing/video/
├─ src/
│  ├─ index.ts / Root.tsx      # Remotion compositions (HorizontalAd, VerticalAd)
│  ├─ Video.tsx                # master timeline: scenes + audio + grain
│  ├─ theme.ts                 # palette, fonts, the frame-accurate timeline
│  ├─ util.ts                  # layout hook, album metadata
│  ├─ scenes/                  # S1Hook … S6Finale
│  └─ components/              # Backdrop, Particles, Waveform, KineticText,
│                              #   Cover, PlayerCard, DeviceFrame, Grain
├─ public/                     # assets Remotion serves at render time
│  ├─ covers/1.jpg … 12.jpg    # real album artwork (from /api/v1/albums/:id/cover)
│  ├─ screens/*.jpg            # authentic app screenshots
│  ├─ brand/icon-512.png       # the app icon
│  └─ audio/bed.wav            # the synthesised score
├─ scripts/make_audio.py       # regenerates public/audio/bed.wav (numpy)
└─ remotion.config.ts
```

## Reproduce it

Needs **Node 20+** (and Python 3 + numpy only if you want to regenerate the audio).

```bash
cd marketing/video
npm install
```

### Render both formats

```bash
npm run render:h   # → chillstation-horizontal.mp4  (1920×1080)
npm run render:v   # → chillstation-vertical.mp4    (1080×1920)
```

On the first render Remotion downloads a headless Chromium (~130 MB) once. Output
is H.264, CRF 16 (visually lossless). To change quality, edit the `--crf` flag in
`package.json` (lower = higher quality / larger file).

### Preview / edit interactively

```bash
npm run studio     # opens Remotion Studio in the browser
```

### Regenerate the score (optional)

```bash
python scripts/make_audio.py   # rewrites public/audio/bed.wav
```

The track is ~82 BPM, keyed to the scene cuts: a sub-bass hook-hit at 0.93s, a
minor pad that swells, kick + hats from the mid, risers/impacts on each boundary,
and a logo stinger at 34s. All sine/noise synthesis — nothing sampled.

### Re-capture app assets (optional)

Run ChillStation locally (or point at any running instance) and pull fresh art:

```bash
# album covers (real artwork)
for id in $(seq 1 12); do curl -s "http://127.0.0.1:8765/api/v1/albums/$id/cover" -o public/covers/$id.jpg; done
# screenshots: capture Home, Made-for-you, an album page, and the full-screen
# player (cover + visualiser) into public/screens/{home,discover,album,player-cover,visualizer}.jpg
```

## Notes on authenticity & rights

- Only features that exist in the repository are advertised (library, downloads,
  the recommender / "Made for you", the album-reactive player + visualiser, the
  desktop / web / mobile surfaces, the mini-player).
- The album covers are the user's own library art, shown as product UI.
- The music is **original and synthesised** — it is not, and must not be replaced
  by, copyrighted tracks. The ad never implies ChillStation gives unauthorised
  access to copyrighted music.
- CTA destination: the project site, `https://mjbeefrags-web.github.io/ChillStation/`.
