// The bridge the web app sees as window.chillNative. Small and explicit on purpose:
// the page gets these functions, not Node or Electron.
const { contextBridge, ipcRenderer } = require("electron");

const isMini = process.argv.includes("--chill-mini");
const on = (channel, cb) => {
  const listener = (_e, value) => cb(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld("chillNative", {
  platform: process.platform,
  version: (process.argv.find((a) => a.startsWith("--chill-version=")) || "=").split("=")[1],
  isMini,
  onCommand: (cb) => on("command", cb),
  onPlaybackState: (cb) => on("playback-state", cb),
  setPlayback: (state) => ipcRenderer.send("playback", state),
  setProgress: (value) => ipcRenderer.send("progress", value),
  notify: (title, body) => ipcRenderer.send("notify", { title, body }),
  openMiniPlayer: () => ipcRenderer.send("open-mini"),
  sendCommand: (cmd) => ipcRenderer.send("send-command", cmd),
  openPath: (p) => ipcRenderer.send("open-path", p),
  pickFolder: () => ipcRenderer.invoke("pick-folder"),
  getSettings: () => ipcRenderer.invoke("get-settings"),
  setSettings: (patch) => ipcRenderer.invoke("set-settings", patch),
  exportPlaylist: (name, files) => ipcRenderer.invoke("export-playlist", { name, files }),
  checkForUpdates: () => ipcRenderer.invoke("check-updates"),
  onUpdate: (cb) => on("update", cb),
  installUpdate: () => ipcRenderer.invoke("install-update"),
});
