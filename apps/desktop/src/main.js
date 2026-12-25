// Festi for Windows: the app shell around the station.
// It runs the server, shows the web app in a window, and adds what a browser can't:
// tray, taskbar buttons and progress, global shortcuts, a mini player, start with Windows,
// chillstation:// links, opening audio files, folder pickers, exporting to USB, updates.
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const {
  app, BrowserWindow, Menu, Notification, Tray, clipboard, dialog, globalShortcut, ipcMain, nativeImage, screen, shell,
} = require("electron");
const { Server } = require("./server");
const { Settings } = require("./settings");

const PRODUCT = "Festi";
// The folder keeps its first name, so everyone who updates still has their library.
const DATA_FOLDER = "ChillStation";
const ASSETS = path.join(__dirname, "..", "assets");
const AUDIO = /\.(mp3|m4a|aac|flac|ogg|opus|wav|webm)$/i;
const LINK = /^https?:\/\/(open\.spotify\.com|music\.apple\.com|(www\.|music\.|m\.)?youtube\.com|youtu\.be|(www\.)?deezer\.com)\/\S+$/i;

// One data folder for everything: %APPDATA%\ChillStation (the server's library) + \desktop (this shell).
// A shortcut can pick another library with --data-dir="D:\Music\ChillStation".
const dataDirArg = process.argv.find((a) => a.startsWith("--data-dir="));
const DATA_DIR = path.resolve(
  dataDirArg?.slice("--data-dir=".length).replace(/^"|"$/g, "") || process.env.CHILL_DATA_DIR || path.join(app.getPath("appData"), DATA_FOLDER),
);
/** Passed on to every way this app relaunches itself (login item, jump list), so they open the same library. */
const DATA_ARGS = dataDirArg ? [`--data-dir=${DATA_DIR}`] : [];
app.setPath("userData", path.join(DATA_DIR, "desktop"));
app.setAppUserModelId("com.chillstation.desktop");

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const settings = new Settings(app.getPath("userData"));
const server = new Server({ dataDir: DATA_DIR, logFile: path.join(app.getPath("userData"), "logs", "server.log") });

let win = null;
let mini = null;
let tray = null;
let quitting = false;
let playback = { title: "", artist: "", art: "", playing: false, liked: false, position: 0, duration: 0, hasTrack: false };
let lastNotified = "";
let pending = []; // commands that arrive before the web app has loaded
let appLoaded = false;
let clipboardTimer = null;
let lastClipboard = "";

const icon = (name) => nativeImage.createFromPath(path.join(ASSETS, name));

// ------------------------------------------------------------------ commands to the web app

function send(cmd) {
  if (win && appLoaded) win.webContents.send("command", cmd);
  else pending.push(cmd);
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** chillstation://search?q=..., chillstation://download?url=..., --chill-command=..., or an audio file path. */
function handleArgs(argv) {
  // Chromium may reorder switches ahead of the app path, so check every argument after the exe.
  for (const arg of argv.slice(1)) {
    if (arg.startsWith("chillstation://")) {
      const url = new URL(arg);
      const action = url.hostname || url.pathname.replace(/^\/+/, "");
      if (action === "download" && url.searchParams.get("url")) send(`download-link:${url.searchParams.get("url")}`);
      else if (action === "search") send(url.searchParams.get("q") ? `download-link:${url.searchParams.get("q")}` : "search");
      else if (["downloads", "settings", "liked", "library"].includes(action)) send(`navigate:${action}`);
      showWindow();
    } else if (arg.startsWith("--chill-command=")) {
      const cmd = arg.slice("--chill-command=".length);
      if (cmd === "mini") openMini();
      else { send(cmd); showWindow(); }
    } else if (AUDIO.test(arg) && fs.existsSync(arg)) {
      void openAudioFile(arg);
    }
  }
}

/** Double-clicked an .mp3 (file association): add it to the library and play it. */
async function openAudioFile(file) {
  try {
    const form = new FormData();
    form.append("files", new Blob([await fsp.readFile(file)]), path.basename(file));
    const res = await fetch(`${server.origin}/api/v1/library/upload`, { method: "POST", body: form });
    if (!res.ok) throw new Error(`The server answered ${res.status}`);
    const [track] = await res.json();
    if (track) send(`play-track:${track.id}`);
    showWindow();
  } catch (err) {
    dialog.showErrorBox(PRODUCT, `Couldn't open ${path.basename(file)}.\n\n${err.message}`);
  }
}

// ------------------------------------------------------------------ windows

function loadingPage(message) {
  const html = `<!doctype html><meta charset="utf-8"><title>${PRODUCT}</title>
  <body style="margin:0;height:100vh;display:grid;place-items:center;background:#171a36;color:#adaed6;font:600 15px system-ui,sans-serif">
  <div style="display:grid;justify-items:center;gap:18px">
  <svg width="72" height="72" viewBox="0 0 32 32"><g fill="none" stroke-linecap="round"><path d="M14.2 27.2V13.2C14.2 8 17 5.4 22.6 5.6" stroke="#f4f0ff" stroke-width="5.4"/><path d="M7.6 14.2C12 15.7 18 15.7 22.8 14.2" stroke="#171a36" stroke-width="8.6"/><path d="M7.6 12C12 13.5 18 13.5 22.8 12" stroke="#ffb52e" stroke-width="2"/><path d="M7.6 14.2C12 15.7 18 15.7 22.8 14.2" stroke="#ff5470" stroke-width="2"/><path d="M7.6 16.4C12 17.9 18 17.9 22.8 16.4" stroke="#4cc9f0" stroke-width="2"/></g></svg>
  <div>${message}</div></div></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function guard(contents) {
  // Stay on the station; everything else opens in the default browser.
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, url) => {
    if (!url.startsWith(server.origin) && !url.startsWith("data:")) {
      event.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });
}

function createWindow() {
  const saved = settings.get("bounds");
  const visible = saved && screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return saved.x < a.x + a.width && saved.x + saved.width > a.x && saved.y < a.y + a.height && saved.y + saved.height > a.y;
  });
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 560,
    ...(visible ? saved : {}),
    title: PRODUCT,
    icon: path.join(ASSETS, process.platform === "win32" ? "icon.ico" : "icon-512.png"),
    backgroundColor: "#171a36",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      additionalArguments: [`--chill-version=${app.getVersion()}`],
    },
  });
  Menu.setApplicationMenu(null);
  guard(win.webContents);
  win.loadURL(loadingPage("Starting your station…"));

  const hidden = process.argv.includes("--hidden") || settings.get("startMinimized");
  win.once("ready-to-show", () => { if (!hidden) win.show(); });

  // Only a real page load resets this. Route changes inside the app (pushState) also fire
  // did-start-loading but never did-finish-load, so that event can't be used here.
  win.webContents.on("did-start-navigation", (e, _url, isInPlace, isMainFrame) => {
    const sameDocument = e.isSameDocument ?? isInPlace;
    const mainFrame = e.isMainFrame ?? isMainFrame;
    if (mainFrame && !sameDocument) appLoaded = false;
  });
  win.webContents.on("did-finish-load", () => {
    appLoaded = win.webContents.getURL().startsWith(server.origin);
    if (appLoaded) {
      // Forget the start screen: Back would return to it, and nothing leads forward again.
      const history = win.webContents.navigationHistory;
      for (let i = history.length() - 1; i >= 0; i--) {
        if (history.getEntryAtIndex(i)?.url.startsWith("data:")) history.removeEntryAtIndex(i);
      }
      for (const cmd of pending.splice(0)) win.webContents.send("command", cmd);
    }
  });

  const remember = () => { if (!win.isMinimized() && !win.isMaximized()) settings.set({ bounds: win.getBounds() }); };
  win.on("resize", remember);
  win.on("move", remember);

  win.on("close", (event) => {
    if (quitting || !settings.get("closeToTray")) return;
    event.preventDefault();
    win.hide();
    if (!settings.get("trayHintShown")) {
      settings.set({ trayHintShown: true });
      notify("Still here", "Festi keeps playing in the tray. Right-click the tray icon to quit.");
    }
  });
  win.on("closed", () => { win = null; });
  win.on("show", updateThumbar);
}

function openMini() {
  if (mini) { mini.show(); mini.focus(); return; }
  const work = screen.getPrimaryDisplay().workArea;
  const saved = settings.get("miniBounds");
  mini = new BrowserWindow({
    width: 360, height: 128, x: saved?.x ?? work.x + work.width - 380, y: saved?.y ?? work.y + work.height - 148,
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false, frame: false,
    alwaysOnTop: settings.get("miniOnTop"), skipTaskbar: true, backgroundColor: "#171a36", title: `${PRODUCT} mini player`,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      additionalArguments: ["--chill-mini", `--chill-version=${app.getVersion()}`],
    },
  });
  guard(mini.webContents);
  mini.loadURL(`${server.origin}/app/mini`);
  mini.webContents.on("did-finish-load", () => mini?.webContents.send("playback-state", playback));
  mini.on("moved", () => mini && settings.set({ miniBounds: mini.getBounds() }));
  mini.on("closed", () => { mini = null; });
}

// ------------------------------------------------------------------ tray, taskbar, notifications

function notify(title, body) {
  if (!settings.get("notifications") || !Notification.isSupported()) return null;
  const n = new Notification({ title, body, icon: path.join(ASSETS, "icon.png"), silent: true });
  n.show();
  return n;
}

function trayMenu() {
  return Menu.buildFromTemplate([
    { label: playback.hasTrack ? `${playback.title}${playback.artist ? ` — ${playback.artist}` : ""}` : "Nothing playing", enabled: false },
    { type: "separator" },
    { label: playback.playing ? "Pause" : "Play", enabled: playback.hasTrack, click: () => send("toggle") },
    { label: "Next", enabled: playback.hasTrack, click: () => send("next") },
    { label: "Previous", enabled: playback.hasTrack, click: () => send("prev") },
    { label: playback.liked ? "Unlike" : "Like", enabled: playback.hasTrack, click: () => send("like") },
    { type: "separator" },
    { label: "Open Festi", click: showWindow },
    { label: "Mini player", click: openMini },
    { label: "Search…", click: () => { send("search"); showWindow(); } },
    { label: "Downloads", click: () => { send("navigate:downloads"); showWindow(); } },
    { type: "separator" },
    { label: updateReady ? `Restart to update to ${updateReady}` : "Check for updates…", click: () => {
      if (updateReady) installUpdate(); else void checkUpdatesFromTray();
    } },
    { label: `Version ${app.getVersion()}`, enabled: false },
    { label: "Quit Festi", click: () => { quitting = true; app.quit(); } },
  ]);
}

function createTray() {
  const image = icon("tray.png");
  image.addRepresentation({ scaleFactor: 2, buffer: fs.readFileSync(path.join(ASSETS, "tray@2x.png")) });
  tray = new Tray(image);
  tray.setToolTip(PRODUCT);
  tray.setContextMenu(trayMenu());
  tray.on("click", () => (win?.isVisible() && win.isFocused() ? win.hide() : showWindow()));
}

function updateThumbar() {
  if (!win || process.platform !== "win32") return;
  win.setThumbarButtons(playback.hasTrack ? [
    { tooltip: "Previous", icon: icon("prev.png"), click: () => send("prev") },
    { tooltip: playback.playing ? "Pause" : "Play", icon: icon(playback.playing ? "pause.png" : "play.png"), click: () => send("toggle") },
    { tooltip: "Next", icon: icon("next.png"), click: () => send("next") },
  ] : []);
}

function setPlayback(state) {
  const changedSong = state.hasTrack && `${state.title}|${state.artist}` !== `${playback.title}|${playback.artist}`;
  const changedButtons = state.playing !== playback.playing || state.hasTrack !== playback.hasTrack || state.liked !== playback.liked;
  playback = state;
  mini?.webContents.send("playback-state", state);
  if (changedSong || changedButtons) {
    tray?.setContextMenu(trayMenu());
    tray?.setToolTip(state.hasTrack ? `${state.title} — ${state.artist}`.slice(0, 120) : PRODUCT);
    updateThumbar();
    if (win) win.setTitle(state.hasTrack && state.playing ? `${state.title} · ${state.artist}` : PRODUCT);
  }
  const key = `${state.title}|${state.artist}`;
  if (changedSong && state.playing && key !== lastNotified && win && !win.isVisible()) {
    lastNotified = key;
    notify(state.title, state.artist);
  }
}

// ------------------------------------------------------------------ shortcuts, clipboard, start with Windows

function applyHotkeys() {
  globalShortcut.unregisterAll();
  if (!settings.get("globalHotkeys")) return;
  const keys = {
    "CommandOrControl+Alt+Space": () => send("toggle"),
    "CommandOrControl+Alt+Right": () => send("next"),
    "CommandOrControl+Alt+Left": () => send("prev"),
    "CommandOrControl+Alt+Up": () => send("volume-up"),
    "CommandOrControl+Alt+Down": () => send("volume-down"),
    "CommandOrControl+Alt+L": () => send("like"),
    "CommandOrControl+Alt+S": () => { send("search"); showWindow(); },
    "CommandOrControl+Alt+M": openMini,
  };
  for (const [accelerator, fn] of Object.entries(keys)) globalShortcut.register(accelerator, fn);
}

function applyClipboardWatch() {
  clearInterval(clipboardTimer);
  clipboardTimer = null;
  if (!settings.get("clipboardLinks")) return;
  lastClipboard = clipboard.readText().trim(); // ignore what was already there
  clipboardTimer = setInterval(() => {
    const text = clipboard.readText().trim();
    if (text === lastClipboard) return;
    lastClipboard = text;
    if (!LINK.test(text)) return;
    const n = notify("Download this?", `Click to find ${text.replace(/^https?:\/\//, "").slice(0, 60)} in Festi.`);
    n?.on("click", () => { send(`download-link:${text}`); showWindow(); });
  }, 1500);
}

function applyLoginItem() {
  if (!app.isPackaged) return; // a dev build would register electron.exe
  app.setLoginItemSettings({ openAtLogin: settings.get("startWithWindows"), args: ["--hidden", ...DATA_ARGS] });
}

function applyJumpList() {
  if (process.platform !== "win32") return;
  const extra = DATA_ARGS.map((a) => ` "${a}"`).join("");
  const task = (title, cmd, description) => ({
    program: process.execPath,
    arguments: `${app.isPackaged ? "" : `"${app.getAppPath()}" `}--chill-command=${cmd}${extra}`,
    iconPath: process.execPath, iconIndex: 0, title, description,
  });
  app.setUserTasks([
    task("Search", "search", "Find a song to play or download"),
    task("Liked songs", "navigate:liked", "Open your Liked songs"),
    task("Downloads", "navigate:downloads", "See what's downloading"),
    task("Mini player", "mini", "Open the always-on-top mini player"),
  ]);
}

// ------------------------------------------------------------------ IPC from the web app

ipcMain.on("playback", (_e, state) => setPlayback(state));
ipcMain.on("progress", (_e, value) => win?.setProgressBar(typeof value === "number" ? value : -1));
ipcMain.on("notify", (_e, { title, body }) => notify(String(title), String(body)));
ipcMain.on("open-mini", openMini);
ipcMain.on("send-command", (_e, cmd) => send(String(cmd)));
ipcMain.on("open-path", (_e, p) => { if (typeof p === "string" && fs.existsSync(p)) void shell.openPath(p); });
ipcMain.handle("get-settings", () => settings.public());
ipcMain.handle("set-settings", async (_e, patch) => {
  const before = settings.public();
  const after = settings.set(patch ?? {});
  if (before.globalHotkeys !== after.globalHotkeys) applyHotkeys();
  if (before.clipboardLinks !== after.clipboardLinks) applyClipboardWatch();
  if (before.startWithWindows !== after.startWithWindows) applyLoginItem();
  if (before.miniOnTop !== after.miniOnTop) mini?.setAlwaysOnTop(after.miniOnTop);
  if (before.allowPhones !== after.allowPhones) await server.restart({ lan: after.allowPhones });
  return after;
});
ipcMain.handle("pick-folder", async () => {
  const result = await dialog.showOpenDialog(win, { title: "Add a music folder", properties: ["openDirectory"] });
  return result.canceled ? null : result.filePaths[0];
});
ipcMain.handle("check-updates", () => checkUpdatesNow());

/** A check the user asked for (Settings button or tray): returns a sentence to show. */
async function checkUpdatesNow() {
  if (!app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, "app-update.yml"))) {
    return "Updates are checked in the installed app, not in this build.";
  }
  try {
    if (updateReady) return `Version ${updateReady} is ready — restart to update.`;
    const { autoUpdater } = require("electron-updater");
    const result = await autoUpdater.checkForUpdates();
    const latest = result?.updateInfo?.version;
    return latest && latest !== app.getVersion()
      ? `Version ${latest} is downloading. You'll get a prompt to restart when it's ready.`
      : `You're on the latest version, ${app.getVersion()}.`;
  } catch (err) {
    return `Couldn't check for updates: ${err.message}`;
  }
}

async function checkUpdatesFromTray() {
  const message = await checkUpdatesNow();
  await dialog.showMessageBox(win && !win.isDestroyed() ? win : undefined, { type: "info", title: "Festi updates", message, buttons: ["OK"] });
}

/** Copy a playlist's songs to a folder (a USB stick, say) with an .m3u8 that plays them in order. */
ipcMain.handle("export-playlist", async (_e, { name, files }) => {
  const pick = await dialog.showOpenDialog(win, { title: `Copy “${name}” to…`, properties: ["openDirectory", "createDirectory"] });
  if (pick.canceled) return null;
  const safe = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 120) || "Untitled";
  const folder = path.join(pick.filePaths[0], safe(name));
  await fsp.mkdir(folder, { recursive: true });
  const lines = ["#EXTM3U", `#PLAYLIST:${name}`];
  let copied = 0;
  for (const [i, f] of files.entries()) {
    if (!f?.path || !fs.existsSync(f.path)) continue;
    const file = `${String(i + 1).padStart(2, "0")} - ${safe(`${f.artist ? `${f.artist} - ` : ""}${f.title}`)}${path.extname(f.path)}`;
    await fsp.copyFile(f.path, path.join(folder, file));
    lines.push(`#EXTINF:${Math.round(f.duration ?? -1)},${f.artist ? `${f.artist} - ` : ""}${f.title}`, file);
    copied++;
    win?.setProgressBar((i + 1) / files.length);
  }
  await fsp.writeFile(path.join(folder, `${safe(name)}.m3u8`), `${lines.join("\r\n")}\r\n`, "utf8");
  win?.setProgressBar(-1);
  return { copied, folder };
});

// ------------------------------------------------------------------ lifecycle

app.on("second-instance", (_e, argv) => { handleArgs(argv); if (!argv.some((a) => a.startsWith("--chill-command=mini"))) showWindow(); });
app.on("open-file", (event, file) => { event.preventDefault(); void openAudioFile(file); });
app.on("window-all-closed", () => { /* keep running in the tray */ });
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", async (event) => {
  globalShortcut.unregisterAll();
  if (server.child) {
    event.preventDefault();
    await server.stop();
    app.exit(0);
  }
});

app.whenReady().then(async () => {
  // The installer registers chillstation:// too; a dev build doesn't touch the registry.
  if (app.isPackaged) app.setAsDefaultProtocolClient("chillstation");
  createWindow();
  createTray();
  applyHotkeys();
  applyClipboardWatch();
  applyLoginItem();
  applyJumpList();

  server.onExit = async (code) => {
    if (quitting) return;
    const choice = await dialog.showMessageBox({
      type: "error", title: PRODUCT, buttons: ["Restart", "Quit"], defaultId: 0,
      message: "The Festi server stopped.", detail: `Exit code ${code}. The log is in ${server.logFile}.`,
    });
    if (choice.response === 0) {
      await server.start({ lan: settings.get("allowPhones") });
      win?.loadURL(`${server.origin}/app/`);
    } else { quitting = true; app.quit(); }
  };

  try {
    await server.start({ port: settings.get("port"), lan: settings.get("allowPhones") });
  } catch (err) {
    dialog.showErrorBox(PRODUCT, `Festi couldn't start.\n\n${err.message}`);
    quitting = true;
    app.quit();
    return;
  }
  await win.loadURL(`${server.origin}/app/`);
  handleArgs(process.argv);
  setupUpdates();
});

// ---------------------------------------------------------------- auto-update
// Background download, then a visible in-app prompt the user clicks to restart
// straight into the new version (VS Code style), instead of waiting for a quit.

let updateReady = null; // the version waiting to be installed, if any

function updatesAvailable() {
  return app.isPackaged && fs.existsSync(path.join(process.resourcesPath, "app-update.yml"));
}

function toRenderer(payload) {
  if (win && !win.isDestroyed()) win.webContents.send("update", payload);
}

function setupUpdates() {
  if (!updatesAvailable()) return;
  let autoUpdater;
  try {
    ({ autoUpdater } = require("electron-updater"));
  } catch {
    return; // updates are optional
  }
  autoUpdater.autoDownload = true;          // fetch it quietly as soon as we find one
  autoUpdater.autoInstallOnAppQuit = true;  // fallback if the user never clicks

  autoUpdater.on("update-available", (info) => toRenderer({ status: "available", version: info.version }));
  autoUpdater.on("download-progress", (p) => toRenderer({ status: "downloading", percent: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", (info) => {
    updateReady = info.version;
    toRenderer({ status: "ready", version: info.version });
    tray?.setContextMenu(trayMenu()); // the tray offers "Restart to update" now
    notify("Update ready", `Festi ${info.version} is ready — click Restart to update.`);
  });
  autoUpdater.on("error", () => { /* never interrupt playback over a failed check */ });

  // Check at launch, every 30 minutes, and when the window comes back into focus
  // (at most every 10 minutes), so a new release shows its button within the hour.
  let lastCheck = 0;
  const check = () => {
    if (updateReady) return;
    lastCheck = Date.now();
    autoUpdater.checkForUpdates().catch(() => undefined);
  };
  void check();
  setInterval(check, 30 * 60 * 1000);
  app.on("browser-window-focus", () => { if (Date.now() - lastCheck > 10 * 60 * 1000) check(); });
}

// The user clicked "Restart to update": install now and relaunch into the new version.
ipcMain.handle("install-update", () => installUpdate());

function installUpdate() {
  if (!updatesAvailable() || !updateReady) return false;
  try {
    const { autoUpdater } = require("electron-updater");
    quitting = true; // so close-to-tray doesn't swallow the quit
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return true;
  } catch {
    return false;
  }
}
