# Deploying ChillStation for free

Three pieces: a **PostgreSQL** database, the **backend + web app** (one container),
and the **website** (static). All have free tiers.

> **Before you go public:** downloading copyrighted audio on a server you host for
> others is legally different from a person doing it at home. Set
> `CHILL_DOWNLOADS=false` so the public instance is **browse + 30-second preview**
> only, unless you have the rights. Keep full downloading for the desktop app and
> your own private instance.

---

## 1. Database — Neon (free Postgres)

1. Create a project at [neon.tech](https://neon.tech).
2. Copy the connection string (`postgresql://user:pass@ep-xxx.neon.tech/neondb?sslmode=require`).
3. You'll give it to the backend as `DATABASE_URL`. ChillStation normalises
   `postgres://`/`postgresql://` to the `psycopg` driver and runs its Alembic
   migrations on boot — nothing to set up by hand.

Supabase's free Postgres works the same way.

---

## 2. Backend + web app — Render (or Railway / Fly.io)

The `Dockerfile` already builds the web app and serves it with the API from one
image, so any container host works.

**Render (free web service):**
1. New → Web Service → connect this GitHub repo.
2. Runtime: Docker (it finds the root `Dockerfile`).
3. Environment variables:
   | Key | Value |
   |-----|-------|
   | `DATABASE_URL` | your Neon string |
   | `CHILL_TRUST_LOCAL` | `false` (already the Docker default) |
   | `CHILL_PUBLIC_URL` | `https://your-app.onrender.com` |
   | `CHILL_DOWNLOADS` | `false` for a public instance |
   | `CHILL_STARTER` | `false` (don't auto-download on a shared host) |
   | `CHILL_PASSWORD` | a shared password, **or** leave unset and use the pairing link in the logs |
   | `CHILL_MULTIUSER` | `true` *(only once accounts land — see the handoff backlog §E/§F)* |
4. Add a persistent disk mounted at `/data` if you want uploads/library files to
   survive deploys (Render free has ephemeral disk; the DB is on Neon regardless).

Railway and Fly.io: same image, same variables. On Fly, `fly launch` from the repo
root and set the secrets with `fly secrets set`.

First visit: with `CHILL_TRUST_LOCAL=false` and no password, the server prints a
one-hour pairing link in its logs — open it once to unlock the browser.

---

## 3. Website — GitHub Pages

`.github/workflows/pages.yml` is ready. In the repo settings:
1. Settings → Pages → Source: GitHub Actions.
2. Settings → Secrets and variables → Actions → **Variables**:
   | Variable | Value |
   |----------|-------|
   | `WEB_APP_URL` | `https://your-app.onrender.com/app/` |
   | `FEEDBACK_API` | `https://your-app.onrender.com/api/v1/suggestions` (optional, powers the live idea board) |
3. Push to `main` (or run the workflow). The site builds with `SITE_BASE=/<repo>/`
   and deploys. The Download/Use-the-web-app buttons point at your station.

---

## 4. Release the desktop apps

Tag a version and `.github/workflows/release.yml` builds and publishes it:
```bash
git tag v2.0.1 && git push origin v2.0.1
```
It bundles ffmpeg + the PyInstaller server, builds the Windows, macOS (Apple
silicon) and Linux (x64) apps, and creates **one** GitHub release with every
asset the website and the auto-updater read. It also pushes a multi-arch Docker
image to `ghcr.io/<owner>/chillstation`. The builds are unsigned.

---

## Environment variables reference

| Variable | Default | Meaning |
|----------|---------|---------|
| `DATABASE_URL` / `CHILL_DATABASE_URL` | — | Postgres URL; SQLite in the data dir if unset |
| `CHILL_DATA_DIR` | `./data` (`/data` in Docker) | library DB + media |
| `CHILL_HOST` / `CHILL_PORT` | `127.0.0.1` / `8765` | bind address |
| `CHILL_TRUST_LOCAL` | `true` | trust loopback without pairing (set `false` when hosted) |
| `CHILL_FORWARDED_IPS` | `127.0.0.1` | the reverse proxy's IP, for real client IPs |
| `CHILL_PUBLIC_URL` | — | external URL behind a proxy (needed for phone offline + pairing links) |
| `CHILL_PASSWORD` | — | optional shared sign-in password |
| `CHILL_DOWNLOADS` | `true` | set `false` for a public browse + preview instance |
| `CHILL_STARTER` | `true` | download three starter albums on first run |
| `CHILL_FEEDBACK` | `true` | enable the suggestion board |
| `CHILL_CORS_ORIGINS` | GH Pages + localhost | allowed web origins |
