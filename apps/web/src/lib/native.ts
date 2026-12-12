/** The Windows app's bridge (apps/desktop/src/preload.js). Undefined in a browser. */

export type NativeCommand =
  | "toggle" | "play" | "pause" | "next" | "prev" | "like" | "shuffle" | "repeat"
  | "volume-up" | "volume-down" | "search" | "navigate:downloads" | "navigate:settings"
  | `download-link:${string}` | `play-track:${string}` | `navigate:${string}` | "mini";

export interface UpdateEvent {
  status: "available" | "downloading" | "ready";
  version?: string;
  percent?: number;
}

export interface PlaybackState {
  title: string;
  artist: string;
  art: string;
  playing: boolean;
  liked: boolean;
  position: number;
  duration: number;
  hasTrack: boolean;
}

export interface DesktopSettings {
  startWithWindows: boolean;
  startMinimized: boolean;
  closeToTray: boolean;
  globalHotkeys: boolean;
  clipboardLinks: boolean;
  allowPhones: boolean;
  miniOnTop: boolean;
  notifications: boolean;
}

export interface ChillNative {
  platform: string;
  version: string;
  isMini: boolean;
  onCommand(cb: (cmd: NativeCommand) => void): () => void;
  setPlayback(state: PlaybackState): void;
  setProgress(value: number | null): void;
  notify(title: string, body: string): void;
  pickFolder(): Promise<string | null>;
  getSettings(): Promise<DesktopSettings>;
  setSettings(patch: Partial<DesktopSettings>): Promise<DesktopSettings>;
  openMiniPlayer(): void;
  exportPlaylist(name: string, files: { path: string; title: string; artist: string; duration: number | null }[]):
    Promise<{ copied: number; folder: string } | null>;
  openPath(path: string): void;
  checkForUpdates(): Promise<string>;
  onUpdate(cb: (event: UpdateEvent) => void): () => void;
  installUpdate(): Promise<boolean>;
  onPlaybackState(cb: (state: PlaybackState) => void): () => void;
  sendCommand(cmd: NativeCommand): void;
}

declare global {
  interface Window {
    chillNative?: ChillNative;
  }
}

export const native: ChillNative | undefined = typeof window !== "undefined" ? window.chillNative : undefined;
export const isDesktop = Boolean(native);
export const isStandalone =
  typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches;
