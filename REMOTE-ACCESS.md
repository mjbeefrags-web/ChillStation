# Reach your ChillStation from anywhere

Pairing a phone works great on your home Wi‑Fi. This guide opens your station to the
**internet** — so you can play your library on the train, at work, on mobile data,
anywhere — **for free**, with your music staying on your own computer. Nothing is
uploaded to any service.

There are two free ways to do it. **Cloudflare Tunnel** gives your station its own
`https://…` web address that anyone can reach (best for a phone on mobile data).
**Tailscale** puts your devices on one private network (simplest, most private, but
each device has to run Tailscale). Pick one.

---

## Before you start (do this once, either option)

Your station is only as safe as its password, so set one **before** you expose it.

1. **Set a station password.** Add an environment variable `CHILL_PASSWORD` to a strong
   value (not a password you use anywhere else). On the desktop app or a server, put it
   in your `.env` file or your host's environment:

   ```
   CHILL_PASSWORD=choose-a-long-random-passphrase
   ```

2. **Tell the server its public address** so links and sign‑in cookies are correct:

   ```
   CHILL_PUBLIC_URL=https://music.yourname.example
   ```

3. Restart ChillStation. In **Settings → Access from anywhere**, "Station password"
   should now read **Set ✓**.

> **Why this is safe:** ChillStation refuses to treat a request as "trusted local" unless
> both the connection *and* the `Host` header are loopback. A tunnel carries your real
> hostname, so visitors over the internet are never auto‑trusted — they must sign in with
> the password. Keep the password secret and this stays locked down.

---

## Option A — Cloudflare Tunnel (free public https address)

You need a free Cloudflare account and a domain on Cloudflare (a cheap domain, or a free
subdomain you point at Cloudflare). No port‑forwarding, no static IP.

1. Install `cloudflared`:
   - **Windows:** `winget install --id Cloudflare.cloudflared`
   - **macOS:** `brew install cloudflared`
   - **Linux:** see https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/

2. Log in (opens your browser once):

   ```
   cloudflared tunnel login
   ```

3. Create a tunnel and give it a name:

   ```
   cloudflared tunnel create chillstation
   ```

4. Route your hostname to it (use the same host you set in `CHILL_PUBLIC_URL`):

   ```
   cloudflared tunnel route dns chillstation music.yourname.example
   ```

5. Run it, pointing at your local ChillStation (default port `8765`):

   ```
   cloudflared tunnel run --url http://localhost:8765 chillstation
   ```

   To keep it running after you close the terminal, install it as a service:
   `cloudflared service install` (Windows/macOS/Linux all supported).

6. Open `https://music.yourname.example/app/` on your phone and sign in with the station
   password. Done — you're streaming your own library over the internet.

---

## Option B — Tailscale (private, no domain needed)

Simplest and most private: your phone and your station join one encrypted network and
talk directly. The trade‑off is that every device that listens must run Tailscale.

1. Install Tailscale on the computer running ChillStation and on your phone
   (https://tailscale.com/download), and sign in to the same account on both. It's free
   for personal use.

2. On the station, note its Tailscale address — either the `100.x.x.x` IP or the
   MagicDNS name (e.g. `my-pc.tailnet-name.ts.net`) from the Tailscale admin console.

3. Make ChillStation listen beyond loopback so Tailscale can reach it:
   - **Desktop app:** Settings → turn on **“Let phones on this Wi‑Fi connect.”**
   - **Server:** start with `CHILL_HOST=0.0.0.0` (Tailscale keeps it private to your
     tailnet; don't also forward the port on your router).

4. On your phone, open `http://my-pc.tailnet-name.ts.net:8765/app/`.
   - For offline saving and "Add to Home Screen" to work fully, you want https. Turn on
     **Tailscale Serve** on the station for a free https name on your tailnet:

     ```
     tailscale serve --bg http://localhost:8765
     ```

     then use the `https://…ts.net/app/` address it prints.

---

## Install it on your phone (iPhone or Android)

Once you can open the address above on your phone:

- **iPhone (Safari):** tap **Share → Add to Home Screen.**
- **Android (Chrome):** tap the **⋮ menu → Install app** (or "Add to Home screen").

You get an app icon, a full‑screen player, lock‑screen controls, and — on https — the
**download arrow** on any album or playlist saves songs for **offline** play.

---

## Good habits

- **Keep `CHILL_PASSWORD` strong and private.** It's the only thing between the internet
  and your library.
- **Remove devices you no longer use** in Settings → Connected devices; each stays signed
  in until you do.
- **Downloads are for personal listening.** ChillStation finds audio from public sources;
  respect the law where you live and the terms of the sites it downloads from.
- Prefer **Tailscale** if you want nobody but your own devices to be able to reach the
  station at all; prefer **Cloudflare Tunnel** if you want a normal web link you can open
  anywhere without installing anything first.
