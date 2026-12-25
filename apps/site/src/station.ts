/** Turn whatever someone types for their station ("192.168.1.20", "music.example.com", a pasted link) into the address to open. */
export function stationUrl(typed: string): string | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1].toLowerCase();
  if (scheme ? scheme !== "http" && scheme !== "https" : /^[a-z]+:(?!\d)/i.test(text)) return null;
  let url: URL;
  try { url = new URL(scheme ? text : `http://${text}`); } catch { return null; }
  if (!url.hostname || url.username || url.password) return null;
  if (!scheme) {
    if (!atHome(url.hostname)) url.protocol = "https:";
    else if (!url.port) url.port = "8765";
  }
  if (url.pathname === "/pair" && url.searchParams.get("code")) return url.href;
  return `${url.origin}/app/`;
}

/** An IP address, a bare computer name, or a .local name: on the same network, so no certificate. */
function atHome(host: string): boolean {
  return /^[\d.]+$/.test(host) || host.startsWith("[") || !host.includes(".") || /\.(local|lan|home|internal)$/i.test(host);
}
