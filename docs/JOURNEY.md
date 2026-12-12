# ChillStation — the build journey, and what it teaches

*From a Django prototype to a self-updating desktop app that installs itself, in five days.*
Written 2026-12-12, grounded in the actual git history and the day's debugging.

This is a retrospective, not a manual. It tells the story of how ChillStation went from
a first Django version to v2.0.4 running on the machine, calls out the decisions that
mattered and the ones we had to fix, and ends with a **bird's-eye playbook** you can
reuse on the next project of this shape.

---

## 1. What we were building

> Search any song → download a free copy → file it into your own library → play it
> anywhere (web, desktop, phone). Self-hosted. "Never pay for music again."

One promise, one core loop. Everything else — the recommender, the visualiser, the
auto-update — hangs off that loop. Keep that in mind; the lessons at the end all come
back to *protecting the core loop and the way it ships*.

---

## 2. The timeline (what actually happened)

| When | Commit | What changed | Why it mattered |
|---|---|---|---|
| **Dec 7** | `3d87fee` | **Django prototype.** `manage.py`, `ChillStation/settings.py`, a `radio` app with models/views/admin and 3 migrations. | The idea, proven as a server-rendered web app. Classic Django. |
| **Dec 11 14:23** | `59a1f69` | **Rebuild as ChillStation** — catalog search, downloads, a real player and UI. | The product took shape, still on the Django base. |
| **Dec 11 18:39** | `6880074` | **ChillStation 2.0 — the pivot.** Django removed entirely; replaced with **FastAPI + SQLAlchemy 2 + Alembic** (SQLite or Postgres). Added the **Electron Windows app**, **Docker**, and **CI**. | The architecture that still stands. One backend that ships three ways. |
| **Dec 12 15:22** | `c7d400e` | Recap ("your year"), taste **Portrait**, **Import**, **Shelves**; the site's Download page; first **Mac/Linux** build jobs. | Breadth features + the start of real multi-platform shipping. |
| **Dec 12 15:23–18:16** | `33f853d` → `1b91127` | **Release hardening.** Fixed the Docker build, published the first complete release, fixed the Linux AppImage naming, made every platform build independently, shipped **v2.0.2**. | Getting from "it builds on my machine" to "a release exists users can download." |
| **Dec 12 19:05** | `687e868` | **Free local recommender** + Discover ("Made for you") + queue suggestions + album right-click menus. | The flagship "AI" feature — with no paid API. |
| **Dec 12 19:45** | `6ee9cfc` | **In-app "Restart to update" flow** (VS Code style) + a **one-command release script**. | Turned "push code" into "users get a prompt and click." |
| **Dec 12 19:48** | `ebc10be` | UI: top **Music/Podcasts/Audiobooks** tabs, **Ctrl +/− zoom**, card lift. | Polish the main plan asked for. |
| **Dec 12 19:49** | `addd75b` | **Release v2.0.4** — all four builds (Win/mac/Linux/Docker) green, full installers + `latest.yml` update feeds published. | The first release the auto-updater can actually serve. |
| **Dec 12 19:51** | `22a9879` | Project explainer + **fixed the release script's tag push**. | Docs, and a real bug caught (below). |
| **Dec 12 ~20:00** | — | Diagnosed a scary-looking "server unreachable", confirmed it was transient, then **installed v2.0.4 onto the running machine** and verified music + every new feature. | The app the user is holding is the new one. |

Fifteen commits. One framework migration. One day that went from "add a recommender"
to "the updated app is running in front of you."

---

## 3. The decisions that held up

These are the choices that, in hindsight, were right — and the reasoning, so you can
reapply the *reasoning*, not just copy the choice.

- **Django → FastAPI, once the target became "a server bundled inside a desktop app."**
  Django is excellent for a server-rendered site with an admin. But the moment the plan
  was "freeze the backend into a `.exe` the user runs locally," we wanted the *smallest
  embeddable* async server with OpenAPI for free. FastAPI + SQLAlchemy froze cleanly
  into PyInstaller; Django's batteries were weight we'd ship and not use.
  **Lesson: choose the backend for the delivery target, not the demo.**

- **SQLite by default, Postgres optional.** A personal library has one writer. SQLite in
  WAL mode needs zero services to install and travels with the app. Postgres stays a
  one-env-var upgrade for a shared instance. **Lesson: match the datastore to the real
  concurrency, not to what looks "production".**

- **A DB-backed job queue instead of Redis/Celery.** Downloads are rows; workers are
  in-process. They survive a restart and add no services to a self-hosted install.
  **Lesson: every extra service is a thing the user has to run. Earn it.**

- **One React client, three surfaces.** Web tab, installable PWA, and the Electron
  window all load the *same* bundle from the same server. The API contract is generated
  from the backend's OpenAPI (`npm run gen:api`), so the types can't drift.
  **Lesson: one source of truth for the API; generate the client, don't hand-write it.**

- **Electron + PyInstaller.** The user never installs Python. The desktop app carries a
  frozen server in `resources/server` and talks to it over loopback.
  **Lesson: ship the runtime, don't ask the user to.**

- **A "free AI" that's actually simple heuristics.** The recommender is recency-decayed
  artist/album affinity from the play history, nudged by likes. No external API, nothing
  leaves the machine, and it produced a believable "Because you listened to Travis Scott"
  mix after *one* play. **Lesson: a lot of "AI" is a good heuristic with honest framing.**

- **Tag-driven releases.** Pushing `vX.Y.Z` is the single trigger that builds all
  platforms and publishes one release the updater reads. **Lesson: make "release" one
  deliberate, scriptable event.**

---

## 4. The bugs of the day (where the real lessons live)

Three things broke today. Each one is a transferable lesson.

### 4.1 The lightweight-tag trap
The one-command release script bumped versions, committed, tagged, and pushed with
`git push origin <branch> --follow-tags`. The branch pushed; **no release built.**
Cause: `--follow-tags` only pushes *annotated* tags, and the script had made a
*lightweight* one. The tag sat local; CI never fired.
**Fix:** annotate the tag (`git tag -a`) and push it explicitly.
**Lesson: the release automation isn't done until you've watched a tag actually trigger
the pipeline. "It pushed" ≠ "it released."**

### 4.2 The in-place update that didn't take
We installed v2.0.4 over v2.0.3 — the files on disk became 2.0.4, but the app in front
of the user was *still running the old version in memory.* Launching the new `.exe` did
nothing visible, because the **single-instance lock** made the new launch just ping the
old instance. The update only "took" after we fully stopped the old processes and
relaunched.
**Lesson: an external installer can swap files, but it can't swap a running process.
Real auto-update has to come from *inside* the app (`quitAndInstall`), which quits
itself and relaunches. Design for that from the start — which is exactly why the in-app
"Restart to update" flow exists now.** Also: the old `autoInstallOnAppQuit` only fires on
a genuine quit, and a tray app doesn't quit when you close its window — so "it
downloaded" didn't mean "it installed."

### 4.3 The scary error that wasn't
The app flashed *"ChillStation isn't reachable. Is the server running?"* The instinct is
"the server crashed." The discipline is to find where that string comes from before
believing it. It's emitted at `client.ts` **only when a fetch returns `status === 0`** —
a raw connection failure, usually a one-frame startup race — and the server already waits
for its own health check before loading the window. Probing directly: health `200`,
every track streaming `206`. The error was a transient blip that had already recovered.
**Lesson: read the actual source of an error message before acting on its tone. Separate
transient from systemic by probing the dependency directly.**

---

## 5. Lessons learned, grouped

**Architecture**
- Pick the stack for how it *ships*, not how it demos. The desktop target is what killed Django here.
- Fewer services = fewer things the user runs. SQLite + in-process workers beat Redis/Celery for a self-hosted app.
- Generate your API client from the server. Drift is a class of bug you can delete.

**Shipping & releases**
- Make releasing one command *and* one trigger. We have `npm run release` → annotated tag → CI → one GitHub release.
- Watch the tag fire the first time. Automation you haven't seen succeed is a guess.
- Build auto-update in *before* you need it. v2.0.3 → v2.0.4 had to be installed by hand *because* v2.0.3 predated the in-app updater. From v2.0.4 on, it's click-to-restart. The running version always controls the update UX, so the nice flow only reaches users one release after you add it.

**Desktop specifics**
- The running process, not the files on disk, is "the app." Update from inside it.
- Know the exact trigger of your updater (quit vs. window-close; annotated vs. lightweight tag; packaged vs. dev).
- Single-instance locks are great for users and a trap for scripted relaunches.

**Debugging**
- Trace an error to its source string before trusting its wording.
- Probe the dependency directly (curl the health endpoint, stream a track) to split transient from systemic.
- Preview against a *copy* of real data, never the live library. We duplicated the SQLite DB into a scratch dir every time.

**Product & money (the honest part)**
- Charge for *software features* (an AI tier, sync, hosting), not for the music — monetizing downloaded audio is a legal trap.
- There's no "store the ad money without an identity" shortcut: ad networks and processors require a real payout identity and tax details. Plan for that or skip ads.
- Anti-piracy fights the open-source/local-files model. Only *server-side* features are truly protectable; accept that and price accordingly.
- Ship releases deliberately, not on every commit — CI minutes and user patience are finite.

---

## 6. Bird's-eye view — a playbook for the next project

This shape of project — **a utility that searches → fetches → stores → plays/uses
something, and ships to desktop + web + container** — follows a repeatable path. Steps,
in order:

1. **Write the one-line promise and the core loop.** If you can't say it in a sentence,
   you're not ready to build. ("Search → download → file → play, self-hosted.")

2. **Prototype the core loop end-to-end first**, ugly and all. Prove the risky part
   (here: metadata search + yt-dlp download + playable file) before any polish. Our
   Django version existed to prove exactly this.

3. **Re-pick the stack once you know the delivery target.** Don't marry the prototype's
   framework. We moved Django → FastAPI the moment "bundle it into a desktop app" became
   the goal. An embeddable, async, OpenAPI-emitting server is gold for this shape.

4. **Go local-first on data.** SQLite in WAL mode, a clear one-env-var path to Postgres
   for the hosted case. Keep a job queue in the database, not a separate broker.

5. **One client, generated types, three surfaces.** Build the UI once; serve it as a web
   tab, an installable PWA, and inside the desktop shell. Generate the API client from
   the backend so they can't drift.

6. **Ship the runtime.** Freeze the server (PyInstaller) and wrap it (Electron) so the
   user installs nothing extra. Loopback between the two.

7. **Automate each platform's build in CI**, independently, so one failing target doesn't
   block the rest. Treat a *release* as a single tagged event.

8. **Add auto-update on day one of shipping**, before you have users — an in-app
   "download in background → prompt → restart into the new version" flow. It only helps
   from the *next* release onward, so the sooner it exists the better.

9. **Keep private data out of git from the first commit.** `data/`, `media/`, `.env`,
   DB files — gitignored before they're ever created.

10. **Verify the real install path, not just the dev server.** `npm run dev` working is
    not "it ships." Test the frozen build, the installer, and the update. Probe health
    and a real request on the installed app.

11. **Decide the money story honestly up front.** Software features, not content. Real
    payout identity for ads. Server-side for anything you need to protect. Put it in the
    README so you don't drift into a legal or technical dead end later.

12. **Keep a running log like this one.** The bugs you hit (lightweight tags,
    single-instance relaunch, transient connection errors) are the same bugs the next
    project hits. A retrospective is cheaper than relearning.

---

### The one-paragraph version

Prove the core loop fast, then choose the stack for how you'll *ship* it — for a
bundled desktop app that means a small embeddable server (FastAPI) over a heavy
framework (Django), local-first storage (SQLite), and as few background services as you
can get away with. Build one client, generate its API types, and ship it as web + PWA +
desktop from a single codebase with per-platform CI. Make releasing one tagged command
and wire in-app auto-update early. Keep secrets and user data out of git from commit one,
test the installed app and not just the dev server, and be honest that you sell software,
not content. Do that, and "push an update" becomes "the user clicks Restart and your new
work is running on their machine" — which is exactly where this project ended today.
