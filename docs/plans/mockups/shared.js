/* Fake library data + generated cover art for the mockups (no real artwork). */
window.MOCK = {
  albums: [
    { t: "Neon Harbor", a: "Luma Vale", c: ["#7a4dff", "#ff4fa3"], bpm: 124, key: "8A" },
    { t: "Afterglow FM", a: "Kairo Wynn", c: ["#ff8a3d", "#ffd36b"], bpm: 98, key: "4B" },
    { t: "Static Bloom", a: "Orbit Club", c: ["#13c8b5", "#2a5bff"], bpm: 128, key: "11A" },
    { t: "Velvet Static", a: "Mira Sol", c: ["#ff3d6e", "#6b2bff"], bpm: 90, key: "2A" },
    { t: "Paper Moons", a: "The Quiet Hours", c: ["#e9e2c9", "#8aa1b8"], bpm: 76, key: "7B" },
    { t: "Heatwave Theory", a: "DVNA", c: ["#ff5b2e", "#ffb800"], bpm: 140, key: "9A" },
    { t: "Glass Coast", a: "Sable & June", c: ["#58d0ff", "#b1f0ff"], bpm: 112, key: "6B" },
    { t: "Low Orbit", a: "Hollow Saints", c: ["#1f1b3a", "#7a64d8"], bpm: 84, key: "1A" },
  ],
  tracks: [
    ["Midnight Signal", "Luma Vale", "3:41"], ["Drift Theory", "Orbit Club", "4:12"],
    ["Gold on the Water", "Kairo Wynn", "3:05"], ["Satellite Heart", "Mira Sol", "3:58"],
    ["Run the Lights", "DVNA", "2:54"], ["Slow Bloom", "The Quiet Hours", "5:20"],
    ["Coastline", "Sable & June", "3:33"], ["Hollow", "Hollow Saints", "4:01"],
  ],
};
/** A generated cover: gradient + a few shapes, seeded by index. */
window.cover = function (i, size = "100%") {
  const al = MOCK.albums[i % MOCK.albums.length];
  const shapes = [
    `radial-gradient(circle at 30% 35%, rgba(255,255,255,.55) 0 12%, transparent 13%)`,
    `repeating-linear-gradient(45deg, rgba(0,0,0,.18) 0 6px, transparent 6px 14px)`,
    `radial-gradient(circle at 70% 70%, rgba(0,0,0,.35) 0 30%, transparent 31%)`,
    `conic-gradient(from 90deg at 50% 50%, rgba(255,255,255,.25), transparent 30%)`,
  ][i % 4];
  return `<div class="cover" style="width:${size};aspect-ratio:1;background:${shapes},linear-gradient(135deg,${al.c[0]},${al.c[1]})"></div>`;
};
/** Small banner so you always know which option you're looking at. */
window.mockBanner = function (letter, name) {
  const opts = [["a", "A · Backstage Glass"], ["b", "B · Main Stage Poster"], ["c", "C · Night Drive Minimal"], ["d", "D · DJ Booth"], ["e", "E · Wristband Mobile"]];
  const files = { a: "a-backstage-glass.html", b: "b-main-stage-poster.html", c: "c-night-drive-minimal.html", d: "d-dj-booth.html", e: "e-wristband-mobile.html" };
  const bar = document.createElement("div");
  bar.className = "mockBanner";
  bar.innerHTML = `<a href="index.html">← All options</a><b>${letter} · ${name}</b><span>${opts.map(([k, l]) =>
    `<a href="${files[k]}" class="${k === letter.toLowerCase() ? "on" : ""}" title="${l}">${k.toUpperCase()}</a>`).join("")}</span>`;
  document.body.appendChild(bar);
};
