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
