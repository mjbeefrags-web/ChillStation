# 06 · The surreal festival: a show that knows the song

> 2026-12-20 · Proposal, waiting for a go. Follows doc 02 (festival) and doc 05 (in-app).
> Research done in the built-in browser: Fortnite's *Astronomical* event (Wikipedia),
> the Circus Maximus tour, and the open-source music-AI tools listed in §3.

---

## 1. What we learned

**Fortnite *Astronomical* (2020)**, the bar for a virtual concert:
- There was **no fixed stage**: "the whole island was transformed into a performance space". A giant
  performer walked across the ocean, the audience was pulled **underwater** for one song, and the show ended with everyone **floating
  around a planet**. Every song was its own world.
- Combat was switched off so people could just *watch*. One show, one shared moment.
- It drew 12.3 M concurrent players and 45 M total.

**Travis Scott live (Circus Maximus, 2023–25)**, the bar for energy:
- The show is built around the **rage**: walls of fire, CO₂, the crowd jumping on cue, and a song like "Fein"
  **run back** again and again. The tour page notes it was played "a different number of times each show".
- The drop is a *physical event*: everything (fire, lights, crowd) lands on the same downbeat.

**Where ChillStation is today (v2.1)**: a good 3D stage that **reacts** to the song in real time.
It guesses a drop from loudness and can only fire *after* the drop lands. It knows nothing about
vocals, ad-libs or song structure, and it's one stage in one world.

**The gap:** live shows are **choreographed ahead of time**. The lighting designer knows the drop is
in 8 bars and builds tension toward it. That's the step we're missing, and AI can do it for every song.

---

## 2. The idea: every song gets a *show script*

When a song is downloaded or added, the station runs AI analysis **once** (free, local, in the
background job queue) and saves a **show script** next to the song. Then the festival plays
*from the script*, like a real lighting desk running a timecoded show, instead of guessing live.

```
song.mp3 ──► [beats + bars]  ──►  show script (JSON, cached by file hash)
         ──► [sections]           • every beat & downbeat (exact)
         ──► [stems: vocals,      • sections: intro/verse/chorus/build/DROP/break/outro
              drums, bass, other] • drop moments + an 8–16 bar build-up window before each
         ──► [vocal events]       • vocal phrases, ad-libs ("yeah", "ayy", "let's go", "skrrt")
                                  • per-stem energy curves (drums, bass, vocals, other) at 50 fps
                                  • "hype" curve, repeated choruses ("run it back" moments)
```

Songs not analysed yet still work with today's live mode. Once the script lands, the show upgrades itself.

---

## 3. AI tools (all free, run on the user's own computer)

| Job | Tool | Notes |
|---|---|---|
| Beats, downbeats, tempo | **Beat This!** (CPJKU, ISMIR 2024, MIT code) | Accurate across genres incl. hip-hop/trap; PyTorch; `pip install beat-this`. *Check the checkpoint licence before bundling (the repo recently "clarified" it).* |
| Song sections (intro/verse/chorus…) | **All-In-One** (MIT): beats + downbeats + labelled segments | Best quality, but needs NATTEN **compiled from source on Windows**, too fragile for end users. Use for research or Docker; ship our own section finder instead (below). |
| Stems: vocals / drums / bass / other | **Demucs v4** (htdemucs) | The standard. About 1× song length on CPU, much faster on GPU. Gives us *isolated vocals*, which unlock everything vocal. |
| Words + timing (lyrics, ad-libs) | **faster-whisper** with word timestamps, run on the **vocal stem** | Finds *what* was said and *when*. Ad-libs = short interjections in gaps or under the main vocal. |
| Section + drop finder | **Ours** (numpy/librosa): self-similarity on chroma + per-stem energy, snapped to downbeats | A drop = drums+bass jump after a low-drums window with a rising "other" stem (riser). Gives each drop a confidence score. |

Costs nothing per user: no cloud, no API bills. Models download once (~300 MB total) as an
**optional "Show AI" add-on** in Settings, so the base install stays small.

---

## 4. The director, reborn: choreographed, not reactive

**Build-ups (the thing that makes it feel real):** the script tells us a drop is coming, so 16 bars
out the director starts a **tension sequence**:
- the lights narrow and speed up (8ths, then 16ths, then 32nds), lasers fold into one beam, the LED wall counts down
- the camera slowly pushes in; the crowd crouches (the "get down… JUMP" moment)
- the riser in the *other* stem drives white noise, haze thickens, and the sky darkens
- **one beat of silence and blackout**, then everything lands *exactly* on the drop downbeat: a pyro wall,
  confetti cannons, a strobe hit, crowd jump, camera punch, and a world change (§5)

**Ad-libs become cues.** Each detected ad-lib fires its own effect, timed to the word:
| Ad-lib (examples) | Cue |
|---|---|
| "yeah" / "ayy" | flame burst on the beat, stage lip |
| "let's go" / "go" | crowd jump + confetti puff |
| "skrrt" / "brr" | laser sweep stab |
| "it's lit" / "straight up" | fire columns across the stage |
| any shout | the word flashes huge on the LED wall in the album's typeface colours |

The vocal stem's energy drives the **performer spotlight** and the LED "mouth" glow. The drums stem
drives strobes and kicks, the bass stem drives subwoofer shake and floor ripples, and "other" drives the colour wash.
Each layer of the music now has its own job on stage, which is how real lighting designers work.

**Lyrics on stage:** the current line appears as giant LED/hologram type on choruses (karaoke-style,
from the whisper timings or the existing synced lyrics).

**"Run it back":** when the script spots the same chorus coming again, the show replays its best
moment from the first time and makes it bigger.

---

## 5. Surreal: the world changes with the song (the *Astronomical* idea, made our own)

One stage, many **worlds**, switched on drops and section changes with a short transition (portal
ring, white-out, or the camera diving through the LED wall):

| World | What happens | When |
|---|---|---|
| **Main Stage** | today's festival, upgraded | intro, verses |
| **The Deep** | the crowd sinks: caustic light, bubbles, slow jellyfish lights, muffled kick ripples | breaks, slow songs |
| **Orbit** | the stage floats in space: a planet rises behind the truss, the crowd drifts, meteor showers on snares | big final drop |
| **Inferno** | lava floor, fire tornadoes on ad-libs, heat haze | rage/trap drops |
| **Cathedral of Light** | the stage turns into giant columns of light beams, choir-like and slow | emotional choruses |
| **Album world** | built from the cover: colours, a hologram of the cover, the sky as the artwork | always available |

**The giant performer:** a *faceless, original* figure made of light and particles (never a real
person's likeness: no deepfakes, no artist lookalikes). It strides across the sky between worlds,
dances procedurally to the beat grid, and its chest pulses with the vocal stem. On the final drop it
reaches down over the crowd.

**Bullet-time drops:** the last half-beat before a drop slows the *visuals* (not the audio) to 15%,
then they snap back to full speed on the downbeat. It's cheap to do and very powerful.

---

## 6. Quality: from "good WebGL" to "game engine"

| Upgrade | How | Effect |
|---|---|---|
| **WebGPU renderer** (three.js `WebGPURenderer`, falls back to WebGL2 on its own) | swap renderer; port shaders to TSL | far more particles and lights, compute shaders |
| **Volumetric beams** | ray-marched cone shader with 3D noise haze, depth-aware | real light shafts cutting through smoke, not flat cones |
| **GPU particle engine** | compute-shader particles (WebGPU), 200k+ on desktop | dense pyro, sparks, confetti, embers that drift |
| **Real fire** | noise-advected volumetric flame shader + flipbook fallback | fire columns that look like fire |
| **Wet reflective floor** | planar reflection on the deck and floor | every beam reflected; it instantly reads as "premium" |
| **Cinematic post** | bloom (exists) + depth of field on close shots, chromatic aberration and lens dirt on drops, film grain, motion blur on punches, god rays | that "concert film" look |
| **Better crowd** | vertex-animation-texture people (jump, wave, hands up, mosh), phone lights, flags | a crowd that's alive, not boxes |
| **Volumetric clouds / sky** | ray-marched clouds lit from below by the stage | scale and atmosphere |
| **Adaptive quality** | keep the existing tiers + a GPU benchmark on first run | phones stay smooth, PCs go wild |

Photosafe stays the law: at most 3 flashes per second, by default.

---

## 7. Plan (in order, each one shippable)

| Phase | What ships | Size |
|---|---|---|
| **S1 · Show script v1** | backend job: Beat This! beats/downbeats + our section and drop finder (no stems yet) → `GET /tracks/{id}/show`; the festival follows exact bars and *anticipates* drops with the 16-bar build-up sequence | 1–2 sessions |
| **S2 · Look upgrade** | volumetric beams, wet floor, real fire, better post, crowd animation (WebGL first) | 2 sessions |
| **S3 · Stems + ad-libs** | Demucs + faster-whisper as the optional "Show AI" add-on; per-stem lighting, ad-lib cues, lyric hologram | 2 sessions |
| **S4 · Worlds** | The Deep, Orbit, Inferno, Cathedral; portal transitions; bullet-time drops; the giant light performer | 2–3 sessions |
| **S5 · WebGPU** | renderer switch, compute particles, volumetric clouds | 2 sessions |
| **S6 · Shared shows** | (from doc 03) listening parties where everyone sees the same drop at the same moment | later |

**Recommended start: S1.** Knowing the drop in advance is the single biggest jump in "it feels real",
and every later phase uses the show script.

---

## 8. Next steps for the rest of the app (own research)

What the big services have that we still don't, by impact:
1. **Gapless + beat-matched transitions.** Apple Music added DJ-style AutoMix transitions. With beat
   grids from S1 we can crossfade *on the beat* between songs, which most services can't, and the festival
   can do a world transition at the same moment.
2. **Phones (doc 04).** HTTPS through Tailscale so the PWA installs on iPhone and Android, plus the "Tap to update" button.
3. **Loudness levelling.** The "Rich playback" limiter (2.0.5) is a start; per-track loudness from the same
   analysis job makes it exact.
4. **Shareable moments.** Record a 15-second clip of the festival drop and share it (MediaRecorder on the canvas
   plus the audio), which is free marketing.
5. **Listening parties** (doc 03 P-series): synced playback plus a synced show.

## 9. Risks
- **CPU time:** Demucs on a slow PC can take minutes per song. Run it in the background, one at a time, only on
  songs you play; it's an optional add-on.
- **Licences:** check the Beat This! checkpoint licence and Demucs model weights before bundling.
- **Install size:** PyTorch is large, so ship the models as a separate opt-in download, never in the base installer.
- **Likeness:** the performer stays an original, faceless figure; we don't recreate real artists or Fortnite assets.
