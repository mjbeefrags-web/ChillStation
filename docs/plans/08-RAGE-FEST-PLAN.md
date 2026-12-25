# Rage fest: implementation plan

The eight phases of the brief, what was built in each and how it is checked.

| Phase | Built | How it is checked |
|---|---|---|
| 1. Inspect | The existing festival, analysis, player and library; the four references plus sources on concert cameras | Findings and gaps in [the production bible](../PRODUCTION_BIBLE.md), section 2 |
| 2. Song specs | A written treatment and a generated cue sheet for each song, with times from its own recording | Kept outside the repository; made again with one command or from the desk |
| 3. Architecture | Plans as data, a deterministic runner, one engine | [Architecture](../SHOW_ARCHITECTURE.md); unit tests on every pure part |
| 4. One song | A full song taken from analysis to finished show before the rest | Contact sheets of each section in the lab |
| 5. Validate | Sync, speed, transitions, invalid pixels, flicker | [Results](#results) |
| 6. Every song | The compiler makes a show for any analysed song; the rest are played by ear | Longest stretch without a change is measured for each song |
| 7. Control desk | `/desk` | Every control exercised in the browser, at computer and phone sizes |
| 8. Optimise | Four quality levels, instanced crowd and dancers, one shared screen picture | Frame cost measured in the lab |

## Results

Measured on 2026-12-25 on one Windows PC, in the lab page unless it says otherwise.

| Check | Result |
|---|---|
| Two songs in a beatmatch | 0 to 3 ms apart from a third of a second into the overlap until it ends (one pair, in the app, both 140 BPM) |
| Frame cost | 5.6 ms median and 6.3 ms at the 95th percentile, graphics card included, at 864 × 540 on high |
| Invalid pixels | None in 33 songs. Before the fix, four of them in a light beam could black out two thirds of a frame |
| Flicker | Largest area above three flashes a second, limit 25%: 19% in the hardest song, 5% or less in nearly all of the 40 or so tested. Before the guard: 45% |
| Phone size, low quality, reduced motion | Drawn correctly in an emulated phone. Not yet run on a real one |

Not yet done: live sound judged by ear, a full headline set played end to end, and any test on a real phone or an older laptop.

## Not built, on purpose

- **Video or audio from real shows.** Nothing is sampled, traced or imitated by name.
- **Per-song code.** A song that needs something new gets a new name in the shared vocabulary, so every song can use it.
- **A second clock.** Timecode exists to keep separate machines together; here there is one machine.

## Next

1. Play a full headline set on a phone and on an older laptop and note where quality steps down.
2. Listen to every beatmatch in a set and correct songs whose tempo was read at half or double speed.
3. Let two devices share one show: one runs the desk, the other shows the festival.
