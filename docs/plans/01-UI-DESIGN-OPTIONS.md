# 01 · UI Design Directions — pick one (or mix)

> Status: **DECIDED 2026-12-20.** **Option E (phone first)**, with the glass-over-the-show
> background from the mockups index page. The UI stays simple; the effort goes into the
> **festival background** (doc 02), which is what sets ChillStation apart. Phone
> distribution and updates: [04-MOBILE-AND-FREE-UPDATES.md](04-MOBILE-AND-FREE-UPDATES.md).
> Mockups: `docs/plans/mockups/` (`index.html`).
> Companion docs: [02-FESTIVAL-BACKGROUND.md](02-FESTIVAL-BACKGROUND.md) ·
> [03-FEATURES-AND-ARCHITECTURE.md](03-FEATURES-AND-ARCHITECTURE.md)

---

## 0. Where the UI is today (honest read)

What I inspected: `apps/web/src/styles/app.css` (854 lines of tokens + layout),
`alive.css`, `Shell.tsx`, `Dock.tsx`, `Stage.tsx`, the screenshots in `docs/screenshots/`.

**Good already**
- Solid token base: `--night / --dusk / --moon / --lamp`, a type scale (`--step-*`),
  Bricolage Grotesque + Figtree, `--tint` taken from the album art.
- Accessibility basics: skip link, focus rings, `aria-*` on controls, reduced motion.
- Live CSS variables (`--beat`, `--bass`, `--energy`) already flow into the UI.

**Why it doesn't beat Spotify / Apple Music yet**
1. **Layout is Spotify's layout.** Left sidebar + grid of cards + bottom dock. Looks
   competent, reads as a clone. Nothing on screen says "this is ChillStation".
2. **Content area is opaque.** The page is a solid `--night` block, so the background
   (the part you want to become a festival) is hidden behind it. The UI and the
   background don't share the screen.
3. **Home is a list of lists.** "Jump back in / Fresh downloads / Playlists" with no
   hero moment, no cover-art scale, no motion between pages.
4. **No page transitions.** Route changes snap. Album → full-screen player doesn't
   morph; the cover doesn't fly.
5. **Sidebar has 11 nav items + library list** — dense, utilitarian.
6. **Typography only gets big on one heading.** No editorial rhythm.

**Non-negotiable for every option below**
- The background scene (doc 02) must be **visible through** the UI → glass / translucent
  surfaces, not solid panels.
- Keep the existing React structure (`Shell`, `Dock`, pages); the redesign is mostly
  CSS tokens + a few new layout components, not a rewrite.
- WCAG AA contrast on text over any background (enforced with a scrim, see §6).
- Works at 375 px (phone PWA), 1440 px, and in the Electron mini player.

---

## 1. Option A — **"Backstage Glass"** (recommended)

*The app is a set of floating glass panels hovering in front of the festival.*

**Concept.** The festival scene fills the whole window. The UI is 3–4 frosted glass
slabs (nav rail, content sheet, now-playing dock, optional queue) that float with
16 px gaps so you always see the stage between them. Think "VIP pass lanyard
on a glass booth".

**Layout**
```
┌──────────────────────────────────────────────────────────────────────┐
│  [scene visible everywhere behind]                                    │
│ ┌────┐ ┌──────────────────────────────────────────┐ ┌──────────────┐ │
│ │ ◉  │ │  Good evening                     ⌕      │ │ Up next      │ │
│ │ ⌂  │ │  ┌──────── hero: now playing ────────┐   │ │ ▸ track      │ │
│ │ ⌕  │ │  │ huge cover · title · Join stage → │   │ │ ▸ track      │ │
│ │ ♫  │ │  └───────────────────────────────────┘   │ │              │ │
│ │ ⬇  │ │  shelves (horizontal, big art)            │ │              │ │
│ │ ✦  │ │                                           │ │              │ │
│ └────┘ └──────────────────────────────────────────┘ └──────────────┘ │
│        ┌──────────────── floating dock (pill) ─────────────────┐      │
│        └───────────────────────────────────────────────────────┘      │
└──────────────────────────────────────────────────────────────────────┘
```
- **Nav rail** (72 px, icons + tooltip, expands to 240 px on hover/pin). Library list
  moves into the Library page and a ⌘K palette.
- **Content sheet** scrolls; its glass gets slightly more opaque as you scroll down
  (reading mode) and clearer at the top (show mode).
- **Dock** is a floating pill (not edge-to-edge), with a live waveform scrubber.
- **"Enter the festival" button** (or `F` key) fades all panels out → pure scene +
  lyrics captions + minimal transport. This is the hero moment.

**Visual language**
- Surfaces: `backdrop-filter: blur(28px) saturate(1.4)`, fill
  `color-mix(in oklab, var(--night) 62%, transparent)`, 1 px inner border
  `rgba(255,255,255,.08)`, top-edge highlight.
- Radius 22 px panels / 14 px cards / pill controls.
- Type: keep Bricolage Grotesque for display but push scale (hero titles 72–96 px,
  tight −3% tracking); Figtree for UI.
- Accent: `--tint` from art stays the star; `--lamp` amber only for primary action.
- Motion: panels "breathe" 1–2 px on bass (already supported by `--bass`); route
  transitions use the **View Transitions API** (cover art morphs from card → album
  header → full-screen stage).

**Signature moments**
1. Cover-art morph across Home → Album → Stage.
2. "Enter the festival" — UI dissolves, camera pushes into the crowd.
3. The dock's progress bar is a real waveform that pulses with the beat grid.

**Pros** best fit with the festival background; distinctive; modest code change.
**Cons** `backdrop-filter` costs GPU on low-end laptops → needs a "solid glass"
fallback tier (auto when FPS < 45).
**Effort** M (≈ 6–8 dev-days).

---

## 2. Option B — **"Main Stage Poster"** (bold / editorial)

*Every page looks like a festival line-up poster.*

**Concept.** Typography-first. Pages are laid out like gig posters: giant stacked
artist names, sticker badges, perforated ticket stubs for tracks, hand-cut collage of
album art. The background scene shows through a heavy grain + duotone.

**Layout**
- Top bar nav (Home · Search · Library · Lineup · Festival), no sidebar.
- Home = **"Tonight's Lineup"**: your top artists set in poster hierarchy
  (headliner huge, then 2nd row, 3rd row), each name clickable → artist radio.
- Album page = vinyl sleeve: cover left, tracklist as a printed setlist right.
- Tracks rows look like ticket stubs (dashed tear-line before the duration).
- Dock = a "wristband" bar along the bottom with RFID-style shimmer.

**Visual language**
- Display font switch: **Anton** or **Archivo Black** (condensed, all-caps) for
  line-ups; keep Figtree for body.
- Palette: duotone of `--tint` + off-white paper `#f3eee4` on near-black; risograph
  grain overlay (SVG noise, 6 % opacity).
- Stickers/badges: "NEW", "LOSSLESS", "8D", "LIKED" as rotated die-cut stickers.

**Signature moments**
1. Home line-up regenerates every day from your listening ("Your Friday line-up").
2. Recap page becomes a printable / shareable poster (PNG export).
3. Downloads page = "Ticket booth" with stubs printing as jobs finish.

**Pros** instantly memorable, great for sharing/screenshots, nothing like Spotify.
**Cons** loud; long browsing sessions may tire; harder to keep dense views (Library
with 2 000 songs) readable — needs a "compact" table fallback.
**Effort** L (≈ 10–12 dev-days, lots of per-page layout).

---

## 3. Option C — **"Night Drive Minimal"** (Apple-grade restraint)

*Quiet, premium, almost nothing on screen; the music and the scene do the talking.*

**Concept.** Strip to essentials. One column, generous whitespace, giant cover art,
monochrome UI that only takes color from the album. The festival background is
dimmed and blurred by default and "comes forward" only in full-screen.

**Layout**
- No sidebar. A single top bar with segmented control: *Listen · Library · Search*.
- Home = one huge "Continue" card + three rows max ("For tonight", "Recently added",
  "Mixes"). Each row = 5 large tiles, no text clutter (titles on hover).
- Queue and lyrics slide in as sheets from the right.
- Dock is a thin 56 px bar; expands into the Stage with a spring.

**Visual language**
- SF-like neutrality: Figtree only, weights 400/600, tight scale.
- Color: grayscale UI, `--tint` used only for progress, active states and glow.
- Motion: springs (stiffness 300, damping 30) on every sheet; nothing bounces on
  the beat except the art's glow.

**Pros** feels premium & calm (matches the "Chill" name); very fast; easy a11y.
**Cons** least "festival"; risks feeling like Apple Music dark mode; you said the
current background is too weak — this option hides it the most.
**Effort** S–M (≈ 5–6 dev-days).

---

## 4. Option D — **"Control Booth / DJ Deck"** (power-user)

*The app is the DJ booth you're standing in, looking out at the crowd.*

**Concept.** Bottom half of the screen = a hardware-inspired deck (two "decks"
showing current and next track with waveforms, a crossfader for the Auto-DJ, EQ
knobs, FX pads that trigger festival effects). Top half = the scene through the
booth window. Browsing happens in a slide-up "crate" panel.

**Layout**
```
┌───────────────── festival scene (top 55%) ─────────────────┐
│                                                              │
├────────── DECK A ──────────┬───── mixer ─────┬─── DECK B ────┤
│ cover · waveform · BPM/key │ EQ · xfade · FX │ next track    │
├──────────────────────── crate (browse) ──────────────────────┤
│ search · library · playlists as "record crates"              │
└──────────────────────────────────────────────────────────────┘
```

**Visual language** brushed-dark metal panels, LED segment numerals for BPM/time
(tabular, `JetBrains Mono`), knobs that really turn, glowing pad buttons.

**Signature moments**
1. FX pads: *Pyro · Lasers · Confetti · Crowd jump · Blackout* — fire the scene cues
   (doc 02) by hand.
2. Auto-DJ crossfade visible: the crossfader moves itself, beat-matched (doc 03 §F2).
3. Key/BPM shown for every track (from the analysis pipeline, doc 03 §A).

**Pros** nothing like it in mainstream streaming; makes the festival interactive;
showcases the audio analysis.
**Cons** niche; poor on phone (needs a totally separate mobile layout); high effort.
**Effort** L+ (≈ 12–15 dev-days). Best offered as a **mode**, not the default.

---

## 5. Option E — **"Wristband Mobile-First"** (phone PWA hero)

*Designed for one thumb first; desktop is the phone layout scaled up.*

- Bottom tab bar (Home · Search · Festival · Library), mini-player above tabs.
- Swipe-up full-screen player with the festival scene behind the art.
- Swipe left/right on the art = skip; long-press = queue sheet.
- Desktop: same components in a 3-column responsive grid.

**Pros** best phone experience (the PWA is a real surface for you).
**Cons** desktop feels less rich than A/B. **Effort** M.

---

## 6. Recommendation

**Default = A "Backstage Glass"**, with two borrowed pieces:
- From **B**: the daily *"Tonight's Lineup"* home hero and poster-style Recap export.
- From **D**: the **DJ Booth** as an optional *mode* (toggle in the dock) once the Auto-DJ
  ships — not in the first pass.
- Mobile uses **E**'s patterns (bottom tabs, swipe player) at `< 768px`.

Why: A is the only direction that puts the festival background *on screen all the
time*, which is the thing you said matters most, while staying readable for daily use.

---

## 7. Shared design-system work (needed for any option)

| # | Task | Files | Done when |
|---|---|---|---|
| DS1 | Split `app.css` into `tokens.css` / `layout.css` / `components/*.css` | `apps/web/src/styles/` | No visual change; build passes |
| DS2 | Add surface tokens: `--glass-fill`, `--glass-blur`, `--glass-border`, `--scrim`, `--elev-1..3` | `tokens.css` | Used by panels, dock, menus |
| DS3 | Perf-aware glass: `[data-glass="solid"]` fallback set by the FPS monitor | `tokens.css`, `lib/perf.ts` (new) | Low-end auto-switches, no blur |
| DS4 | Contrast scrim: gradient under text over scene, verified ≥ 4.5:1 on 10 bright test covers | `tokens.css` | Automated check in Playwright (doc 03 §T) |
| DS5 | View Transitions for route changes + cover morph (`view-transition-name: cover-{id}`) | `App.tsx`, `tracks.tsx`, `Stage.tsx` | Card→Album→Stage morph in Chromium; instant fallback elsewhere |
| DS6 | ⌘K command palette (search, nav, actions, "Play …") | `components/Palette.tsx` (new) | Opens on Ctrl/⌘K, keyboard only usable |
| DS7 | Responsive shell: rail (≥1024), tabs (<768) | `Shell.tsx` | 375 / 768 / 1440 screenshots pass |
| DS8 | Storybook-lite: a `/dev/kitchen-sink` route rendering every component state | `pages/KitchenSink.tsx` (dev only) | Used for visual review |

---

## 8. Execution plan for the chosen option (A as the worked example)

**Phase UI-1 — Foundations (2 days)**: DS1, DS2, DS3, DS4. Make `.main` content area
translucent; background visible on every page.

**Phase UI-2 — Shell (2 days)**: nav rail with pin/expand, floating pill dock with
waveform scrubber (uses waveform peaks from doc 03 §A3, falls back to a flat bar),
queue as right glass panel, DS6 palette, DS7 responsive.

**Phase UI-3 — Pages (2–3 days)**: Home hero ("Now playing / Tonight's Lineup"),
Album header with big art + tint gradient, Library as dense table with glass rows,
Search with instant results + catalog tabs, Settings regrouped (Playback · Visuals ·
Devices · Library · About).

**Phase UI-4 — Motion & polish (1–2 days)**: DS5 transitions, "Enter the festival"
fade (connects to doc 02's `FestivalMode`), hover/press micro-interactions, skeleton
loaders, empty states.

**Acceptance for the whole UI track**
- Side-by-side screenshots at 1440 and 375 px for Home, Album, Library, Search,
  Stage, Settings committed to `docs/screenshots/v3/`.
- Lighthouse a11y ≥ 95 on `/app/`; no text under 4.5:1.
- 60 fps scroll on Home with the Lite scene on an integrated-GPU laptop.

---

## 9. What I need from you

1. **Pick:** A, B, C, D, E — or a mix (e.g. "A + B's lineup home").
2. **Fonts:** keep Bricolage Grotesque, or try a condensed poster face?
3. **Default background prominence:** always visible (A/B/D) or only in full-screen (C)?
4. Optional: I can build **clickable HTML mockups of 2–3 options** first so you choose
   by looking, not reading (≈ half a day).
