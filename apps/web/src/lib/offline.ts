/* Save songs on this device so they play without a connection (phone on the bus, laptop on a plane). */
import { useEffect, useState } from "react";
import { create } from "zustand";
import type { Track } from "../api/client";

const CACHE = "chill-offline";
export const offlineSupported = typeof window !== "undefined" && window.isSecureContext && "caches" in window && "serviceWorker" in navigator;

const streamPath = (id: number) => `/api/v1/tracks/${id}/stream`;

export const useOffline = create<{ saved: Set<number>; saving: Set<number> }>(() => ({ saved: new Set(), saving: new Set() }));

async function refresh() {
  if (!offlineSupported) return;
  const cache = await caches.open(CACHE);
  const keys = await cache.keys();
  const saved = new Set<number>();
  for (const req of keys) {
    const m = /\/tracks\/(\d+)\/stream$/.exec(new URL(req.url).pathname);
    if (m) saved.add(Number(m[1]));
  }
  useOffline.setState({ saved });
}

export function registerServiceWorker(): void {
  if (!offlineSupported || import.meta.env.DEV) return;
  if (window.chillNative) {
    // The Windows app's server is on the same PC: nothing to gain offline, and a cache could serve stale files
    // after an update. Remove a worker a browser visit may have left behind.
    void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
    return;
  }
  addEventListener("load", () => {
    void navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" }).catch(() => undefined);
    void navigator.storage?.persist?.();
    void refresh();
  });
}

/** Download songs into the offline cache. Returns how many were saved. */
export async function saveOffline(tracks: Track[], onProgress?: (done: number, total: number) => void): Promise<number> {
  if (!offlineSupported) throw new Error("Saving for offline needs HTTPS or the app on this computer.");
  const cache = await caches.open(CACHE);
  const todo = tracks.filter((t) => !useOffline.getState().saved.has(t.id));
  useOffline.setState((s) => ({ saving: new Set([...s.saving, ...todo.map((t) => t.id)]) }));
  let done = 0;
  for (const t of todo) {
    try {
      const response = await fetch(streamPath(t.id), { credentials: "same-origin" });
      if (response.ok && response.status === 200) {
        await cache.put(streamPath(t.id), response);
        if (t.art) await caches.open("chill-art-v2").then((c) => c.add(t.art)).catch(() => undefined);
        useOffline.setState((s) => ({ saved: new Set([...s.saved, t.id]) }));
      }
    } catch {
      /* skip this one */
    }
    done++;
    useOffline.setState((s) => {
      const saving = new Set(s.saving);
      saving.delete(t.id);
      return { saving };
    });
    onProgress?.(done, todo.length);
  }
  return useOffline.getState().saved.size;
}

export async function removeOffline(tracks: Track[]): Promise<void> {
  if (!offlineSupported) return;
  const cache = await caches.open(CACHE);
  await Promise.all(tracks.map((t) => cache.delete(streamPath(t.id))));
  await refresh();
}

export function useSavedState(tracks: Track[] | undefined): "none" | "some" | "all" | "saving" {
  const { saved, saving } = useOffline();
  if (!tracks?.length) return "none";
  if (tracks.some((t) => saving.has(t.id))) return "saving";
  const n = tracks.filter((t) => saved.has(t.id)).length;
  return n === 0 ? "none" : n === tracks.length ? "all" : "some";
}

export function useNetwork(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    addEventListener("online", on);
    addEventListener("offline", off);
    return () => { removeEventListener("online", on); removeEventListener("offline", off); };
  }, []);
  return online;
}
