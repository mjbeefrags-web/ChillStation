/** Which stage a song is played on, and what the sign over it says. Pure, no three.js. */
export type SetId = "ribcage" | "summit";
export type SetChoice = "auto" | SetId;
export const SET_NAMES: Record<SetId, string> = { ribcage: "The Ribcage", summit: "The Summit" };

/** The album's name without what is in brackets or after a dash: "Astroworld (8D)" is still Astroworld. */
const plain = (album: string | null | undefined): string => (album ?? "").replace(/[([{].*$/, "").replace(/\s+[-–—]\s.*$/, "").trim().toLowerCase();

/** Albums with a stage of their own. */
const OWN: Record<string, SetId> = { astroworld: "summit" };

export const setFor = (album: string | null | undefined, choice: SetChoice): SetId => (choice === "auto" ? OWN[plain(album)] ?? "ribcage" : choice);

const FITS = 16;
/** Big letters: the album, in as many whole words as fit. */
export function signFor(album: string | null | undefined): string {
  let out = "";
  for (const w of plain(album).toUpperCase().split(/\s+/).filter(Boolean)) { if (!out) out = w.slice(0, FITS); else if (out.length + 1 + w.length <= FITS) out += ` ${w}`; else break; }
  return out || "FESTI";
}
