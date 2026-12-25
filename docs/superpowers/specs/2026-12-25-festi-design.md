# Festi (ChillStation v2): design and plan

**Why:** ChillStation is a good library with a light show behind it. The show is the only thing no other player has,
and today you watch it from outside. In Festi you stand in it. You can also get to your music from a phone.

**Approved by delegation:** the user asked for all five phases without further approval stops, and to pick what's best.

## Approaches considered

| Way | Trade-off |
|---|---|
| **Into the pit** (picked): rebuild the Festival Room in first person on the existing engine | Keeps the exact beat and drop timing, which is the hard part. Limited by what one person can polish |
| A new game-engine build (Unity, Unreal) | Better crowds, but no phone browser, a huge download, and the library would be a separate app |
| Better lights only | Quick, but you'd still be watching |

For Android: a small native shell in plain Java instead of the Capacitor plan in `docs/plans/04`. The web app is served
by the user's own station, and Capacitor's native bridge is meant for pages bundled in the app. A direct shell has no
third-party code and needs about four classes.

## Goals

1. Stand in a crowd that moves you, jump on the beat, push, and run the drop back.
2. Every drop differs from the last one.
3. Festi looks like itself, on a phone as much as on a desktop.
4. One website: download for Windows, macOS, Linux and Android, or open your station on a phone.
5. Nothing costs money, and no account is needed.

**Not now:** other people in your room, iPhone App Store build, hosted libraries.
**Would make it a failure:** motion sickness, flashing that can hurt someone, lost libraries, copied artists.

## Rules

- Same library: python package, `CHILL_*` variables, `chill.*` storage, cookies, data folder, app id and repository keep
  their names. Only what people see changes.
- Photosafe stays on by default, at most three flashes a second. Reduced motion means no shake, roll or thrown camera.
- One tap leaves the pit. Nobody is shown being crushed: if you go down, hands lift you.
- The performer is an original faceless figure. No real artist's face, name or stage.

## The room

- **The Band:** a woven ring of light, 44 m across, hanging over the crowd. It tilts with the music, carries the words
  as they're sung, hits the ground on some drops, and opens into a black hole that leads to the other worlds.
- **Stage:** a wall of loudspeakers whose cones move with the bass, and a runway into the middle of the crowd.
- **Crowd:** people with shoulders, elbows and heads, animated on the graphics card. They part around you.
- **Three ways in:** *In the pit* (you move), *Carry me* (hands-free, on the crowd's hands), *Watch* (the old cameras).
- **Run it back:** after a drop, jump to a few bars before it, on the bar line. Each time is harder. Resets on a new song.
- **Drops:** five kinds, chosen from the song and how many have gone before, never the same twice in a row.

| Piece | File |
|---|---|
| Drop choice, run-it-back timing, word timing (pure, unit-tested) | `apps/web/src/festival/setlist.ts` |
| Walking, jumping, pushing, falling, being carried (pure, unit-tested) | `apps/web/src/festival/body.ts` |
| Crowd | `apps/web/src/festival/crowd.ts` |
| The Band | `apps/web/src/festival/band.ts` |
| Speaker wall and runway | `apps/web/src/festival/fixtures.ts` |
| Joining it up | `apps/web/src/festival/festival.ts` |
| Controls on screen | `apps/web/src/components/PitControls.tsx` |

## The app

- New colours, type and mark from [the brand file](../../brand/FESTI-BRAND.md).
- **Festival** gets its own page and the middle tab on phones. The page is your line-up: the artists in your library set
  as a festival poster, sized by how many songs you have. Press one and you're in the pit with their set.
- Quick picks show whole titles on phones.

## Website and phone

- The site runs the real room with a built-in demo track, loaded only when you press the button.
- Downloads are wristbands, one per platform. The one for your device comes first.
- "Open your station" takes your station's address, remembers it on that device and opens `/app/`.
- Android app: enter or scan your station's address, then the web app runs with notification and lock-screen controls and
  keeps playing with the screen off. Built and signed by GitHub Actions, attached to the release.

## Order of work

1. Pure logic with tests, then crowd, Band, stage, camera, controls. Check in the lab at desktop and phone size.
2. Tokens, mark, icons, names, Festival page, quick picks, what's-new tour.
3. Website.
4. Android project and its build job.
5. Backend and web checks, accessibility pass, release.
