// Starts and stops the ChillStation server (FastAPI) that the window talks to.
// Packaged: the PyInstaller build in resources/server. Development: `python -m chillstation`.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { app } = require("electron");

const REPO = path.resolve(__dirname, "..", "..", "..");

function serverCommand() {
  if (app.isPackaged) {
    const name = process.platform === "win32" ? "chillstation-server.exe" : "chillstation-server";
    const exe = path.join(process.resourcesPath, "server", "chillstation-server", name);
    return { file: exe, args: [], cwd: path.dirname(exe) };
  }
  return {
    file: process.env.CHILL_PYTHON || "python",
    args: ["-m", "chillstation"],
    cwd: path.join(REPO, "backend"),
  };
}

function portFree(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const probe = net.createServer().once("error", () => resolve(false)).once("listening", () => probe.close(() => resolve(true)));
    probe.listen(port, host);
  });
}

async function pickPort(preferred) {
  for (let p = preferred; p < preferred + 20; p++) if (await portFree(p)) return p;
  throw new Error("No free port for the ChillStation server.");
}

class Server {
  constructor({ dataDir, logFile }) {
    this.dataDir = dataDir;
    this.logFile = logFile;
    this.child = null;
    this.port = 0;
    this.lan = false;
    this.stopping = false;
    this.onExit = null;
  }

  get origin() {
    return `http://127.0.0.1:${this.port}`;
  }

  async start({ port = 8765, lan = false } = {}) {
    this.port = this.port || (await pickPort(port));
    this.lan = lan;
    this.stopping = false;
    const { file, args, cwd } = serverCommand();
    const env = {
      ...process.env,
      CHILL_MODE: "desktop",
      CHILL_DATA_DIR: this.dataDir,
      // yt-dlp needs a JavaScript runtime for YouTube; Electron is one when asked to behave like Node.
      CHILL_JS_RUNTIME: `node:${process.execPath}`,
      ELECTRON_RUN_AS_NODE: "1",
      PYTHONUNBUFFERED: "1",
      CHILL_PARENT_PID: String(process.pid), // the server exits if this app dies without stopping it
      PYTHONIOENCODING: "utf-8",
    };
    if (!app.isPackaged) env.CHILL_WEB_DIST = path.join(REPO, "apps", "web", "dist");
    const cli = [...args, "serve", "--port", String(this.port), "--data-dir", this.dataDir];
    if (lan) cli.push("--lan");

    fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
    const log = fs.createWriteStream(this.logFile, { flags: "a" });
    log.write(`\n--- ${new Date().toISOString()} starting ${file} ${cli.join(" ")}\n`);
    this.child = spawn(file, cli, { cwd, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    this.child.stdout.pipe(log);
    this.child.stderr.pipe(log);
    const child = this.child;
    child.once("exit", (code) => {
      log.write(`--- server exited with ${code}\n`);
      if (this.child === child) this.child = null;
      if (!this.stopping && this.onExit) this.onExit(code);
    });
    await this.waitUntilReady(child);
  }

  async waitUntilReady(child, timeoutMs = 60_000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (child.exitCode !== null) throw new Error(`The server stopped while starting. See ${this.logFile}`);
      try {
        const res = await fetch(`${this.origin}/api/v1/health`);
        if (res.ok) return;
      } catch {
        /* not up yet */
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`The server didn't start within a minute. See ${this.logFile}`);
  }

  stop() {
    this.stopping = true;
    const child = this.child;
    this.child = null;
    if (!child || child.exitCode !== null) return Promise.resolve();
    return new Promise((resolve) => {
      child.once("exit", resolve);
      // Windows has no SIGTERM: taskkill /T also stops yt-dlp helpers the server started.
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
      else child.kill("SIGTERM");
      setTimeout(resolve, 5000);
    });
  }

  async restart(options) {
    await this.stop();
    await this.start({ port: this.port, ...options });
  }
}

module.exports = { Server };
