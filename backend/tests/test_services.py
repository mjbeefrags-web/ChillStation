import asyncio
import sqlite3

from chillstation.config import Settings
from chillstation.context import Context
from chillstation.db import migrate
from chillstation.events import EventBus
from chillstation.models import Playlist, Track
from chillstation.services import catalog
from chillstation.services.legacy import import_django

from .conftest import make_wav


def test_event_bus_fans_out_across_threads():
    async def run():
        bus = EventBus()
        bus.bind(asyncio.get_running_loop())
        async with bus.subscribe() as one, bus.subscribe() as two:
            await asyncio.to_thread(bus.publish, "job", {"id": 1})
            first = await asyncio.wait_for(one.get(), 1)
            second = await asyncio.wait_for(two.get(), 1)
        return first, second, bus.subscriber_count

    first, second, remaining = asyncio.run(run())
    assert first == second == 'event: job\ndata: {"id":1}\n\n'
    assert remaining == 0


def test_ttl_cache_remembers_results():
    calls = []

    @catalog.ttl_cache(60)
    def lookup(term):
        calls.append(term)
        return term.upper()

    assert lookup("a") == lookup("a") == "A"
    assert calls == ["a"]


def test_import_from_the_django_version(tmp_path):
    media = tmp_path / "media"
    make_wav(media / "tracks" / "sicko.wav")
    make_wav(media / "tracks" / "liked_only.wav")
    (media / "album_cover").mkdir()
    (media / "album_cover" / "astro.jpg").write_bytes(b"\xff\xd8jpg")
    db = tmp_path / "db.sqlite3"
    conn = sqlite3.connect(db)
    conn.executescript("""
        CREATE TABLE radio_album (id INTEGER, name TEXT, cover TEXT, created_at TEXT, artist TEXT,
                                  year INTEGER, external_id TEXT);
        CREATE TABLE radio_track (id INTEGER, album_id INTEGER, title TEXT, file TEXT, is_8d BOOL,
                                  "order" INTEGER, liked BOOL, play_count INTEGER);
        CREATE TABLE radio_playlist (id INTEGER, name TEXT, description TEXT);
        CREATE TABLE radio_playlistitem (id INTEGER, playlist_id INTEGER, track_id INTEGER, position INTEGER);
        INSERT INTO radio_album VALUES (1, 'AstroWorld', 'album_cover/astro.jpg', '2026-01-30 10:00:00',
                                        'Travis Scott', 2018, '');
        INSERT INTO radio_album VALUES (2, 'Liked songs', '', '2026-01-30 10:00:00', '', NULL, '');
        INSERT INTO radio_track VALUES (1, 1, 'SICKO MODE', 'tracks/sicko.wav', 1, 3, 0, 7);
        INSERT INTO radio_track VALUES (2, 2, 'Liked only', 'tracks/liked_only.wav', 1, 1, 0, 0);
        INSERT INTO radio_track VALUES (3, 1, 'Gone', 'tracks/missing.mp3', 1, 4, 0, 0);
        INSERT INTO radio_playlist VALUES (1, 'Gym', '');
        INSERT INTO radio_playlistitem VALUES (1, 1, 1, 1);
    """)
    conn.commit()
    conn.close()

    ctx = Context(Settings(data_dir=tmp_path / "new", starter=False))
    migrate(ctx.engine)
    with ctx.Session() as session:
        stats = import_django(session, db, media)
        assert stats == {"albums": 1, "tracks": 2, "missing": 1, "playlists": 1}
        sicko = session.query(Track).filter_by(title="SICKO MODE").one()
        assert sicko.album.cover_path.endswith("astro.jpg") and sicko.play_count == 7 and sicko.is_8d
        assert session.query(Track).filter_by(title="Liked only").one().liked is True
        assert [i.track.title for i in session.query(Playlist).one().items] == ["SICKO MODE"]
    ctx.shutdown()


# ------------------------------------------------------------------ an artist's top songs

def _song(title, source, artist="Ann"):
    return {"key": f"{source}:{title}", "source": source, "title": title, "artist": artist,
            "artwork": "x" if source != "spotify" else ""}


def test_top_songs_agree_across_services():
    top = catalog.combine_charts({
        "deezer": [_song("One", "deezer"), _song("Two", "deezer"), _song("Only Here", "deezer")],
        "apple": [_song("Two", "apple"), _song("One", "apple")],
        "spotify": [_song("Two (feat. Bob)", "spotify"), _song("One - Remastered 2011", "spotify")],
    }, limit=10)
    assert [s["title"] for s in top] == ["Two", "One", "Only Here"]
    assert top[0]["ranks"] == {"deezer": 2, "apple": 1, "spotify": 1}
    assert top[2]["ranks"] == {"deezer": 3}


def test_top_songs_keep_a_remix_apart_and_stop_at_the_limit():
    top = catalog.combine_charts({"deezer": [_song("One", "deezer"), _song("One (Bob Remix)", "deezer")]}, limit=10)
    assert len(top) == 2
    many = catalog.combine_charts({"deezer": [_song(f"Song {i}", "deezer") for i in range(15)]}, limit=10)
    assert len(many) == 10


def test_top_songs_work_in_any_alphabet():
    top = catalog.combine_charts({"deezer": [_song("تملي معاك", "deezer"), _song("نور العين", "deezer")],
                                  "apple": [_song("نور العين", "apple")]}, limit=10)
    assert [s["title"] for s in top] == ["نور العين", "تملي معاك"]


def test_one_song_spelled_three_ways_is_still_one_song():
    def song(title, source, seconds):
        return {**_song(title, source), "duration": seconds}

    top = catalog.combine_charts({"deezer": [song("Tamally Maak", "deezer", 268), song("Part 1", "deezer", 200)],
                                  "apple": [song("Tamly Maak", "apple", 267.4), song("Part 2", "apple", 200)],
                                  "spotify": [song("Tamally Maaki", "spotify", 190)]}, limit=10)
    assert top[0]["ranks"] == {"deezer": 1, "apple": 1}
    assert len(top) == 4, "another length or another number is another song"


def test_being_first_on_two_services_beats_being_tenth_on_three():
    rest = [_song(f"Filler {i}", "x") for i in range(8)]
    top = catalog.combine_charts({"spotify": [_song("Hit", "spotify"), *rest, _song("Fine", "spotify")],
                                  "deezer": [_song("Hit", "deezer"), *rest, _song("Fine", "deezer")],
                                  "apple": [*(_song(f"Other {i}", "apple") for i in range(9)), _song("Fine", "apple")]},
                                 limit=10)
    assert top[0]["title"] == "Hit"


def test_a_service_that_is_down_is_left_out(monkeypatch):
    def down(*_):
        raise catalog.CatalogError("busy")

    monkeypatch.setattr(catalog, "deezer_artist", lambda name: {"id": 1, "name": "Ann", "picture": "p", "fans": 5})
    monkeypatch.setattr(catalog, "deezer_top", lambda _id: [_song("One", "deezer")])
    monkeypatch.setattr(catalog, "deezer_albums", down)
    monkeypatch.setattr(catalog, "apple_top", down)
    monkeypatch.setattr(catalog, "spotify_top", down)
    got = catalog.artist("Ann")
    assert got["name"] == "Ann" and got["sources"] == ["deezer"] and got["albums"] == []
    assert [s["title"] for s in got["songs"]] == ["One"]


def test_who_a_song_is_by_counts_guests():
    assert catalog.is_by("Travis Scott", "SZA", "Open Arms (feat. Travis Scott)")
    assert catalog.is_by("Travis Scott", "ROSALÍA & Travis Scott", "TKN")
    assert catalog.is_by("Tyler, The Creator", "Tyler, The Creator", "She")
    assert not catalog.is_by("Future", "Ann", "The Future")
    assert not catalog.is_by("Ann", "Joann", "One")


def test_a_song_by_two_people_opens_the_first_of_them(monkeypatch):
    pages = {n: {"id": i, "name": n, "nb_fan": 9} for i, n in ((1, "Tyler, The Creator"), (2, "Ann"))}
    monkeypatch.setattr(catalog, "_get_json", lambda url, params=None: {
        "data": [pages[params["q"]]] if params["q"] in pages else []})
    assert catalog.deezer_artist("Tyler, The Creator")["id"] == 1
    assert catalog.deezer_artist("Ann & Bob")["id"] == 2
    assert catalog.deezer_artist("Ann feat. Bob")["id"] == 2


def test_previews_are_fetched_again_before_their_links_expire():
    # Deezer signs a preview link for 15 minutes, and an open page asks again every 8.
    for fetch in (catalog.deezer_top, catalog.album_details, catalog.search):
        assert fetch.seconds + 8 * 60 < 15 * 60
