// The start screen must not be reachable with Back once the app has loaded: nothing leads forward from it.
// Runs the real shell, hidden, on an empty throwaway library:  npm test -w apps/desktop  (build apps/web first)
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { app, BrowserWindow } = require("electron");

const data = fs.mkdtempSync(path.join(os.tmpdir(), "festi-test-"));
process.argv.push("--hidden", `--data-dir=${data}`);
app.setJumpList = () => "ok"; // leave the installed app's taskbar menu alone
app.setAppUserModelId = () => {};
require("../src/main.js");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, test) {
  for (let i = 0; i < 240; i++) { if (await test()) return; await wait(250); }
  throw new Error(`Timed out waiting for ${what}`);
}

app.whenReady().then(async () => {
  let failed = null;
  try {
    await until("a window", () => BrowserWindow.getAllWindows().length);
    const page = BrowserWindow.getAllWindows()[0].webContents;
    const js = (code) => page.executeJavaScript(code);
    const inApp = () => page.getURL().startsWith("http://127.0.0.1:");
    const ready = async () => inApp() && !page.isLoading() && await js("!!document.querySelector('[aria-label=\"Go back\"]')").catch(() => false);
    await until("the app", ready);

    await js("document.querySelector('[aria-label=\"Go back\"]').click()");
    await wait(1500);
    if (!inApp()) throw new Error("The Go back button left the app for the start screen");

    page.navigationHistory.goBack(); // a mouse's back button, Alt+Left
    await wait(1500);
    if (!inApp()) throw new Error("Back left the app for the start screen");

    // Back still has to work between pages, also after a reload.
    await js("[...document.querySelectorAll('a')].find((a) => a.getAttribute('href') === '/app/settings').click()");
    await until("Settings", () => page.getURL().endsWith("/app/settings"));
    page.reload();
    await wait(1500);
    await until("the app after a reload", ready);
    await js("document.querySelector('[aria-label=\"Go back\"]').click()");
    await wait(1500);
    if (!inApp() || page.getURL().endsWith("/settings")) throw new Error(`Back from Settings ended on ${page.getURL().slice(0, 60)}`);
  } catch (err) { failed = err; }
  console.log(failed ? `FAIL ${failed.message}` : "PASS the start screen can't be reached with Back");
  process.exitCode = failed ? 1 : 0;
  app.once("quit", () => { try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* still in use */ } });
  app.quit();
});
