"""Song metadata from public catalogs.

Apple (iTunes Search API) and Deezer are queried without keys. Spotify links
are read from Spotify's public embed pages, so pasting a Spotify track, album
or playlist link works without an API key either.
"""
import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from functools import wraps
from urllib.parse import parse_qs, urlparse

import requests

TIMEOUT = 8
# Anything holding Deezer previews: their links stop working after 15 minutes.
PREVIEW_LIFE = 300
UA = {"User-Agent": "Mozilla/5.0 (ChillStation personal music player)", "Accept-Language": "en-US,en;q=0.9"}
# Words that mark a re-recording or edit rather than the original song
VARIANTS = ("remix", "acoustic", "instrumental", "karaoke", "cover", "live", "version", "sped up",
            "slowed", "8d", "tribute", "lullaby", "piano", "edit", "mix")


class CatalogError(Exception):
    pass


def ttl_cache(seconds, maxsize=256):
    """Remember results for a while: the same search from two tabs hits the catalogs once."""
    def decorate(fn):
        store, lock = {}, threading.Lock()

        @wraps(fn)
        def wrapper(*args):
            now = time.monotonic()
            with lock:
                hit = store.get(args)
                if hit and hit[0] > now:
                    return hit[1]
            value = fn(*args)
            with lock:
                if len(store) >= maxsize:
                    for key in sorted(store, key=lambda k: store[k][0])[: maxsize // 4]:
                        store.pop(key, None)
                store[args] = (now + seconds, value)
            return value

        wrapper.cache_clear = store.clear
        wrapper.seconds = seconds
        return wrapper
    return decorate


def _norm(text):
    text = (text or "").lower()
    text = re.sub(r"\(.*?\)|\[.*?\]", " ", text)
    text = re.sub(r"\b(feat|ft)\.?\b.*", " ", text)
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def _year(value):
    if not value:
        return None
    match = re.match(r"(\d{4})", str(value))
    return int(match.group(1)) if match else None


def _get_json(url, params=None):
    try:
        response = requests.get(url, params=params, headers=UA, timeout=TIMEOUT)
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as exc:
        raise CatalogError(str(exc)) from exc


# --------------------------------------------------------------------- Apple

def _apple_art(url, size=600):
    return re.sub(r"/\d+x\d+bb\.", f"/{size}x{size}bb.", url or "")


def _apple_track(item):
    return {
        "key": f"itunes:{item.get('trackId')}",
        "source": "apple",
        "title": item.get("trackName", ""),
        "artist": item.get("artistName", ""),
        "album": item.get("collectionName", ""),
        "album_artist": item.get("collectionArtistName") or item.get("artistName", ""),
        "album_id": f"itunes:{item.get('collectionId')}" if item.get("collectionId") else "",
        "artwork": _apple_art(item.get("artworkUrl100"), 600),
        "artwork_small": _apple_art(item.get("artworkUrl100"), 120),
        "duration": (item.get("trackTimeMillis") or 0) / 1000 or None,
        "track_number": item.get("trackNumber") or 0,
        "year": _year(item.get("releaseDate")),
        "preview": item.get("previewUrl", ""),
        "explicit": item.get("trackExplicitness") == "explicit",
    }


def _apple_album(item):
    return {
        "key": f"itunes:{item.get('collectionId')}",
        "source": "apple",
        "title": item.get("collectionName", ""),
        "artist": item.get("artistName", ""),
        "artwork": _apple_art(item.get("artworkUrl100"), 600),
        "artwork_small": _apple_art(item.get("artworkUrl100"), 300),
        "track_count": item.get("trackCount") or 0,
        "year": _year(item.get("releaseDate")),
    }


def apple_search(term, limit=20):
    data = _get_json("https://itunes.apple.com/search",
                     {"term": term, "entity": "song", "limit": limit, "media": "music"})
    return [_apple_track(i) for i in data.get("results", []) if i.get("kind") == "song"]


def apple_album_search(term, limit=10):
    data = _get_json("https://itunes.apple.com/search",
                     {"term": term, "entity": "album", "limit": limit, "media": "music"})
    return [_apple_album(i) for i in data.get("results", []) if i.get("collectionType") == "Album"]


def apple_album(collection_id):
    data = _get_json("https://itunes.apple.com/lookup", {"id": collection_id, "entity": "song"})
    results = data.get("results", [])
    if not results:
        raise CatalogError("Album not found on Apple Music.")
    album = _apple_album(results[0])
    album["tracks"] = [_apple_track(i) for i in results[1:] if i.get("wrapperType") == "track"]
    return album


def apple_track(track_id):
    data = _get_json("https://itunes.apple.com/lookup", {"id": track_id})
    results = [r for r in data.get("results", []) if r.get("wrapperType") == "track"]
    if not results:
        raise CatalogError("Song not found on Apple Music.")
    return _apple_track(results[0])


# -------------------------------------------------------------------- Deezer

def _deezer_track(item, album=None):
    album = album or item.get("album") or {}
    return {
        "key": f"deezer:{item.get('id')}",
        "source": "deezer",
        "title": item.get("title", ""),
        "artist": (item.get("artist") or {}).get("name", ""),
        "album": album.get("title", ""),
        "album_artist": ((album.get("artist") or {}).get("name")
                         or (item.get("artist") or {}).get("name", "")),
        "album_id": f"deezer:{album.get('id')}" if album.get("id") else "",
        "artwork": album.get("cover_xl") or album.get("cover_big") or "",
        "artwork_small": album.get("cover_medium") or album.get("cover") or "",
        "duration": item.get("duration") or None,
        "track_number": item.get("track_position") or 0,
        "year": _year(album.get("release_date")),
        "preview": item.get("preview", ""),
        "explicit": bool(item.get("explicit_lyrics")),
        "popularity": item.get("rank") or 0,
    }


def deezer_search(term, limit=20):
    data = _get_json("https://api.deezer.com/search", {"q": term, "limit": limit})
    return [_deezer_track(i) for i in data.get("data", [])]


def deezer_album(album_id):
    data = _get_json(f"https://api.deezer.com/album/{album_id}")
    if data.get("error"):
        raise CatalogError("Album not found on Deezer.")
    album = {
        "key": f"deezer:{data['id']}",
        "source": "deezer",
        "title": data.get("title", ""),
        "artist": (data.get("artist") or {}).get("name", ""),
        "artwork": data.get("cover_xl", ""),
        "artwork_small": data.get("cover_medium", ""),
        "track_count": data.get("nb_tracks") or 0,
        "year": _year(data.get("release_date")),
    }
    tracks = (data.get("tracks") or {}).get("data", [])
    album["tracks"] = []
    for position, item in enumerate(tracks, start=1):
        track = _deezer_track(item, album=data)
        track["track_number"] = track["track_number"] or position
        album["tracks"].append(track)
    return album


def deezer_track(track_id):
    data = _get_json(f"https://api.deezer.com/track/{track_id}")
    if data.get("error"):
        raise CatalogError("Song not found on Deezer.")
    return _deezer_track(data)


# ------------------------------------------------------------------- Spotify

def _spotify_entity(kind, spotify_id):
    url = f"https://open.spotify.com/embed/{kind}/{spotify_id}"
    try:
        html = requests.get(url, headers=UA, timeout=TIMEOUT).text
    except requests.RequestException as exc:
        raise CatalogError(str(exc)) from exc
    match = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not match:
        raise CatalogError("Spotify did not return details for that link.")
    try:
        return json.loads(match.group(1))["props"]["pageProps"]["state"]["data"]["entity"]
    except (KeyError, ValueError, TypeError) as exc:
        raise CatalogError("Spotify did not return details for that link.") from exc


def _spotify_art(entity):
    images = (entity.get("visualIdentity") or {}).get("image") or entity.get("coverArt", {}).get("sources") or []
    images = sorted(images, key=lambda i: i.get("maxWidth") or i.get("width") or 0, reverse=True)
    return images[0]["url"] if images else ""


def spotify_link(kind, spotify_id):
    entity = _spotify_entity(kind, spotify_id)
    art = _spotify_art(entity)
    if kind == "track":
        artists = ", ".join(a["name"] for a in entity.get("artists", []))
        return {"type": "track", "tracks": [{
            "key": f"spotify:{spotify_id}",
            "source": "spotify",
            "title": entity.get("name") or entity.get("title", ""),
            "artist": artists,
            "album": "",
            "album_artist": artists,
            "album_id": "",
            "artwork": art,
            "artwork_small": art,
            "duration": (entity.get("duration") or 0) / 1000 or None,
            "track_number": 0,
            "year": _year((entity.get("releaseDate") or {}).get("isoString")),
            "preview": (entity.get("audioPreview") or {}).get("url", ""),
            "explicit": bool(entity.get("isExplicit")),
        }]}

    name = entity.get("name") or entity.get("title", "")
    owner = entity.get("subtitle", "")
    tracks = []
    for position, item in enumerate(entity.get("trackList", []), start=1):
        tracks.append({
            "key": f"spotify:{item.get('uri', '').split(':')[-1]}",
            "source": "spotify",
            "title": item.get("title", ""),
            "artist": item.get("subtitle", "").replace(" ", " "),
            "album": name if kind == "album" else "",
            "album_artist": owner if kind == "album" else "",
            "album_id": f"spotify:{spotify_id}" if kind == "album" else "",
            "artwork": art if kind == "album" else "",
            "artwork_small": art if kind == "album" else "",
            "duration": (item.get("duration") or 0) / 1000 or None,
            "track_number": position if kind == "album" else 0,
            "year": _year((entity.get("releaseDate") or {}).get("isoString")),
            "preview": (item.get("audioPreview") or {}).get("url", ""),
            "explicit": bool(item.get("isExplicit")),
        })
    return {"type": kind, "name": name, "artist": owner, "artwork": art, "tracks": tracks}


# --------------------------------------------------------------- one artist

# In brackets these mean a different recording. Anything else in brackets (a guest, a remaster) is the same song.
_OTHER_TAKES = re.compile(r"\b(remix|live|acoustic|instrumental|karaoke|sped up|slowed|demo)\b")


def name_key(text):
    """Compare names in any alphabet."""
    return re.sub(r"[\W_]+", " ", (text or "").casefold()).strip()


def song_key(title):
    """One song under the slightly different titles three services give it."""
    text = (title or "").casefold()
    text = re.sub(r"[(\[].*?[)\]]", lambda m: m.group() if _OTHER_TAKES.search(m.group()) else " ", text)
    head, dash, tail = text.partition(" - ")
    if dash and not _OTHER_TAKES.search(tail):
        text = head
    text = re.sub(r"\s(feat|ft)\.?\s.*", " ", text)
    return name_key(text) or name_key(title)


def first_artist(name):
    return re.split(r"\s*(?:,|&|\bfeat\.?|\bft\.?|\bwith\b|\bx\b|;|/)\s*", name, maxsplit=1, flags=re.I)[0].strip()


def is_by(name, credit, title=""):
    """Whether somebody made a song or is a guest on it."""
    guests = re.search(r"\b(?:feat|ft|with)\b\.?(.*)", title or "", re.I)
    return any(f" {name_key(name)} " in f" {name_key(part)} " for part in (credit, guests.group(1) if guests else ""))


@ttl_cache(21600)
def deezer_artist(name):
    """The artist by exactly this name. A song by several people opens the first of them."""
    for attempt in dict.fromkeys([name, first_artist(name)]):
        if not attempt:
            continue
        found = _get_json("https://api.deezer.com/search/artist", {"q": attempt, "limit": 10}).get("data", [])
        same = [a for a in found if name_key(a.get("name")) == name_key(attempt)]
        if not same and not attempt.isascii():
            # The same person, spelled in another alphabet.
            same = [a for a in found[:1] if (a.get("nb_fan") or 0) > 10_000]
        if same:
            best = max(same, key=lambda a: a.get("nb_fan") or 0)
            return {"id": best["id"], "name": best["name"], "fans": best.get("nb_fan") or 0,
                    "picture": best.get("picture_xl") or best.get("picture_big") or ""}
    raise CatalogError("That artist isn't in the public catalogs.")


@ttl_cache(PREVIEW_LIFE)
def deezer_top(artist_id, limit=20):
    data = _get_json(f"https://api.deezer.com/artist/{artist_id}/top", {"limit": limit})
    return [_deezer_track(i) for i in data.get("data", [])]


@ttl_cache(21600)
def deezer_albums(artist_id, limit=50):
    data = _get_json(f"https://api.deezer.com/artist/{artist_id}/albums", {"limit": limit})
    albums = [{"key": f"deezer:{a['id']}", "source": "deezer", "title": a.get("title", ""), "artist": "",
               "artwork": a.get("cover_xl") or a.get("cover_big") or "", "artwork_small": a.get("cover_medium") or "",
               "year": _year(a.get("release_date"))} for a in data.get("data", []) if a.get("record_type") == "album"]
    return sorted(albums, key=lambda a: a["year"] or 0, reverse=True)


@ttl_cache(21600)
def apple_top(name, limit=20):
    """Apple lists an artist's songs most popular first."""
    found = _get_json("https://itunes.apple.com/search", {"term": name, "entity": "musicArtist", "limit": 5})
    same = [a for a in found.get("results", []) if name_key(a.get("artistName")) == name_key(name)]
    if not same:
        raise CatalogError("That artist isn't on Apple Music.")
    data = _get_json("https://itunes.apple.com/lookup", {"id": same[0]["artistId"], "entity": "song", "limit": limit})
    return [_apple_track(i) for i in data.get("results", []) if i.get("kind") == "song"]


@ttl_cache(21600)
def spotify_top(deezer_id):
    """Spotify's public artist page lists ten songs. Wikidata knows which page belongs to which Deezer artist."""
    query = f'SELECT ?s WHERE {{ ?a wdt:P2722 "{int(deezer_id)}"; wdt:P1902 ?s }} LIMIT 1'
    rows = _get_json("https://query.wikidata.org/sparql", {"format": "json", "query": query})
    rows = (rows.get("results") or {}).get("bindings") or []
    if not rows:
        raise CatalogError("No Spotify page is known for that artist.")
    return spotify_link("artist", rows[0]["s"]["value"])["tracks"]


def _same_song(a, b):
    """The same recording with its name spelled another way: nearly the same name, and the same length."""
    x, y = song_key(a["title"]), song_key(b["title"])
    if x == y:
        return True
    if not a.get("duration") or not b.get("duration") or abs(a["duration"] - b["duration"]) > 3:
        return False
    return re.findall(r"\d+", x) == re.findall(r"\d+", y) and SequenceMatcher(None, x, y).ratio() >= 0.7


def combine_charts(charts, limit=10):
    """One top ten out of several. The first few places count most, and so does being on more than one list."""
    lists = sum(1 for tracks in charts.values() if tracks) or 1
    songs = {}
    for source, tracks in charts.items():
        place = 0
        for track in tracks:
            key = song_key(track["title"])
            if key not in songs:
                key = next((k for k, e in songs.items()
                            if source not in e["ranks"] and _same_song(e["track"], track)), key)
            entry = songs.setdefault(key, {"track": track, "ranks": {}, "points": 0})
            if source in entry["ranks"]:
                continue  # the same song again as a radio edit
            place += 1
            entry["ranks"][source] = place
            entry["points"] += 1 / (place + 3)
            if not entry["track"].get("artwork") and track.get("artwork"):
                entry["track"] = track
    best = sorted(songs.values(), key=lambda e: (-e["points"] * len(e["ranks"]) / lists, min(e["ranks"].values())))
    return [{**e["track"], "ranks": e["ranks"]} for e in best[:limit]]


def artist(name):
    who = deezer_artist(name)
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = {"spotify": pool.submit(spotify_top, who["id"]), "apple": pool.submit(apple_top, who["name"]),
                "deezer": pool.submit(deezer_top, who["id"]), "albums": pool.submit(deezer_albums, who["id"])}
        got = {}
        for key, job in jobs.items():
            try:
                got[key] = job.result()
            except (CatalogError, KeyError, TypeError, ValueError):
                got[key] = []
    albums = [{**a, "artist": who["name"]} for a in got.pop("albums")]
    sources = [s for s, tracks in got.items() if tracks]
    return {**who, "sources": sources, "songs": combine_charts(got), "albums": albums}


# --------------------------------------------------------------- dispatching

YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}


def is_youtube_url(url):
    try:
        return urlparse(url).hostname in YOUTUBE_HOSTS
    except ValueError:
        return False


@ttl_cache(600)
def resolve_link(url):
    """Turn a pasted streaming link into a list of downloadable songs."""
    parsed = urlparse(url.strip())
    host = (parsed.hostname or "").lower()
    parts = [p for p in parsed.path.split("/") if p]

    if host.endswith("spotify.com"):
        parts = [p for p in parts if not p.startswith("intl-")]
        for kind in ("track", "album", "playlist"):
            if kind in parts and parts.index(kind) + 1 < len(parts):
                return spotify_link(kind, parts[parts.index(kind) + 1])
        raise CatalogError("Paste a Spotify song, album or playlist link.")

    if host.endswith("music.apple.com") or host.endswith("itunes.apple.com"):
        query = parse_qs(parsed.query)
        if "i" in query:
            return {"type": "track", "tracks": [apple_track(query["i"][0])]}
        ids = [p for p in parts if p.isdigit()] or [re.sub(r"\D", "", parts[-1])] if parts else []
        if "album" in parts and ids:
            album = apple_album(ids[-1])
            return {"type": "album", "name": album["title"], "artist": album["artist"],
                    "artwork": album["artwork"], "tracks": album["tracks"], "album_key": album["key"]}
        if "song" in parts and ids:
            return {"type": "track", "tracks": [apple_track(ids[-1])]}
        raise CatalogError("Paste an Apple Music song or album link.")

    if host.endswith("deezer.com"):
        ids = [p for p in parts if p.isdigit()]
        if "track" in parts and ids:
            return {"type": "track", "tracks": [deezer_track(ids[-1])]}
        if "album" in parts and ids:
            album = deezer_album(ids[-1])
            return {"type": "album", "name": album["title"], "artist": album["artist"],
                    "artwork": album["artwork"], "tracks": album["tracks"], "album_key": album["key"]}
        raise CatalogError("Paste a Deezer song or album link.")

    if host in YOUTUBE_HOSTS:
        return {"type": "youtube", "url": url.strip(), "tracks": []}

    raise CatalogError("That link isn't from Spotify, Apple Music, Deezer or YouTube.")


@ttl_cache(PREVIEW_LIFE)
def album_details(key):
    source, _, album_id = key.partition(":")
    if source == "itunes":
        return apple_album(album_id)
    if source == "deezer":
        return deezer_album(album_id)
    if source == "spotify":
        data = spotify_link("album", album_id)
        return {"key": key, "source": "spotify", "title": data["name"], "artist": data["artist"],
                "artwork": data["artwork"], "artwork_small": data["artwork"],
                "track_count": len(data["tracks"]), "year": None, "tracks": data["tracks"]}
    raise CatalogError("Unknown album.")


@ttl_cache(PREVIEW_LIFE)
def search(term):
    """Songs from Apple and Deezer merged and de-duplicated, plus Apple albums."""
    jobs = {}
    errors = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs["apple"] = pool.submit(apple_search, term, 20)
        jobs["deezer"] = pool.submit(deezer_search, term, 20)
        jobs["albums"] = pool.submit(apple_album_search, term, 10)
        results = {}
        for name, future in jobs.items():
            try:
                results[name] = future.result()
            except CatalogError as exc:
                errors.append(f"{name}: {exc}")
                results[name] = []

    # Interleave so the best hit from each service rises, then re-rank: the
    # original recording beats remixes and covers unless the search asks for one.
    merged, seen = [], set()
    apple, deezer = results["apple"], results["deezer"]
    for index in range(max(len(apple), len(deezer))):
        for source in (apple, deezer):
            if index < len(source):
                item = source[index]
                # Brackets stay in the signature so "Song" and "Song (Remix)" both survive.
                signature = (re.sub(r"[^a-z0-9]+", " ", item["title"].lower()).strip(),
                             _norm(item["artist"].split(",")[0].split("&")[0]))
                if signature in seen:
                    continue
                seen.add(signature)
                merged.append(item)

    wanted = _norm(term)
    popular = {}
    for item in deezer:
        key = _norm(item["title"])
        popular[key] = max(popular.get(key, 0), item.get("popularity") or 0)

    def rank(pair):
        position, item = pair
        title = item["title"].lower()
        score = -position
        if any(re.search(rf"\b{re.escape(w)}\b", title) for w in VARIANTS if w not in term.lower()):
            score -= 12
        if _norm(item["title"]) in wanted or wanted in _norm(item["title"]):
            score += 4
        if _norm(item["artist"]) and _norm(item["artist"]) in wanted:
            score += 6
        if (item.get("popularity") or 0) > 500000:
            score += 6
        return score

    merged = [item for _, item in sorted(enumerate(merged), key=rank, reverse=True)]

    if not merged and not results["albums"] and errors:
        raise CatalogError("The music catalogs didn't respond. Check your connection and try again.")
    return {"songs": merged[:30], "albums": results["albums"]}
