# 04 · Phone first: iPhone + Android, with free updates

> Status: **PROPOSAL.** Your direction (2026-12-20): phone-first UI (mockup E), the
> festival is what sets the app apart, and **getting the app and its updates must cost
> nothing**: no App Store fee, no Play Store fee, no servers we pay for.
> Companions: [01](01-UI-DESIGN-OPTIONS.md) · [02](02-FESTIVAL-BACKGROUND.md) · [03](03-FEATURES-AND-ARCHITECTURE.md)

---

## 0. The constraints, honestly

| Route | Cost | Verdict |
|---|---|---|
| Apple App Store | $99 / year developer account | ✗ not free |
| iOS sideloading (AltStore/SideStore with a free Apple ID) | free, but the app stops working every **7 days** until re-signed, max 3 apps | ✗ too fragile for users |
| Google Play | $25 one-time + review | ✗ not free (fine later if you want) |
| **PWA (install from the browser)** | free, works on **both** iPhone and Android | ✅ **main route** |
| **Android APK on GitHub Releases** | free (GitHub Actions + Releases on a public repo) | ✅ optional second route for Android |

**So: the PWA is the app on iPhone and Android.** It's the same React app we already
have (`apps/web`). "Add to Home Screen" puts a ChillStation icon on the phone,
it opens full screen with no browser bars, plays offline from the cache, and updates
itself. Android users can also get an APK later.

### The one hard requirement: HTTPS
Phones only allow a service worker (offline + install + update button) on **HTTPS**.
Today a phone pairs to `http://192.168.x.x:8765`, which is plain HTTP, so on a phone
the app currently **can't install properly, can't save offline and can't update itself**.
Fixing that is step one.

---

## 1. How a phone reaches your library, for free

ChillStation is self-hosted: the library lives on your PC (desktop app) or a Docker box.
The phone is a client of that server. Three free ways to give it HTTPS:

| Option | How | Works away from home | Setup for the user |
|---|---|---|---|
| **A. Tailscale (recommended)** | Free personal plan. `tailscale serve` gives the PC a real HTTPS address like `https://my-pc.tailnet-name.ts.net` with a trusted certificate | ✅ anywhere (4G, work Wi-Fi) | Install Tailscale on the PC and phone, sign in to both. The desktop app can run the `serve` command itself |
| **B. Cloudflare Tunnel** | Free. Quick tunnels give a random `*.trycloudflare.com` HTTPS URL; a named tunnel needs a domain you own | ✅ | One click in our app, but the URL is public, so the server password becomes required |
| **C. Local HTTPS certificate** | Desktop app makes a local certificate, the user installs and trusts it on the phone | ✗ home Wi-Fi only | Fiddly on iPhone (install a profile, then turn on trust) |

**Plan:** build **A** into the desktop app: Settings → *Use on your phone* → a guided
3-step card (install Tailscale → sign in → we run `tailscale serve --bg 8765` and show
a QR code of the `https://…ts.net/app/` URL). Keep **B** as an advanced option with the
password forced on. Keep the existing QR pairing on top of either for device auth.

> Why not host the web app on GitHub Pages and have it call the home PC? An HTTPS page
> can't call an `http://` LAN server (browsers block mixed content and private-network
> requests). The server has to be HTTPS itself, which is why we use A or B.

---

## 2. "Update" button on every surface when you push

### How updates flow today
```
git tag vX.Y.Z  →  release.yml  →  GitHub Release  →  desktop app auto-updates
                                                       (bar: "Restart to update")
phone (PWA)  →  loads the web app from that server  →  no update prompt at all
```

### Target: two channels, both free
| Channel | Trigger | Who gets it |
|---|---|---|
| **Stable** | you run `npm run release` (tag) | everyone by default |
| **Edge** (new) | **every push to `main`/`chillstation-rebuild`** that passes CI | you and testers who pick "Edge" in Settings → Updates |

This gives you "update button when I commit" without forcing half-finished builds on
everyone. GitHub Actions minutes and Releases storage are **free for public repos**
(the repo is `mjbeefrags-web/ChillStation`). If the repo ever goes private, the free
tier is 2,000 min/month, so Edge would build only the web bundle, not all desktop installers.

### 2a. Phone / PWA update button (core work)
1. **Version the service worker.** Vite build writes `version.json`
   (`{version, commit, builtAt}`) and stamps the commit hash into `sw.js`
   (`const VERSION = "__BUILD__"`) so every build gives the browser a changed SW file,
   which it then picks up as an update.
2. **Stop the silent swap.** Remove `self.skipWaiting()` on install. The new worker
   waits; the page listens for `registration.waiting` and shows:
   > ✦ **New ChillStation ready**: *Tap to update* (with "What's new" from the commit messages)
3. Tap → `postMessage({type: "SKIP_WAITING"})` → worker activates → page reloads,
   **keeping the current song and position** (player state is already saved in
   localStorage under `chill.player.v2`).
4. Check for updates on app open, when the app comes back to the foreground
   (`visibilitychange`), and every 30 min (`registration.update()`).
5. Same `UpdatePrompt` component for both: desktop (Electron bridge) and phone (SW).

### 2b. Where does the phone's new version come from?
The phone loads the web app **from your server**, so the phone updates when the server
updates:
- **Desktop app server**: already auto-updates from GitHub Releases. After it restarts,
  phones see the new `sw.js` and show the button. ✅
- **Docker server**: add an in-app check: the server compares its version to the latest
  GitHub release (or the Edge build) and shows the owner *"Server update available"*
  with the one-line command (`docker compose pull && docker compose up -d`). Optional:
  document Watchtower for fully automatic updates.
- **Web-only hot update (Edge, optional):** the server can download just the new web
  bundle (`web-dist.zip` from the release) into `data/web/` and serve it without a full
  server update, as long as the API version matches (`/api/v1/system` reports
  `api_version`; the bundle declares the version it needs). This makes UI and festival
  changes reach phones within minutes of a push.

### 2c. Android APK (optional, phase M-4)
- Wrap `apps/web` in **Capacitor** (`apps/mobile/`). It gets proper background audio,
  lock-screen controls and a home-screen icon without Chrome's install prompt.
- GitHub Actions builds a signed APK (keystore stored in repo secrets, generated
  once, free) and attaches it to each release / Edge pre-release.
- In-app: check the GitHub Releases API → "Update" → download the APK → Android's
  own installer screen (the user taps Install; Android requires that).
- Users who prefer it can also track the repo in **Obtainium** (free, open-source
  updater for GitHub-released APKs).
- **iPhone stays on the PWA.** No free native route exists that doesn't expire weekly.

---

## 3. Making the PWA feel native on phones

| Item | Detail |
|---|---|
| Install prompt | Android: catch `beforeinstallprompt` and show our own "Install app" button. iPhone: a one-time guide sheet ("Share → Add to Home Screen") shown only in Safari when not installed |
| Lock screen & headphone controls | Media Session API (title, art, play/pause/next/prev/seek); check whether `engine.ts` already sets it and fill any gaps |
| Background audio | Works in installed PWAs on Android. On iPhone it has been unreliable across iOS versions, so **test on a real device early (M-1)**. If it fails, the festival's iPhone mode already avoids Web Audio (doc 02 §4c), which removes the main cause |
| Safe areas | `env(safe-area-inset-*)` on the tab bar, mini player and full-screen player |
| Gestures | swipe up for the player, swipe left/right on the cover to skip, long-press for the queue (mockup E) |
| Haptics | `navigator.vibrate` on Android for like/skip (no-op on iPhone) |
| Offline packs | existing "save offline" plus a storage meter and "auto-save liked songs" |
| Splash/icons | iOS `apple-touch-icon` + `apple-touch-startup-image` set; maskable icons already exist |
| Push "update ready" (later) | Web Push works on Android and on iOS 16.4+ for installed PWAs, but needs a push service. Skip until there's a reason; the in-app button covers updates |

---

## 4. Phone-first UI (from mockup E), applied to the real app

- `< 768px`: bottom tabs **Home · Search · Festival · Library**, mini player above
  the tabs, swipe-up full player with the festival behind the cover.
- **Festival tab** = straight into full-screen show with lyrics captions.
- `≥ 768px`: the same components in a 3-column grid (rail · content · queue) over the
  festival, keeping the glass look from the index page you liked.
- The festival renders at a lower quality tier on phones by default (doc 02 §7) and
  pauses when the app is in the background to save battery.

---

## 5. Phases

| Phase | Work | Done when |
|---|---|---|
| **M-1 HTTPS + real-device test** (2 d) | Tailscale guided setup in desktop Settings; Cloudflare quick-tunnel option with password forced on; check iPhone + Android install, offline and background audio | App installs from home screen on both phones over HTTPS, plays with the screen locked (or the iPhone limits are written down) |
| **M-2 Update button** (2 d) | versioned SW, no silent swap, `UpdatePrompt` for SW, resume-after-update, `version.json`, update checks on focus | Push a change → server updates → phone shows "Tap to update" → reloads into the same song |
| **M-3 Edge channel** (2 d) | CI job on push builds web bundle + server, publishes `edge` pre-release; Settings → Updates (Stable/Edge); Docker "update available" notice; optional web-only hot update | A commit on `chillstation-rebuild` shows an update on an Edge phone within ~10 min |
| **M-4 Android APK** (3 d, optional) | Capacitor shell, signed APK in CI, in-app APK updater, Obtainium docs | APK installs, plays in background, offers updates |
| **M-5 Phone-first UI** (4 d) | tabs, mini player, swipe player, safe areas, gestures, install prompts | Mockup E look on a real phone at 375 px |

---

## 6. Things you should know

- **Nobody pays anything** with the PWA + Tailscale route. The user needs a computer
  (or a Docker box) running at home, as today. A phone **can't** be the server: iPhone
  can't run the downloader.
- Every push → update for **everyone** would ship broken builds to people. Edge vs
  Stable keeps "update button on commit" for you and testers only. You decide what
  goes to Stable with `npm run release`.
- Public tunnels (option B) put your library on the internet. That's why the
  password becomes required there, and the upcoming security items (doc 03 P3) come first.
