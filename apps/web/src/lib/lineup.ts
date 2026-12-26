/** Your library as a festival line-up: who's playing, and how big their name goes on the poster. Pure. */

export interface Act<T> { name: string; songs: T[] }

const JOIN = /,\s+|\s+(?:&|x|×|feat\.?|ft\.?|with|vs\.?)\s+/gi;
const NOBODY = /^(unknown( artist)?|various artists?)?$/i;

/** Everyone in the library, most songs first. Guests go under the main artist, when that artist is here too. */
export function lineup<T extends { artist: string }>(songs: T[]): Act<T>[] {
  const credits = new Map<string, string>(); // lower case → as written
  for (const s of songs) {
    const name = s.artist.trim();
    if (!NOBODY.test(name) && !credits.has(name.toLowerCase())) credits.set(name.toLowerCase(), name);
  }
  const main = (credit: string): string => {
    const cuts = [...credit.matchAll(JOIN)].map((m) => credit.slice(0, m.index).trim().toLowerCase()).reverse();
    const known = cuts.find((c) => credits.has(c)); // the longest start of this credit that's an act by itself
    return known ? main(credits.get(known)!) : credits.get(credit.toLowerCase())!;
  };
  const acts = new Map<string, Act<T>>();
  for (const s of songs) {
    if (NOBODY.test(s.artist.trim())) continue;
    const name = main(s.artist.trim());
    const act = acts.get(name) ?? { name, songs: [] };
    act.songs.push(s);
    acts.set(name, act);
  }
  return [...acts.values()].sort((a, b) => b.songs.length - a.songs.length || a.name.localeCompare(b.name));
}

/** Poster lines: one headliner, then more names to a line as the type gets smaller. */
export function rows<T>(acts: Act<T>[]): Act<T>[][] {
  const out: Act<T>[][] = [];
  let i = 0;
  while (i < acts.length) {
    const most = Math.min(out.length + 1, 7), room = 24 + out.length * 9;
    const row = [acts[i++]];
    let used = row[0].name.length;
    while (row.length < most && i < acts.length && used + acts[i].name.length + 3 <= room) {
      used += acts[i].name.length + 3;
      row.push(acts[i++]);
    }
    out.push(row);
  }
  return out;
}

/** Fewer songs than this is a couple of songs, not a show. */
export const SHOW_SONGS = 4;
/** The albums worth a show: long enough, the longest first. */
export function showAlbums<T extends { id: number; title: string }>(albums: readonly T[], songs: readonly { album_id: number }[]): { album: T; songs: number }[] {
  const n = new Map<number, number>(); for (const s of songs) n.set(s.album_id, (n.get(s.album_id) ?? 0) + 1);
  return albums.map((album) => ({ album, songs: n.get(album.id) ?? 0 })).filter((x) => x.songs >= SHOW_SONGS).sort((a, b) => b.songs - a.songs || a.album.title.localeCompare(b.album.title));
}
