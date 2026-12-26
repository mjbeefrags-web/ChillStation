import { useQuery } from "@tanstack/react-query";
import { type Motion, useVibe } from "../player/vibe";
import { SET_NAMES, type SetChoice } from "../festival/sets";
import { type FestivalQuality, isPhone, useFestival, WORLD_NAMES } from "../festival/prefs";
import QRCode from "qrcode";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { api, type Pairing, type SystemInfo } from "../api/client";
import { invalidateLibrary, keys, queryClient, useDevices, useSystem } from "../api/hooks";
import { Icon } from "../components/Icon";
import { useWhatsNew } from "../components/WhatsNew";
import { confirm, Loading, toast } from "../components/ui";
import { plural } from "../lib/format";
import { android } from "../lib/android";
import { native, type DesktopSettings } from "../lib/native";
import { offlineSupported, removeOffline, useOffline } from "../lib/offline";
import { Link } from "react-router";
import { useSound } from "../player/sound";

export function SettingsPage() {
  const { data: system } = useSystem();
  if (!system) return <Loading />;
  const local = system.access !== "device";
  return (
    <div className="page">
      <header className="pageHead">
        <h1 className="display">Settings</h1>
        <p className="lede">Your music lives on this station. Connect your phone, add folders you already have, and set how
          {native ? " the Windows app" : " Festi"} behaves.</p>
      </header>
      {native && <UpdatesSection />}
      {native && <WindowsSection />}
      {local && <PairSection reachable={system.listening_on_lan} />}
      {local && <AccessSection system={system} />}
      {local && <DevicesSection />}
      {local && <FoldersSection />}
      {android ? <StationSection /> : !native && <InstallSection />}
      <MotionSection />
      <FestivalSection />
      <SoundSection />
      {offlineSupported && <OfflineSection />}
      <ShortcutsSection />
      <section className="section">
        <h2>About</h2>
        <dl className="kv">
          <dt>Version</dt><dd>{system.version} <button className="pillLink" type="button" onClick={() => useWhatsNew.getState().show()}><Icon name="sparkles" />What's new</button></dd>
          <dt>Running as</dt><dd>{system.mode === "desktop" ? "Windows app" : "Server"}</dd>
          <dt>This device</dt><dd>{system.access === "device" ? "Connected device" : "The station itself"}</dd>
          {system.media_dir && <><dt>Songs are saved in</dt><dd>{system.media_dir}</dd></>}
          <dt>8D versions</dt><dd>{system.ffmpeg ? "Available" : "Need FFmpeg installed"}</dd>
          <dt>Source code</dt><dd><a className="pillLink" href={`https://github.com/${system.github_repo}`} target="_blank" rel="noreferrer">
            <Icon name="github" />{system.github_repo}</a></dd>
        </dl>
      </section>
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span className="switch">
      <input type="checkbox" role="switch" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden="true" />
    </span>
  );
}

function Setting({ title, children, control }: { title: string; children?: ReactNode; control: ReactNode }) {
  return (
    <div className="setting">
      <div className="settingText"><strong>{title}</strong>{children && <span>{children}</span>}</div>
      {control}
    </div>
  );
}

// ------------------------------------------------------------------ Windows

const WINDOWS: { key: keyof DesktopSettings; title: string; body: string }[] = [
  { key: "startWithWindows", title: "Start with Windows", body: "Open Festi in the tray when you sign in, so your phone can always reach it." },
  { key: "startMinimized", title: "Start in the tray", body: "Don't open the window at startup. Music keys and your phone still work." },
  { key: "closeToTray", title: "Keep playing when the window closes", body: "Closing the window hides it in the tray instead of quitting." },
  { key: "globalHotkeys", title: "Global shortcuts", body: "Ctrl+Alt+Space play or pause, Ctrl+Alt+→ / ← next or previous, Ctrl+Alt+L like, Ctrl+Alt+S search. Work from any app." },
  { key: "notifications", title: "Song notifications", body: "Show a Windows notification when a download finishes or the song changes while the window is hidden." },
  { key: "clipboardLinks", title: "Offer to download copied links", body: "When you copy a Spotify, Apple Music or YouTube link, Festi offers to download it. Nothing is read unless this is on." },
  { key: "allowPhones", title: "Let phones on this Wi-Fi connect", body: "Opens Festi to your home network so paired phones can stream your library. Windows may ask to allow it through the firewall." },
  { key: "miniOnTop", title: "Mini player stays on top", body: "Keep the mini player above other windows." },
];

function WindowsSection() {
  const { data: settings, refetch } = useQuery({ queryKey: ["desktop-settings"], queryFn: () => native!.getSettings() });
  const set = async (patch: Partial<DesktopSettings>) => {
    await native!.setSettings(patch);
    void refetch();
    if ("allowPhones" in patch) setTimeout(() => void queryClient.invalidateQueries({ queryKey: keys.system }), 2500);
  };
  return (
    <section className="section">
      <h2>Windows app</h2>
      <p>Things only the Windows app can do: a tray icon, taskbar buttons, media keys from any app, a mini player and folders on this PC.</p>
      <div className="settingList">
        {WINDOWS.map((w) => (
          <Setting key={w.key} title={w.title} control={
            <Switch checked={Boolean(settings?.[w.key])} label={w.title} onChange={(v) => void set({ [w.key]: v })} />}>{w.body}</Setting>
        ))}
        <Setting title="Mini player" control={<button className="btn ghost" type="button" onClick={() => native!.openMiniPlayer()}><Icon name="mini" />Open</button>}>
          A small always-on-top player for when you're working.
        </Setting>
      </div>
    </section>
  );
}

function UpdatesSection() {
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    try { setMessage(await native!.checkForUpdates()); } finally { setChecking(false); }
  };
  return (
    <section className="section">
      <h2>Updates</h2>
      <div className="settingList">
        <Setting title={`Festi ${native!.version}`} control={
          <button className="btn ghost" type="button" disabled={checking} onClick={() => void check()}>
            <Icon name="retry" />{checking ? "Checking…" : "Check for updates"}
          </button>}>
          {message || "New versions download in the background. You'll get a Restart to update button when one is ready. Also in the tray menu."}
        </Setting>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ phones

function PairSection({ reachable }: { reachable: boolean }) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [qr, setQr] = useState("");
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (!pairing) return;
    setQr("");
    if (pairing.url) void QRCode.toDataURL(pairing.url, { margin: 0, width: 360, color: { dark: "#171a36", light: "#ffffff" } }).then(setQr);
    const ends = Date.now() + pairing.expires_in * 1000;
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((ends - Date.now()) / 1000));
      setLeft(s);
      if (!s) { setPairing(null); clearInterval(t); }
    }, 500);
    return () => clearInterval(t);
  }, [pairing]);

  // a phone that pairs shows up in the device list
  useEffect(() => {
    if (!pairing) return;
    const t = setInterval(() => void queryClient.invalidateQueries({ queryKey: keys.devices }), 3000);
    return () => clearInterval(t);
  }, [pairing]);

  const start = async () => {
    try { setPairing(await api.pairing()); } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <section className="section">
      <h2>Take it with you</h2>
      <p>Play your whole library on your phone or another computer. Pair once and it stays connected, no account needed.</p>
      {pairing ? (
        <div className="pairBox">
          {pairing.url && <div className="qr">{qr ? <img src={qr} alt={`QR code that opens ${pairing.url}`} /> : <span className="spinner" />}</div>}
          <div>
            <ol>
              <li>Join the same Wi-Fi as this computer.</li>
              <li>Point your phone's camera at the code and open the link.</li>
              <li>In the Android app, or another browser, open <code>{pairing.urls[0]?.split("/pair")[0].replace(/^http:\/\//, "") ?? "this station's address"}</code> and type <code>{pairing.code}</code></li>
              <li>Tap Share, then Add to Home Screen, to keep it like an app.</li>
            </ol>
            <p className="countdown">Code works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} more.</p>
            {!pairing.reachable && (
              <p className="countdown" style={{ color: "var(--lamp)" }}>
                {native ? "Turn on “Let phones on this Wi-Fi connect” above first." : "This station only listens on this computer. Restart it with --lan to let phones in."}
              </p>
            )}
            {pairing.url && <p className="pairUrl">{pairing.url}</p>}
            <button className="btn ghost" type="button" onClick={() => setPairing(null)}>Done</button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button className="btn primary big" type="button" onClick={() => void start()}><Icon name="phone" />Connect a phone</button>
          {!reachable && <span className="countdown">Phones can't reach this station yet. {native ? "Turn on “Let phones on this Wi-Fi connect”." : "Start it with --lan."}</span>}
        </div>
      )}
    </section>
  );
}

function AccessSection({ system }: { system: SystemInfo }) {
  const guide = `https://github.com/${system.github_repo}/blob/chillstation-rebuild/REMOTE-ACCESS.md`;
  return (
    <section className="section">
      <h2>Access from anywhere</h2>
      <p>Pairing above works on your home Wi-Fi. To reach your station over the internet — on the train, at work, anywhere you
        are — put it behind a free secure tunnel and sign in with a password. Your music stays on this computer; nothing is
        uploaded to anyone.</p>
      <div className="settingList">
        <Setting title="Station password" control={
          <span className="countdown" style={{ color: system.password_login ? "var(--good, var(--lamp))" : "var(--lamp)" }}>
            {system.password_login ? "Set ✓" : "Not set"}
          </span>}>
          {system.password_login
            ? "Anyone with this password can sign in from a new device, then stays connected. Change it with the CHILL_PASSWORD setting."
            : "Set CHILL_PASSWORD before you open your station to the internet, so only you can sign in. Until then, remote sign-in is off."}
        </Setting>
        <Setting title="Secure tunnel" control={
          <a className="btn primary" href={guide} target="_blank" rel="noreferrer"><Icon name="github" />Setup guide</a>}>
          A free Cloudflare Tunnel (or Tailscale) gives your station its own https web address — no port-forwarding and no
          monthly bill. The guide walks you through it in a few minutes, then you install Festi on your phone from that
          address like any app.
        </Setting>
      </div>
    </section>
  );
}

function DevicesSection() {
  const { data: devices } = useDevices();
  if (!devices?.length) return null;
  return (
    <section className="section">
      <h2>Connected devices</h2>
      <div className="settingList">
        {devices.map((d) => (
          <Setting key={d.id} title={d.name} control={
            <button className="btn ghost" type="button" onClick={async () => {
              if (!(await confirm({ title: `Disconnect ${d.name}?`, body: "It will need a new pairing code to play your music again.", ok: "Disconnect" }))) return;
              await api.forgetDevice(d.id);
              void queryClient.invalidateQueries({ queryKey: keys.devices });
            }}>Disconnect</button>}>
            {d.last_seen ? `Last played ${new Date(d.last_seen).toLocaleString()}` : `Paired ${new Date(d.created_at).toLocaleDateString()}`}
          </Setting>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ folders

function FoldersSection() {
  const { data: folders, refetch } = useQuery({ queryKey: keys.folders, queryFn: api.folders });
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async (folder: string) => {
    setBusy(true);
    try {
      const result = await api.addFolder(folder, true);
      toast(`Added ${plural(result.added, "song")} from ${folder}`);
      setPath("");
      invalidateLibrary();
      void refetch();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <h2>Music on this computer</h2>
      <p>Already have songs? Add the folder and Festi plays them where they are and picks up new files as they arrive.
        You can also drop files anywhere in this window.</p>
      <div className="settingList">
        {folders?.map((f) => (
          <Setting key={f.id} title={f.path} control={
            <div className="actionsInline">
              <button className="btn ghost" type="button" onClick={async () => {
                const r = await api.rescanFolder(f.id).catch((e) => { toast(e.message, "error"); return null; });
                if (r) { toast(r.added ? `Found ${plural(r.added, "new song")}` : "No new songs"); invalidateLibrary(); void refetch(); }
              }}>Rescan</button>
              <button className="btn ghost" type="button" onClick={async () => {
                const removeSongs = await confirm({ title: "Stop watching this folder?", ok: "Remove folder and its songs",
                  body: "Its songs leave your Festi library. The files on your computer aren't touched." });
                if (!removeSongs) return;
                await api.removeFolder(f.id, true);
                invalidateLibrary();
                void refetch();
              }}>Remove</button>
            </div>}>
            {plural(f.track_count, "song")}{f.watch ? ", watching for new files" : ""}
          </Setting>
        ))}
        <div className="setting">
          {native ? (
            <button className="btn primary" type="button" disabled={busy} onClick={async () => {
              const picked = await native!.pickFolder();
              if (picked) void add(picked);
            }}><Icon name="folder" />{busy ? "Adding…" : "Add a folder"}</button>
          ) : (
            <form style={{ display: "flex", gap: 10, flex: 1, flexWrap: "wrap" }} onSubmit={(e) => { e.preventDefault(); if (path.trim()) void add(path.trim()); }}>
              <label className="filter" style={{ flex: "1 1 260px" }}>
                <Icon name="folder" />
                <span className="visuallyHidden">Folder path</span>
                <input style={{ width: "100%" }} value={path} onChange={(e) => setPath(e.target.value)} placeholder="C:\Users\you\Music" />
              </label>
              <button className="btn primary" type="submit" disabled={busy || !path.trim()}>{busy ? "Adding…" : "Add folder"}</button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ install / offline / keys

interface InstallEvent extends Event { prompt: () => Promise<void> }
let deferred: InstallEvent | null = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallEvent; });

function StationSection() {
  return (
    <section className="section">
      <h2>This phone</h2>
      <div className="settingList">
        <Setting title="Your station" control={<button className="btn ghost" type="button" onClick={() => android?.changeStation()}>Change</button>}>
          Festi is playing from {location.host}. Change it if your station moved or you have another one.
        </Setting>
      </div>
    </section>
  );
}

function InstallSection() {
  const [available, setAvailable] = useState(Boolean(deferred));
  useEffect(() => {
    const on = () => setAvailable(true);
    addEventListener("beforeinstallprompt", on);
    return () => removeEventListener("beforeinstallprompt", on);
  }, []);
  return (
    <section className="section">
      <h2>Install</h2>
      <div className="settingList">
        <Setting title="Install this app" control={available ? (
          <button className="btn primary" type="button" onClick={async () => { await deferred?.prompt(); deferred = null; setAvailable(false); }}>Install</button>
        ) : <span className="countdown">Use your browser's menu</span>}>
          Gets its own icon, opens without browser tabs, and your phone's lock screen shows the song.
        </Setting>
        <Setting title="Festi for Android" control={
          <a className="btn ghost" href="https://github.com/mjbeefrags-web/FestiFy/releases/latest/download/Festi.apk">
            <Icon name="phone" />Download</a>}>
          Keeps playing with the screen off, on your own Wi-Fi too, with the song and its controls on the lock screen.
        </Setting>
        <Setting title="Festi for Windows" control={
          <a className="btn ghost" href="https://github.com/mjbeefrags-web/FestiFy/releases/latest" target="_blank" rel="noreferrer">
            <Icon name="windows" />Download</a>}>
          Tray, media keys from any app, a mini player, start with Windows and copying playlists to a USB stick.
        </Setting>
      </div>
    </section>
  );
}

function MotionSection() {
  const motion = useVibe((s) => s.motion);
  const setMotion = useVibe((s) => s.setMotion);
  const options: { value: Motion; label: string; body: string }[] = [
    { value: "alive", label: "Alive", body: "The room listens to each song and moves with it: drifting, glowing, grooving or rushing with the beat." },
    { value: "calm", label: "Calm", body: "Colours follow the album and breathe slowly. Nothing kicks on the beat." },
    { value: "off", label: "Off", body: "Colours follow the album and stay still." },
  ];
  return (
    <section className="section">
      <h2>Motion</h2>
      <div className="settingList">
        <Setting title="How the app moves with the music" control={
          <div className="segmented" role="radiogroup" aria-label="Motion">
            {options.map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={motion === o.value}
                onClick={() => setMotion(o.value)}>{o.label}</button>
            ))}
          </div>}>
          {options.find((o) => o.value === motion)?.body}
        </Setting>
      </div>
    </section>
  );
}

function SoundSection() {
  const voicing = useSound((s) => s.voicing);
  const normalize = useSound((s) => s.normalize);
  const set = useSound((s) => s.set);
  return (
    <section className="section">
      <h2>Sound</h2>
      <div className="settingList">
        <Setting title="Festi Sound" control={
          <Switch checked={voicing !== "off"} label="Festi Sound" onChange={(v) => set({ voicing: v ? "rich" : "off" })} />}>
          Loudness-matches every song, re-voices it for warmth, presence and air, keeps peaks under a true-peak ceiling,
          and can open headphones into space. <Link className="pillLink" to="/sound"><Icon name="waves" />Open Festi Sound</Link> for the full controls.
        </Setting>
        <Setting title="Match loudness" control={
          <Switch checked={normalize} label="Match loudness" onChange={(v) => set({ normalize: v })} />}>
          Brings every song to one loudness so nothing jumps in volume.
        </Setting>
      </div>
    </section>
  );
}

function FestivalSection() {
  const { quality, world, stand, photosafe, lyrics, surreal, vice, haptics, liveSound, set } = useFestival();
  const qualities: { value: FestivalQuality; label: string }[] = [
    { value: "auto", label: "Auto" }, { value: "low", label: "Low" }, { value: "medium", label: "Medium" },
    { value: "high", label: "High" }, { value: "ultra", label: "Ultra" },
  ];
  return (
    <section className="section">
      <h2>Festival</h2>
      <div className="settingList">
        <Setting title="Stage" control={
          <label className="select">
            <select value={stand} aria-label="Stage" onChange={(e) => set({ stand: e.target.value as SetChoice })}>
              <option value="auto">Picked by the album</option>
              {Object.entries(SET_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            <Icon name="chev-down" />
          </label>}>
          Astroworld plays on the Summit: a mountain with a tunnel of light and a giant inside it. Everything else plays in the Ribcage. Pick one to use it for every song.
        </Setting>
        <Setting title="Stage colours" control={
          <label className="select">
            <select value={world} aria-label="Stage colours" onChange={(e) => set({ world: e.target.value })}>
              <option value="show">Each song's own show</option>
              <option value="album">From the album cover</option>
              {WORLD_NAMES.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
            <Icon name="chev-down" />
          </label>}>
          Every song has a show of its own, with its own colours. You can use the album cover instead, or stay on one look.
        </Setting>
        <Setting title="Quality" control={
          <div className="segmented" role="radiogroup" aria-label="Festival quality">
            {qualities.map((q) => (
              <button key={q.value} type="button" role="radio" aria-checked={quality === q.value}
                onClick={() => set({ quality: q.value })}>{q.label}</button>
            ))}
          </div>}>
          Auto picks for this device. Lower it if the app feels slow.
        </Setting>
        <Setting title="Photosafe" control={
          <Switch checked={photosafe} label="Photosafe" onChange={(v) => {
            if (v || window.confirm("Turning Photosafe off allows fast strobe flashes, which can trigger seizures in people with photosensitive epilepsy. Turn it off?")) set({ photosafe: v });
          }} />}>
          Limits strobes to 3 flashes a second and holds back anything else in the picture that flickers too fast. Leave it on unless you're sure.
        </Setting>
        <Setting title="Set pieces" control={<Switch checked={surreal} label="Set pieces" onChange={(v) => set({ surreal: v })} />}>
          Black holes, supernovas, the giant behind the stage and the psychedelic picture effects. Off, you get a very good ordinary stage.
        </Setting>
        <Setting title="18+ scenes" control={
          <Switch checked={vice} label="18+ scenes" onChange={(v) => {
            if (!v || window.confirm("This adds people smoking, drinking and using drugs, needles included, and pictures that bend with them. Only turn it on if everybody watching is 18 or over. Turn it on?")) set({ vice: v });
          }} />}>
          Smoking, drinking and drugs, on stage and in the crowd, and what they do to the picture. Off unless you turn it on.
        </Setting>
        <Setting title="Live sound" control={<Switch checked={liveSound} label="Live sound" onChange={(v) => set({ liveSound: v })} />}>
          Inside the festival only: a crowd, a low hit under each drop, and songs that run into each other. Your files aren't changed.
        </Setting>
        <Setting title="Words on the Band" control={<Switch checked={lyrics} label="Words on the Band" onChange={(v) => set({ lyrics: v })} />}>
          Lights up each word on the ring over the pit as it's sung, when the song has synced lyrics.
        </Setting>
        {"vibrate" in navigator && isPhone && (
          <Setting title="Feel the kick" control={<Switch checked={haptics} label="Feel the kick" onChange={(v) => set({ haptics: v })} />}>
            Your phone thumps when you land, get hit, or the drop comes in.
          </Setting>
        )}
      </div>
    </section>
  );
}

function OfflineSection() {
  const saved = useOffline((s) => s.saved);
  const [usage, setUsage] = useState("");
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => e.usage && setUsage(`${(e.usage / 1024 / 1024).toFixed(0)} MB used on this device`));
  }, [saved]);
  return (
    <section className="section">
      <h2>Offline</h2>
      <div className="settingList">
        <Setting title={saved.size ? `${plural(saved.size, "song")} saved on this device` : "Nothing saved for offline"} control={
          saved.size ? <button className="btn ghost" type="button" onClick={async () => {
            if (!(await confirm({ title: "Remove offline songs?", body: "They stay in your library and stream as normal.", ok: "Remove" }))) return;
            await removeOffline([...saved].map((id) => ({ id }) as never));
          }}>Remove all</button> : null}>
          {usage || "Use the download-arrow button on any album or playlist to keep it on this device."}
        </Setting>
      </div>
    </section>
  );
}

function ShortcutsSection() {
  const keysList = [
    ["Space", "Play or pause"], ["← / →", "Back or forward 5 seconds"], ["Shift ← / →", "Previous or next song"],
    ["↑ / ↓", "Volume"], ["M", "Mute"], ["L", "Like the current song"], ["S", "Shuffle"], ["R", "Repeat"],
    ["Q", "Queue"], ["Y", "Lyrics"], ["F", "Full-screen player"], ["Ctrl K or /", "Search"],
  ];
  return (
    <section className="section">
      <h2>Keyboard shortcuts</h2>
      <dl className="keys">{keysList.map(([k, v]) => <Fragment key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></Fragment>)}</dl>
    </section>
  );
}
