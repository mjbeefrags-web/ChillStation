/* ChillStation service worker.
 * - App shell: hashed assets cache-first, pages network-first with an offline fallback.
 * - Library data (GET /api/v1/...): network-first, falls back to the last copy.
 * - Songs saved for offline live in the "chill-offline" cache (the page adds them);
 *   we answer Range requests from that cache so seeking works without a network.
 */
const SHELL = "chill-shell-v2";
const DATA = "chill-data-v2";
const ART = "chill-art-v2";
const OFFLINE = "chill-offline";
const BASE = "/app/";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll([BASE, `${BASE}manifest.webmanifest`, `${BASE}icon.svg`])).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL, DATA, ART, OFFLINE]);
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  if (/^\/api\/v1\/tracks\/\d+\/stream$/.test(url.pathname)) return event.respondWith(stream(request));
  if (/^\/api\/v1\/albums\/\d+\/cover$/.test(url.pathname)) return event.respondWith(cacheFirst(request, ART));
  if (url.pathname.startsWith("/api/v1/events") || url.pathname.startsWith("/api/v1/downloads")) return;
  if (url.pathname.startsWith("/api/v1/")) return event.respondWith(networkFirst(request, DATA));
  if (url.pathname.startsWith(`${BASE}assets/`)) return event.respondWith(cacheFirst(request, SHELL));
  if (request.mode === "navigate" && url.pathname.startsWith(BASE)) return event.respondWith(page(request));
});

async function cacheFirst(request, name) {
  const cached = await caches.match(request, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(name)).put(request, response.clone());
  return response;
}

async function networkFirst(request, name) {
  try {
    const response = await fetch(request);
    if (response.ok) (await caches.open(name)).put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await caches.match(request, { ignoreVary: true });
    if (cached) return cached;
    throw error;
  }
}

async function page(request) {
  try {
    const response = await fetch(request);
    if (response.ok) (await caches.open(SHELL)).put(BASE, response.clone());
    return response;
  } catch {
    return (await caches.match(BASE)) || new Response("Offline", { status: 503 });
  }
}

async function stream(request) {
  const url = new URL(request.url);
  const cache = await caches.open(OFFLINE);
  const cached = await cache.match(url.pathname);
  if (!cached) return fetch(request);
  const range = request.headers.get("range");
  if (!range) return cached;
  const blob = await cached.blob();
  const match = /bytes=(\d*)-(\d*)/.exec(range);
  const size = blob.size;
  let start = match && match[1] ? Number(match[1]) : 0;
  let end = match && match[2] ? Number(match[2]) : size - 1;
  if (match && !match[1] && match[2]) { start = Math.max(0, size - Number(match[2])); end = size - 1; }
  end = Math.min(end, size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": cached.headers.get("Content-Type") || "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
    },
  });
}
