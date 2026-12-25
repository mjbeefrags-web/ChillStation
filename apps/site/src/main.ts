import "./style.css";
import { stationUrl } from "./station";

const REPO = (import.meta.env.VITE_GITHUB_REPO as string | undefined) || "mjbeefrags-web/ChillStation";
/** Optional: a public station this copy of the site belongs to. */
const WEB_APP = (import.meta.env.VITE_WEB_APP_URL as string | undefined) || null;
const FEEDBACK = ((import.meta.env.VITE_FEEDBACK_API as string | undefined) ?? "").replace(/\/$/, "");
const GITHUB = `https://github.com/${REPO}`;
const asset = (name: string) => `${GITHUB}/releases/latest/download/${name}`;
/** Stable names: they match artifactName in apps/desktop/package.json and the Android job in release.yml. */
const DOWNLOADS = {
  win: { name: "Windows", href: asset("Festi-Setup.exe") },
  android: { name: "Android", href: asset("Festi.apk") },
  mac: { name: "macOS", href: asset("Festi.dmg") },
  linux: { name: "Linux", href: asset("Festi.AppImage") },
};
type Platform = keyof typeof DOWNLOADS;

// When a Festi station serves this site, its web app is right here at /app/.
const servedByStation = location.pathname === "/" && !location.hostname.endsWith("github.io");

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string) => [...document.querySelectorAll<T>(sel)];

// ------------------------------------------------------------------ links
const link = (sel: string, href: string) => $$<HTMLAnchorElement>(sel).forEach((a) => { a.href = href; a.rel = "noopener"; });
link("[data-github]", GITHUB);
link("[data-releases]", `${GITHUB}/releases`);
link("[data-remote]", `${GITHUB}/blob/HEAD/REMOTE-ACCESS.md`);
$$<HTMLAnchorElement>("[data-dl]").forEach((a) => { a.href = DOWNLOADS[a.dataset.dl as Platform].href; });
$$<HTMLElement>("[data-repo]").forEach((el) => { el.textContent = REPO; });

// Lead with the device they're holding.
const ua = navigator.userAgent;
const iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const mine: Platform | null = iphone ? null : /Android/.test(ua) ? "android" : /Windows/.test(ua) ? "win" : /Mac/.test(ua) ? "mac" : /Linux|X11/.test(ua) ? "linux" : null;
const ownBand = $<HTMLAnchorElement>(iphone ? '.band[href="#iphone"]' : `.band[data-dl="${mine}"]`);
if (ownBand) {
  ownBand.classList.add("isMine");
  $("[data-bands]")?.prepend(ownBand.parentElement!);
}
const get = $<HTMLAnchorElement>("[data-main-download]");
if (get && mine) {
  get.href = DOWNLOADS[mine].href;
  get.textContent = `Get Festi for ${DOWNLOADS[mine].name}`;
} else if (get && iphone) {
  get.href = "#iphone";
  get.textContent = "Put it on your iPhone";
}

// ------------------------------------------------------------------ open your station
const STATION = "festi.station";
const stationForm = $<HTMLFormElement>("#station-form")!;
const address = $<HTMLInputElement>("#station-address")!;
const stationNote = $<HTMLElement>("#station-note")!;
const known = servedByStation ? `${location.origin}/app/` : localStorage.getItem(STATION) ?? WEB_APP;
if (known) {
  address.value = known.replace(/^http:\/\//, "").replace(/\/app\/$/, "");
  const open = $<HTMLAnchorElement>('.top a[href="#station"]');
  if (open) { open.href = known; open.classList.add("isKnown"); }
}
stationForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const url = stationUrl(address.value);
  address.setAttribute("aria-invalid", String(!url));
  if (!url) {
    stationNote.textContent = "That doesn't look like an address. It's a number like 192.168.1.20, or a name like music.example.com.";
    address.focus();
    return;
  }
  localStorage.setItem(STATION, new URL("/app/", url).href); // a pairing link works once, so remember the station instead
  stationNote.textContent = "Opening your station. If nothing loads, check that Festi is running and that this device is on the same Wi-Fi.";
  location.assign(url);
});

// ------------------------------------------------------------------ walk in
const hero = $<HTMLElement>(".hero")!;
const walkIn = $<HTMLButtonElement>("[data-walk-in]")!;
const walkNote = $<HTMLElement>("[data-walk-note]")!;
const canRun = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
if (!canRun) {
  walkIn.hidden = true;
  walkNote.textContent = "The festival needs WebGL, which this browser has switched off.";
}
walkIn.addEventListener("click", async () => {
  walkIn.disabled = true;
  walkIn.textContent = "Opening the gates…";
  try {
    const { enter } = await import("./room"); // three.js only loads for people who ask for it
    await enter(hero, () => { walkIn.focus(); });
  } catch (err) {
    console.error(err);
    walkNote.textContent = "The festival couldn't start on this device. The pictures below show what it looks like.";
  }
  walkIn.disabled = false;
  walkIn.textContent = "Walk in";
});

// ------------------------------------------------------------------ header shadow
const topBar = $<HTMLElement>(".top");
addEventListener("scroll", () => topBar?.classList.toggle("scrolled", scrollY > 12), { passive: true });

// ------------------------------------------------------------------ suggest a feature
interface Idea { id: number; title: string; body: string; kind: string; status: string; votes: number; voted: boolean }

const list = $<HTMLOListElement>("#idea-list")!;
const form = $<HTMLFormElement>("#idea-form")!;
const note = $<HTMLParagraphElement>("#idea-note")!;
let sort: "top" | "new" = "top";

function voter(): string {
  let id = localStorage.getItem("chill.voter");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("chill.voter", id); }
  return id;
}

function issueUrl(kind: string, title: string, body: string) {
  const label = kind === "bug" ? "bug" : "idea";
  return `${GITHUB}/issues/new?labels=${label}&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${FEEDBACK}/api/v1/suggestions${path}`, {
    ...init, credentials: "omit", headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof data?.detail === "string" ? data.detail : `The idea board answered ${res.status}.`);
  return data as T;
}

const STATUS: Record<string, string> = { open: "Open", planned: "Planned", shipped: "Shipped" };
const KIND: Record<string, string> = { feature: "Feature", improvement: "Improvement", bug: "Bug" };

function render(ideas: Idea[]) {
  list.replaceChildren();
  if (!ideas.length) {
    const li = document.createElement("li");
    li.className = "placeholder";
    li.textContent = "No ideas yet. Be the first.";
    list.append(li);
    return;
  }
  for (const idea of ideas) {
    const li = document.createElement("li");
    li.className = "idea";
    const vote = document.createElement("button");
    vote.type = "button";
    vote.className = "vote";
    vote.setAttribute("aria-pressed", String(idea.voted));
    vote.disabled = idea.voted;
    vote.setAttribute("aria-label", `${idea.voted ? "You voted for" : "Vote for"} ${idea.title}. ${idea.votes} votes`);
    vote.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg><span></span>`;
    vote.querySelector("span")!.textContent = String(idea.votes);
    vote.addEventListener("click", async () => {
      vote.disabled = true;
      vote.setAttribute("aria-pressed", "true");
      vote.querySelector("span")!.textContent = String(idea.votes + 1);
      try { await api(`/${idea.id}/vote`, { method: "POST", body: JSON.stringify({ voter: voter() }) }); }
      catch (e) { note.textContent = (e as Error).message; }
    });
    const text = document.createElement("div");
    const h = document.createElement("h4");
    h.textContent = idea.title;
    text.append(h);
    if (idea.body) {
      const p = document.createElement("p");
      p.textContent = idea.body;
      text.append(p);
    }
    const meta = document.createElement("span");
    meta.className = `status s-${idea.status}`;
    meta.textContent = `${STATUS[idea.status] ?? idea.status}, ${KIND[idea.kind] ?? idea.kind}`;
    text.append(meta);
    li.append(vote, text);
    list.append(li);
  }
}

async function load() {
  if (!FEEDBACK && !servedByStation) {
    list.innerHTML = "";
    const li = document.createElement("li");
    li.className = "placeholder";
    li.innerHTML = `Ideas are collected on GitHub for now. <a href="${GITHUB}/issues?q=is%3Aissue+label%3Aidea+sort%3Areactions-%2B1-desc" rel="noopener">See what people asked for</a>, and give the ones you want a thumbs-up.`;
    list.append(li);
    return;
  }
  try {
    render(await api<Idea[]>(`?sort=${sort}&voter=${voter()}`));
  } catch {
    list.innerHTML = `<li class="placeholder">The idea board isn't reachable right now. You can still send your idea: it opens as a GitHub issue.</li>`;
  }
}

$$<HTMLButtonElement>("[data-sort]").forEach((b) => b.addEventListener("click", () => {
  sort = b.dataset.sort as "top" | "new";
  $$<HTMLButtonElement>("[data-sort]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  const head = $<HTMLHeadingElement>(".boardHead h3");
  if (head) head.textContent = sort === "top" ? "Most wanted" : "Newest";
  void load();
}));

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = new FormData(form);
  const title = String(data.get("title") ?? "").trim();
  const body = String(data.get("body") ?? "").trim();
  const kind = String(data.get("kind") ?? "feature");
  if (title.length < 4) {
    note.textContent = "Give your idea a short title, at least 4 characters.";
    form.querySelector<HTMLInputElement>("[name=title]")?.focus();
    return;
  }
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  if (!FEEDBACK && !servedByStation) {
    window.open(issueUrl(kind, title, body), "_blank", "noopener");
    note.textContent = "Opened GitHub with your idea filled in. Submit it there.";
    return;
  }
  button.disabled = true;
  button.textContent = "Sending…";
  try {
    await api("", { method: "POST", body: JSON.stringify({ title, body, kind, voter: voter(), website: String(data.get("website") ?? "") }) });
    form.reset();
    note.textContent = "Thanks! Your idea is on the board.";
    void load();
  } catch (err) {
    note.innerHTML = "";
    note.append(`${(err as Error).message} `);
    const a = document.createElement("a");
    a.href = issueUrl(kind, title, body);
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Send it as a GitHub issue instead.";
    note.append(a);
  } finally {
    button.disabled = false;
    button.textContent = "Send idea";
  }
});

void load();
