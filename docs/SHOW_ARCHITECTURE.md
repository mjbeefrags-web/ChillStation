# How the show works

```
recording ──► analysis ──► script (bars, sections, drops, energy)
                              │
        treatment ────────────┤      written by hand, or generated from the script
        act ──────────────────┤      where the song sits in the night
                              ▼
                         compileShow ──► ShowPlan (timed cues, each with a reason)
                                              │
   playback clock ───────► ShowRunner ◄───────┴──── the desk: hold, fire, switch off, master
                              │  one Frame per screen refresh
                              ▼
                          Festival ──► rig · screens · sky · set pieces · dancers · crowd · cameras · lens
```

Everything above the `Festival` line is plain data and pure functions with tests. Only the festival draws.

## Modules

Paths are under `apps/web/src/`.

| Part of the brief | Where | What it does |
|---|---|---|
| Playback engine | `player/engine.ts` | The song, the sound chain, and handing one song over to the next on two audio elements |
| Beat and waveform analysis, onsets | `festival/analysis/` | Tempo, downbeats, sections, drops and energy. Runs once per song in the browser; the server keeps the result |
| Timeline | `show/plan.ts`, `show/compile.ts` | The data format, and the rules that turn a script and a treatment into cues |
| Cue scheduling | `show/runner.ts` | What is on at time *t* and what has just started. Deterministic: seeking anywhere gives the same state |
| Songs without analysis | `show/improvise.ts` | Plays by ear from live sections and beats |
| Scene manager | `festival/festival.ts` | Reads each frame and drives every part. The only place that knows about all of them |
| Lighting controller | `festival/rig.ts` | Where each lamp points and how bright, per look |
| Shaders and particles | `festival/glsl.ts`, `cosmos.ts`, `screens.ts`, `particles.ts` | Sky, screen pictures, fire, smoke |
| Set pieces | `festival/setpieces.ts` | The ten big ideas |
| Dancers and performer | `festival/dancers.ts`, `choreo.ts` | One instanced mesh; poses and formations are functions of the beat |
| Surprises | `festival/wild.ts` | Flags, flares, beach balls, water, smoke rings |
| Cameras | `festival/cameras.ts` | Eighteen positions as pure functions |
| Picture effects | `festival/psyche.ts` | Trails, kaleidoscope, melt, glitch, VHS, thermal, fisheye, and the tunnel between songs |
| Photosensitivity | `festival/flashguard.ts` | Last step of the picture: holds down any patch that flickers too fast, wherever it comes from |
| Transitions | `show/transitions.ts`, `show/mix.ts` | Which change, and what the two songs do while it happens |
| The night | `show/acts.ts`, `show/headline.ts` | Seven acts, and a concert out of any library |
| Live sound | `show/sound.ts` | Crowd, riser, low hit, filter |
| Song configs | `show/treatment.ts`, `show/book.ts` | Treatments, saved edits and show files to share |
| Master show state | `show/live.ts` | Connects the player, the plan and whichever festival is on screen |
| Control desk | `pages/Desk.tsx`, `components/desk/` | The interface to all of it |

## Data

A **treatment** is about fifteen choices (world, colours, sky, three screens, lighting style, camera style, dance
style, one picture effect, one to three big ideas). A **cue** is `{ id, lane, t, dur, kind, level, why }` on one of
twelve lanes. Seven lanes hold a state until the next cue; five hold events.

A saved **edit** is only what a person changed: a treatment, an act and a list of cues switched off. The plan is
compiled again from it every time, so a better compiler improves old shows. Cue ids come from lane, kind and time,
which keeps switched-off cues off.

Server: `GET /api/v1/shows/{id}` (analysis), `GET /api/v1/shows/plans`, `PUT` and `DELETE /api/v1/shows/{id}/plan`.
Edits live beside the library in `showbook/`, not with the analysis, so clearing one never loses the other.

## The control desk

| You want to | Do this |
|---|---|
| Move through the song | Click or drag on the timeline; drop flags start six seconds early |
| See why something happens | Pick its cue |
| Take over a lane | Choose **Hold**; choose **Follow the show** to give it back |
| Remove a cue or a whole lane | **Switch it off**, or untick the lane |
| Set something off now | The buttons, or keys `1` to `8` |
| Dim or kill everything | Master, or `B` |
| Perform | `F` fills the screen, `Esc` comes back |
| See the numbers | `D` |
| Change the direction | Edit under Direction; it plays at once, and **Save this show** keeps it |
| Move shows to another station | **Take your shows with you**, then **Bring in a show file** |

Only one festival runs at a time. The desk's preview stops when you walk into the full festival and returns after.

## Rules for changing it

- A new look, picture, camera or idea is a new name in `plan.ts` and one entry where it is drawn.
- Rules live in `compile.ts` with a test in `compile.test.ts`. No timers and no `Math.random` in a plan: use `rng`.
- Anything that ends a song change uses real time (`realTime`), so a slow screen doesn't stretch it.
- Guard powers in shaders with `abs` or `max`. `shaders.test.ts` fails otherwise.
- `festival-lab.html?song=<id>` opens any moment of a song without sound, for checking pictures.
