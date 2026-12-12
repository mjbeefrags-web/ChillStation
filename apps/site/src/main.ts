import "./style.css";

const REPO = (import.meta.env.VITE_GITHUB_REPO as string | undefined) || "mjbeefrags-web/ChillStation";
const WEB_APP = (import.meta.env.VITE_WEB_APP_URL as string | undefined) ?? "";
const FEEDBACK = ((import.meta.env.VITE_FEEDBACK_API as string | undefined) ?? "").replace(/\/$/, "");
const GITHUB = `https://github.com/${REPO}`;
const asset = (name: string) => `${GITHUB}/releases/latest/download/${name}`;
const INSTALLER = asset("ChillStation-Setup.exe");
// Stable asset names, matched to electron-builder's artifactName config.
const DOWNLOADS: Record<string, string> = {
  win: INSTALLER,
  mac: asset("ChillStation.dmg"),
  linux: asset("ChillStation.AppImage"),
  deb: asset("ChillStation.deb"),
};

// When a ChillStation server serves this site, its web app is right here at /app/.
const servedByStation = location.pathname === "/" && !location.hostname.endsWith("github.io");
const webApp = WEB_APP || (servedByStation ? "/app/" : "");

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string) => [...document.querySelectorAll<T>(sel)];

// ------------------------------------------------------------------ links
$$<HTMLAnchorElement>("[data-github]").forEach((a) => { a.href = GITHUB; a.rel = "noopener"; });
$$<HTMLAnchorElement>("[data-releases]").forEach((a) => { a.href = `${GITHUB}/releases`; a.rel = "noopener"; });
$$<HTMLAnchorElement>("[data-download]").forEach((a) => { a.href = INSTALLER; });
$$<HTMLAnchorElement>("[data-dl]").forEach((a) => {
  const key = a.dataset.dl ?? "";
  if (DOWNLOADS[key]) a.href = DOWNLOADS[key];
});
$$<HTMLElement>("[data-repo]").forEach((el) => { el.textContent = REPO; });
if (webApp) $$<HTMLAnchorElement>("[data-webapp]").forEach((a) => { a.href = webApp; });

// Which desktop is this? Highlight the matching card and lead the hero with it.
const ua = navigator.userAgent;
const isPhone = /Phone|Mobile|Android|iPhone|iPad/i.test(ua);
const platform: "win" | "mac" | "linux" | null =
  isPhone ? null
    : /Windows/i.test(ua) ? "win"
    : /Mac/i.test(ua) ? "mac"
    : /Linux|X11/i.test(ua) ? "linux"
    : null;

if (platform) {
  const card = $<HTMLElement>(`.dlCard[data-platform="${platform}"]`);
  if (card) {
    card.classList.add("isRecommended");
    card.dataset.badge = "Your system";
    $<HTMLElement>("[data-dl-grid]")?.prepend(card);
  }
}

// Not on Windows? Lead the hero with the right installer (or the web app on a phone).
if (platform && platform !== "win") {
  const primary = $<HTMLAnchorElement>(".hero .btn.primary[data-download]");
  const label = platform === "mac" ? "Download for macOS" : "Download for Linux";
  if (primary) {
    primary.href = DOWNLOADS[platform];
    primary.lastChild && (primary.lastChild.textContent = ` ${label}`);
  }
} else if (!platform) {
  const primary = $<HTMLAnchorElement>(".hero .btn.primary[data-download]");
  const second = $<HTMLAnchorElement>(".hero [data-webapp]");
  if (primary && second) {
    primary.classList.replace("primary", "ghost");
    second.classList.replace("ghost", "primary");
    second.parentElement?.prepend(second);
  }
}

// ------------------------------------------------------------------ the room changes colour with the music
const MOODS: [string, string][] = [
  ["Late drive home", "#6d4bd8"],
  ["Sunday morning, windows open", "#d9894a"],
  ["Rain on the bus", "#3f7f9a"],
  ["Last song before sleep", "#4b3f72"],
  ["Kitchen dance break", "#d6577c"],
  ["Deep focus, headphones on", "#2f8f78"],
];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mood = $<HTMLElement>("[data-mood]");
let index = 0;
function setMood(i: number) {
  const [name, color] = MOODS[i % MOODS.length];
  document.body.style.setProperty("--tint", color);
  if (mood) {
    mood.classList.remove("in");
    void mood.offsetWidth;
    mood.textContent = name;
    mood.classList.add("in");
  }
}
setMood(0);
if (!reduced) setInterval(() => setMood(++index), 5200);

// ------------------------------------------------------------------ header shadow
const top = $<HTMLElement>(".top");
addEventListener("scroll", () => top?.classList.toggle("scrolled", scrollY > 12), { passive: true });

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
  $$<HTMLButtonElement>("[data-sort]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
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
