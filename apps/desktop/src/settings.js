// Desktop-only preferences, kept as a small JSON file next to Electron's own data.
const fs = require("node:fs");
const path = require("node:path");

const DEFAULTS = {
  startWithWindows: false,
  startMinimized: false,
  closeToTray: true,
  globalHotkeys: true,
  clipboardLinks: false,
  allowPhones: false,
  miniOnTop: true,
  notifications: true,
  port: 8765,
  bounds: null,
  miniBounds: null,
  trayHintShown: false,
};

class Settings {
  constructor(dir) {
    this.file = path.join(dir, "desktop-settings.json");
    try {
      this.values = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(this.file, "utf8")) };
    } catch {
      this.values = { ...DEFAULTS };
    }
  }

  get(key) {
    return this.values[key];
  }

  /** The switches the Settings page shows. */
  public() {
    const { startWithWindows, startMinimized, closeToTray, globalHotkeys, clipboardLinks, allowPhones, miniOnTop, notifications } = this.values;
    return { startWithWindows, startMinimized, closeToTray, globalHotkeys, clipboardLinks, allowPhones, miniOnTop, notifications };
  }

  set(patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (key in DEFAULTS && (DEFAULTS[key] === null || typeof value === typeof DEFAULTS[key])) this.values[key] = value;
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.values, null, 2));
    return this.public();
  }
}

module.exports = { Settings };
