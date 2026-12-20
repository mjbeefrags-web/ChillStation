# 02 · The Living Festival — background engine plan

> Status: **APPROVED 2026-12-20, TOP PRIORITY.** This is what sets ChillStation apart:
> "a real stage, a rave fest, lights, fireworks and lots of effects". The lab prototype
> lives at `apps/web/festival-lab.html` (engine code in `apps/web/src/festival/`).
> Goal: replace the three blurred blobs behind the app with **a whole festival that
> performs your music** — stage, lights, lasers, crowd, pyro, sky — reacting to the
> beat in real time and *anticipating* drops.
> Companion docs: [01-UI-DESIGN-OPTIONS.md](01-UI-DESIGN-OPTIONS.md) ·
> [03-FEATURES-AND-ARCHITECTURE.md](03-FEATURES-AND-ARCHITECTURE.md)

---

## 0. Why the current background feels weak

Inspected: `apps/web/src/components/Aura.tsx`, `styles/alive.css`, `player/vibe.ts`,
`components/Visualizer.tsx`, `player/engine.ts`.

| Today | Problem |
|---|---|
| `Aura` = 3 radial-gradient blobs + a "floor" glow, CSS only | It's ambient light, not a *place*. Nothing to look at. |
| Reacts via `--beat --bass --energy --treble --sway` | Only scale/opacity/translate — the motion range is tiny by design ("no flashing"). |
| Beat detection = bass flux threshold, live only | Always **reacts after** the kick (one frame+ late), can't see a drop coming. |
| 4 vibes (drift/glow/groove/rush) from loudness + kicks/min | Good idea, but they only change 4 CSS numbers. |
| Three.js `Visualizer` only in full-screen Stage | The cool part is hidden behind a tab. |
| Content area is opaque (`--night`) | Even a great background would be covered (fixed in doc 01). |
| Disabled on iOS (Web Audio stops on lock) | Phone users get breathing only. |

The good news: the plumbing is there — one Web Audio graph (`getAnalyser()` has
`main`, `beat`, `left`, `right` analysers), a 60 fps loop, art-derived palette
(`--tint`, `--tint-2`, `--tint-3`), a lazy-loaded three.js. We build on it.

---

## 1. The big idea: a **Show Director**, not a visualizer

A visualizer maps volume → shapes. A festival is **directed**: lights drop out
before the drop, the crowd jumps on the 1, pyro fires on the downbeat, lasers fan
during the chorus, everything goes soft in the breakdown.

So the engine has three layers:

```
 ┌──────────────────────────────────────────────────────────────────┐
 │ 1. LISTEN   audio analysis                                        │
 │    a) offline: backend analyses each track once (beats, bars,     │
 │       sections, drops, key, energy curve) → stored in DB          │
 │    b) live: Web Audio bands + onset per frame (fallback + detail) │
 ├──────────────────────────────────────────────────────────────────┤
 │ 2. DIRECT   Show Director                                         │
 │    turns the analysis into a CUE TIMELINE:                        │
 │    "bar 33 build-up → risers, lights tighten, crowd hands up"     │
 │    "bar 41 DROP → pyro, confetti, laser fan, camera punch"        │
 ├──────────────────────────────────────────────────────────────────┤
 │ 3. PERFORM  Festival renderer (three.js, WebGL2)                  │
 │    stage · LED wall · moving heads · lasers · crowd · sky · fx    │
 │    each fixture listens to cues + live bands                      │
 └──────────────────────────────────────────────────────────────────┘
```

Because the backend knows *where the drop is* before it happens, the show can do
what no streaming app does: **build tension and pay it off on the exact beat**.

---

## 2. Festival worlds ("stages")

Each world is an original, stylised, procedurally-built scene (no real festival
names, logos or stage designs — all our own). The vibe engine picks a world
automatically, or the user pins one.

| World | Auto for vibe | What you see | Signature cue |
|---|---|---|---|
| **Main Stage** | Rush | Huge truss arch, LED wall showing the album art, 24 moving-head beams, laser fans, 3–5k crowd, pyro towers, CO₂ jets | Drop: pyro row + confetti cannons + all beams snap to centre |
| **Warehouse** | Groove | Industrial hall, haze, strobe bars, low ceiling grid of lights, tight crowd | Every 4 bars: light chase across the ceiling; kick = strobe (photosafe-capped) |
| **Sunset Field** | Glow | Open grass field, golden hour sky, flag poles, bunting, slow lens flares, people sitting & swaying | Chorus: sky warms, lanterns rise |
| **Forest Night** | Drift | Trees with fairy lights, bioluminescent ground, fireflies, small DJ hut | Breakdown: fireflies swarm into the shape of the beat |
| **Desert Art-fest** | Rush/Groove (pinned) | Dunes, giant glowing art sculptures, dust, stars | Drop: sculpture ignites, dust shockwave |
| **Beach Club** | Glow (pinned) | Shoreline, palm silhouettes, waves timed to bars, sunset | Waves crash on the downbeat |
| **Cosmic Stage** | Drift (pinned) | Stage floating in space, aurora ribbons, planets | Aurora intensity = energy curve |

**Day/night cycle:** optional sync to the user's local clock (sunset world at 19:00,
warehouse at 02:00).
**Album-art everywhere:** LED wall shows the cover with a pixel/LED shader; palette
(`--tint*`) colours beams, lasers and sky.

---

## 3. Fixtures — the building blocks

Every world is assembled from reusable fixtures. Each fixture exposes
`update(dt, live: LiveBands, cues: ActiveCue[])`.

| Fixture | Technique | Reacts to |
|---|---|---|
| **LED wall** | plane + fragment shader: album art sampled into LED dots, scanlines, glitch on transitions; can show waveform / lyrics / BPM | energy, section changes, lyrics line |
| **Moving heads** | instanced cone meshes, additive blending, fake volumetric (depth-faded gradient shader) + haze noise | beat phase (sweep on bars), cues (snap, fan, chase) |
| **Lasers** | thin additive line quads, fan patterns, scan through haze; sheet lasers over crowd | treble, chorus/drop cues |
| **Crowd** | 1k–8k `InstancedMesh` low-poly silhouettes; vertex-shader animation: bob on beat, sway on bar, hands-up on build, jump on drop; per-instance phase offset so it isn't robotic | beat phase, section, energy |
| **Pyro / flames** | GPU particle bursts (sprite atlas, generated) | drop, downbeat of chorus |
| **CO₂ jets** | vertical particle columns, white | pre-drop hit |
| **Confetti** | instanced quads with physics-lite (gravity + flutter in shader) | drop, song end |
| **Haze / smoke** | layered noise sprites, lit by beams | always; denser in breakdowns |
| **Sky** | gradient dome + stars + clouds shader; aurora ribbons | energy curve, time of day |
| **Fireworks** | particle shells | song finale / last chorus (optional) |
| **Camera rig** | spline dolly, crowd-POV, drone orbit, "punch-in" on drop, subtle handheld noise | sections (new shot per section), drop punch |
| **Post FX** | bloom (main), vignette, film grain, chromatic aberration (drop only, 150 ms), lens dirt | energy, cues |

All geometry and textures are **generated in code** (procedural) → no asset licensing,
small download (target < 400 KB gzipped for the engine + first world).

---

## 4. Listening — how we hear the song

### 4a. Offline analysis (backend, once per track) — *the secret weapon*

New service `backend/chillstation/services/analysis.py`, run as a job after a download
or import finishes (and a backfill job for the existing library).

Extracts and stores (new table `TrackAnalysis`, see doc 03 §A):

| Field | How | Used for |
|---|---|---|
| `bpm`, `beat_times[]`, `downbeats[]` | beat tracker (librosa `beat_track` or **essentia**/`madmom`-style; start with librosa) | perfectly locked beat grid, bar counting |
| `sections[]` `{start, end, label: intro/verse/build/drop/break/outro, energy}` | novelty curve from self-similarity matrix + RMS/onset density | world changes, cue placement |
| `drops[]` | big energy jump after a rising section + low-end return | pyro/confetti/camera punch |
| `energy_curve` (2 Hz) | RMS + spectral centroid, normalised per track | lighting intensity, sky |
| `key`, `mode` | chroma + key profile | colour wheel offset (minor → cooler hues) |
| `loudness_lufs`, `replaygain` | pyloudnorm | also fixes volume jumps (doc 03) |
| `waveform_peaks` (≈ 1 000 points) | downsampled abs max | dock scrubber (doc 01) |

Size per track ≈ 10–20 KB JSON (compressed in DB). Cost ≈ 1–3 s CPU per song;
runs in the existing job queue (`jobs.py`) at low priority.

Packaging: librosa pulls numpy/scipy/numba — big for the PyInstaller bundle. Plan:
- **Phase F1** ships a **lightweight analyser** (numpy + our own onset/beat code, or
  `aubio` wheels — ~2 MB) so the desktop installer stays small.
- librosa/essentia optional extra for Docker/power users (`pip install chillstation[analysis]`).

### 4b. Live analysis (browser, every frame) — *the detail and the fallback*

Upgrade `vibe.ts` into `festival/listen.ts`:
- **6 bands** (sub 20–60, bass 60–250, low-mid, mid, high-mid, air) with per-band
  adaptive normalisation (so quiet songs still move).
- **Per-band onset** detection (spectral flux) → kick / snare / hat triggers.
- **Beat phase lock (PLL):** when an offline beat grid exists, align it to
  `audio.currentTime` (plus measured output latency `AudioContext.outputLatency`) →
  `beatPhase` 0→1 and `barPhase` 0→1 every frame, *ahead* of the sound, never late.
  Without offline data, the PLL locks to live kicks after ~8 beats.
- **Stereo width** from existing `left/right` analysers → lasers spread wider.
- Output one struct, shared by all fixtures:
  ```ts
  interface LiveBands { sub, bass, lowMid, mid, highMid, air, energy: number;
    kick, snare, hat: number /* decaying 0–1 triggers */;
    beatPhase, barPhase: number; bar: number; section: SectionLabel;
    toDrop: number | null /* seconds until next drop */ }
  ```

### 4c. iPhone / no-Web-Audio path
Web Audio stops on iOS lock, so today iOS only "breathes". With offline analysis we
**don't need the live analyser at all**: drive the whole show from
`audio.currentTime` + the stored beat grid/energy curve. iPhone gets the full festival
(it's then a "pre-choreographed" show) — a real upgrade over today.

---

## 5. The Show Director

`festival/director.ts` — pure TS, no rendering, unit-testable.

Input: `TrackAnalysis` (or live estimates) + current world.
Output: a **cue timeline** compiled when the track starts, plus live micro-cues.

**Cue grammar (examples)**
```
section=build         → lights.tighten(beams→centre), crowd.handsUp(ramp),
                        haze.thicken, led.countdown(bars left), riser.sweep
toDrop <= 1 bar       → blackout(0.5 beat)  [respects photosafe]
drop                  → pyro.row, confetti.burst, lasers.fan(max), camera.punch,
                        crowd.jump(on beat 1)
section=break         → lights.soft(tint-3), camera.slowOrbit, fireflies/lighters
every bar (groove)    → beams.chase(left→right)
every 4 bars          → camera.cut(next shot)
kick (live)           → strobe.tap (rate-capped), floor.pulse
song end              → confetti + fade, world can change for next track
```
- **Rule tables per world** (JSON-like objects), so a new world = new rules +
  fixtures, no engine change.
- **Intensity budget:** each cue has a cost; the director keeps a rolling budget so
  the show doesn't fire pyro every 2 bars (feels expensive, like a real show).
- **Seeded randomness** per track id → the same song gets the same show every time
  (users will learn and love "their" drops).
- **Transitions between songs:** with crossfade/Auto-DJ (doc 03), the director blends
  two timelines; world change happens on a camera cut at the mix point.

---

## 6. User controls

In the dock (a "stage" icon) and Settings → Visuals:

| Control | Options |
|---|---|
| **Festival mode** | Off · Ambient (behind UI, dimmed) · Full (UI hidden, `F` key / "Enter the festival") |
| **World** | Auto (by vibe) · pin any world · Shuffle per song |
| **Quality** | Auto · Ultra · High · Medium · Low · Lite (CSS aura) |
| **Intensity** | Chill · Party · Rave (scales cue budget + camera movement) |
| **Flashing** | Photosafe (default) · Full — Full requires a warning confirm |
| **Crowd size** | slider (perf) |
| **Camera** | Auto cuts · Fixed (front of house) · Crowd POV · Drone |
| **FX pads** (power users / DJ booth mode) | Pyro · Lasers · Confetti · Blackout · Crowd jump — trigger manually |
| **Screensaver** | Desktop app: after N min idle, go full festival (Electron) |

Mini player (Electron) gets a tiny "LED wall only" version.

---

## 7. Performance plan (this must not make the app feel slow)

| Measure | Detail |
|---|---|
| **Render off the main thread** | `OffscreenCanvas` + a Web Worker running three.js (Chromium/Electron/Firefox support it; Safari 17+ ok). React scrolling never waits on WebGL. Fallback: main thread. |
| **Quality tiers** | Ultra (DPR 2, 8k crowd, bloom full) → Lite (current CSS aura). Auto picks via a 3 s benchmark at first run + continuous frame-time monitor; drops one tier if p95 frame > 22 ms for 5 s, climbs back carefully. |
| **Dynamic resolution** | Render scene at 0.5–1.0× and upscale; behind glass UI (doc 01) nobody sees the difference. |
| **Ambient mode is cheaper** | When UI is shown, scene runs at 30 fps, half res, no post-FX except bloom. Full mode = 60 fps. |
| **Pause rules** | Hidden tab / minimised window / battery saver (`navigator.getBattery` where available) / `prefers-reduced-motion` → pause or Lite. Not playing for 20 s → stop rendering (already done for the aura). |
| **Instancing everywhere** | Crowd, beams, confetti, particles = one draw call each. Target < 60 draw calls. |
| **No allocation in the frame loop** | Pre-allocated typed arrays (the current Visualizer allocates nothing per frame — keep that). |
| **Lazy load** | Engine + first world chunk loads after first paint; other worlds load on demand. |
| **Budgets (CI-checked)** | Engine chunk ≤ 250 KB gz; each world ≤ 80 KB gz; Medium tier holds 60 fps on Intel Iris Xe at 1080p. |

---

## 8. Safety & accessibility

- **Photosensitive safety (WCAG 2.3.1):** Photosafe mode (default) caps large-area
  luminance flashes at **≤ 3 per second**, no saturated-red flashes, strobes limited
  to small screen area. Full mode behind an explicit warning.
- `prefers-reduced-motion` → Lite tier with no camera motion.
- Scene is `aria-hidden`; full mode keeps captions (lyrics) and transport reachable
  by keyboard; `Esc` exits.
- UI text contrast guaranteed by the scrim (doc 01 DS4), not by dimming the show.

---

## 9. Code structure

```
apps/web/src/festival/
  index.ts             mount/unmount, mode switching, worker bootstrap
  listen.ts            live bands, onsets, PLL (replaces most of player/vibe.ts)
  timeline.ts          load TrackAnalysis, beat/bar/section lookup by time
  director.ts          cue compiler + live cue scheduler (pure, tested)
  rules/               per-world cue rule tables
  render/
    worker.ts          OffscreenCanvas three.js renderer
    renderer.ts        scene graph, tiers, post-FX
    fixtures/          ledWall.ts, movingHeads.ts, lasers.ts, crowd.ts, pyro.ts,
                       confetti.ts, haze.ts, sky.ts, fireworks.ts, cameraRig.ts
    worlds/            mainStage.ts, warehouse.ts, sunsetField.ts, forestNight.ts,
                       desert.ts, beach.ts, cosmic.ts
    shaders/           *.glsl (beam, led, crowd vertex anim, particles, sky)
  perf.ts              benchmark, frame monitor, tier switching
  FestivalLayer.tsx    React wrapper that replaces <Aura/> in Shell
  FestivalControls.tsx dock button + settings panel
backend/chillstation/
  services/analysis.py beat/section/drop/energy/key/loudness/peaks
  api/analysis.py      GET /tracks/{id}/analysis  (cached, ETag)
  migrations/versions/0003_track_analysis.py
```
`vibe.ts` keeps exporting `useVibe` (the VibeChip, CSS vars on the dock still work);
internally it reads from `festival/listen.ts`.

---

## 10. Execution phases

Each phase ends with something you can *see*. Times are dev-day estimates.

### F0 — Spike & proof (2 days)
- Prototype Main Stage with 8 beams + LED wall + 1k crowd on the main thread,
  driven by the existing live `vibe.ts` values.
- **Decision gate:** you watch it with 3 of your songs and say "yes, this direction".

### F1 — Offline analysis pipeline (3 days)
- `services/analysis.py` (lightweight analyser), `TrackAnalysis` table + migration,
  job after download/import, backfill command `python -m chillstation analyse --all`,
  `GET /tracks/{id}/analysis`.
- Tests: synthetic click tracks at 90/128/174 BPM → beat error < 20 ms; a
  silence→loud file → one drop detected.

### F2 — Listen + timeline + director (3 days)
- `listen.ts` (6 bands, onsets, PLL), `timeline.ts`, `director.ts` with Main Stage rules.
- Vitest unit tests: director given a fixture analysis emits drop cues on the right
  beat; budget prevents back-to-back pyro.

### F3 — Renderer core + Main Stage (4 days)
- Worker/OffscreenCanvas renderer, tiers, post-FX, fixtures: LED wall, moving heads,
  lasers, crowd, pyro, confetti, haze, sky, camera rig.
- `FestivalLayer` replaces `Aura` (Aura remains as Lite tier).

### F4 — More worlds (1–1.5 days each)
- Warehouse, Sunset Field, Forest Night first (cover all 4 vibes); Desert, Beach,
  Cosmic after. Auto world selection + transitions on song change.

### F5 — Controls, full mode, safety (2 days)
- Dock button, Settings → Visuals, `F` full mode, photosafe limiter, reduced-motion,
  FX pads, Electron screensaver, mini-player LED view.

### F6 — Perf hardening & iOS (2 days)
- Benchmark + auto-tier, budgets in CI (bundle size check), iOS timeline-driven mode,
  battery/hidden pause. Test matrix: Windows iGPU, Mac M-series, mid Android, iPhone.

**Total ≈ 20–25 dev-days** for 4 worlds fully polished; +1–1.5 days per extra world.

### Acceptance (whole track)
- On a known EDM track, pyro/confetti fire within ±1 frame of the drop downbeat.
- Same song → same show (seeded).
- Medium tier: 60 fps full mode / 30 fps ambient on Iris Xe 1080p; UI scroll stays
  60 fps with ambient running.
- Photosafe: automated luminance-flash test over a 60 s capture shows ≤ 3 flashes/s.
- iPhone: full show plays from timeline with the screen on; audio unaffected on lock.

---

## 11. Stretch ideas (later, not in the estimates)

- **Your crowd:** paired friends' devices appear as glowing wristbands in the crowd
  during a listening party (doc 03 §S).
- **Lyrics on the LED wall** karaoke-style, big chorus lines.
- **Phone as a light stick:** during a party, every phone's screen flashes in sync
  with the beat (BroadcastChannel/SSE + timeline).
- **Record your set:** export a 15 s vertical clip (canvas `captureStream` +
  MediaRecorder) of the drop for sharing.
- **Community worlds:** a JSON + shader "world pack" format others can make.
- **Weather:** rain/snow in the world matching your local weather.

---

## 12. Questions for you

1. Start with which **first world**: Main Stage (big EDM energy) or Sunset Field (chill)?
2. Default **Festival mode**: Ambient-always or only when you press "Enter the festival"?
3. OK to add the **backend analysis** step (a few seconds of CPU per song, one time)?
4. **Flashing**: keep Photosafe locked on, or allow the Full option behind a warning?
