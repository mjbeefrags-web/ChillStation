/** The Android app's bridge (apps/android). Undefined everywhere else. */
import type { NativeCommand } from "./native";

interface FestiAndroid {
  nowPlaying(json: string): void;
  changeStation(): void;
}

declare global {
  interface Window {
    FestiAndroid?: FestiAndroid;
    /** The app calls this for the lock screen, the notification and headphone buttons. */
    festiCommand?: (command: string) => void;
  }
}

export const android: FestiAndroid | undefined = typeof window !== "undefined" ? window.FestiAndroid : undefined;

const COMMANDS = new Set(["play", "pause", "next", "prev"]);

export function hearAndroid(command: string, run: (c: NativeCommand) => void, seek: (seconds: number) => void): void {
  if (COMMANDS.has(command)) return run(command as NativeCommand);
  const at = /^seek:(\d+(?:\.\d+)?)$/.exec(command);
  if (at) seek(Number(at[1]));
}
