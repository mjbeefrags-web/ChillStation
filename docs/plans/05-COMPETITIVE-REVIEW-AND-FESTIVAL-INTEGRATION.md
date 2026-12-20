# 05 · Competitive review + how the festival lives inside the app

> 2026-12-20. Done in the built-in browser (Claude in Chrome wasn't connected), logged
> out, so it covers what each web player shows a visitor: Spotify's home, Apple Music
> playing a preview, YouTube Music's home. Spotify Canvas and Apple's animated covers
> need an account and aren't covered here.

---

## 1. What the leaders do (observed)

| | Spotify (web) | Apple Music (web) | YouTube Music (web) |
|---|---|---|---|
| Layout | left library panel, centre content, right "Now playing view" panel, bottom bar | left nav, content, **floating pill player** over the content | left rail (Home/Explore/Library), top **mood chips** |
| Colour | dark, green accent | **page tints to the playing cover** (brown cover → brown page) | dark, red accent |
| Full-screen player | (needs login) | big cover on a **static blurred-art gradient**, no motion | (needs login) |
| Discovery hook | "Trending songs", "Popular artists" rows | editorial cards ("Updated playlist"), live radio | mood chips (Energize, Relax, Workout, Party), "Song mixes" |
| Visual reaction to the music | none on the page itself | **none** | none |

### What this means for ChillStation
1. **Nobody makes the background perform the music.** The best is Apple's static art
   gradient. Our 3D festival, which reacts to the beat and can tell where the drop is, has no equivalent. That's the moat.
2. **Art tinting is table stakes.** Apple does it everywhere; we already do (`--tint`). The festival
   must keep using the cover's colours, and show the **cover itself on the LED wall**.
3. **Floating pill player + art-first full screen** are the premium patterns. Our phone-first
   layout (mockup E) and dock already go this way.
4. **Mood chips** are the fastest way into music on YouTube Music. Ours: chips that set
   the festival world *and* the mix (Party → Main Stage + 120+ BPM; Chill → Sunset, low energy).
   This ties discovery to the show (doc 03 M2).
5. Things they have that we still need: gapless playback, crossfade, loudness levelling (doc 03 S1–S3), and
   synced-lyrics polish. Already planned.

---

## 2. Integration design: the festival *is* the app's background

### Modes (one setting, `chill.festival`)
| Mode | What you see | Cost |
|---|---|---|
| **Ambient** (default on desktop) | The festival plays behind the whole app, under a soft scrim so text stays readable. Calm camera (no shake, slow cuts), lower resolution, capped at 30 fps | low–medium |
| **Full** | Full-screen player → **Festival** view (new first tab), or the dock's festival button, or **F**. The app fades away: 60 fps, full effects, camera cuts and punches, FX pads | high |
| **Off** | The old CSS aura (also the fallback when WebGL isn't available) | ~0 |

On phones the default is Ambient at Low quality, and the show pauses whenever the app goes to the background.

### One engine, one WebGL context
`FestivalLayer` (mounted once in `App.tsx` where `<Aura/>` was) owns the only
`Festival` instance. Full mode doesn't create a second one: it switches the same
layer to full intensity (`:root[data-festival="full"]`), hides the shell, and the
`Stage` dialog turns transparent over it. Opening and closing full screen is instant,
with no reload.

### Music → show
`AppSource` (new) implements the same `ShowSource` interface as the lab:
- reads the app's real Web Audio graph (`engine.ts` → `analyserIfReady().beat`), with the
  same live kick/tempo/section logic as the lab's song loader (`LiveAnalysis`);
- reads time from the one `<audio>` element;
- when Web Audio isn't connected (iPhone, Calm motion, before the first tap), the
  show runs **gently**: breathing light, no kicks. It never fakes a beat that doesn't match the song.
- **Next step (doc 02 F1):** the backend analysis gives exact beats and drops, so the show can
  anticipate the drop instead of reacting to it.

### Album → world
- `tint.ts` dispatches a `chill:palette` event; the festival recolours beams, lasers,
  sky, haze and the floor from the cover's three colours, fading between songs.
- The cover is loaded as a texture and shown **on the LED wall and side screens** as
  pixels (intro/breaks, and one of the drop patterns).
- World choice: **From the cover** (default) or a pinned world (Main Stage, Neon Rave,
  Inferno, Ice Palace, Sunset).

### Controls in the app
- Dock: a festival button opens Full mode.
- Full-screen player: segmented control **Festival · Cover · Lyrics · Visualiser**;
  in Festival view there are FX pads (pyro, fireworks, confetti, lasers) and the current song.
- The vibe chip menu and Settings → Visuals: Festival Ambient/Off, quality, world, Photosafe.

### Readability and calm
- Ambient puts a dark gradient over the scene (stronger behind the content than
  behind the stage), so the 4.5:1 contrast holds on any frame.
- Ambient never shakes the camera and uses Photosafe strobes, even when Full
  allows more.
- `prefers-reduced-motion` defaults to Off; motion "Off" also turns the festival off.

## 3. Build order (now)
1. `LiveAnalysis` (shared by the lab and the app) + `AppSource`.
2. Festival: `setPaletteFromCss`, `setArt` (LED wall art mode), `setAmbient`.
3. `FestivalLayer` + prefs store; replace `<Aura/>`; scrim.
4. Stage **Festival** view + FX pads; dock button; motion menu entries.
5. Verify in the real app with the backend running and a real song.

## 4. Still to do after this
- Backend analysis → exact drop timing (doc 02 F1), then the director anticipates drops.
- More worlds with their own geometry (warehouse, sunset field, forest; doc 02 §2).
- Mood chips that pick both a mix and a world.
- Phone track (doc 04): HTTPS, the update button, phone-first shell.
