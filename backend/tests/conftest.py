import os
import struct
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from chillstation.app import create_app
from chillstation.config import Settings
from chillstation.models import Album, Track

# Run the suite on PostgreSQL too:  CHILL_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost/chill pytest
PG_URL = os.environ.get("CHILL_TEST_DATABASE_URL")


def _reset_postgres(url: str) -> None:
    from sqlalchemy import create_engine, text

    engine = create_engine(Settings(database_url=url).database_url)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    engine.dispose()


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    extra = {}
    if PG_URL:
        _reset_postgres(PG_URL)
        extra["database_url"] = PG_URL
    return Settings(data_dir=tmp_path / "data", starter=False, workers=1, auth="local",
                    cors_origins="https://site.example", password="open sesame", **extra)


@pytest.fixture
def app(settings):
    return create_app(settings)


@pytest.fixture
def client(app):
    """A browser on the computer running ChillStation."""
    with TestClient(app, base_url="http://127.0.0.1:8765", client=("127.0.0.1", 50000)) as c:
        yield c


@pytest.fixture
def ctx(app, client):
    return app.state.ctx


def remote_client(app, host="192.168.1.50"):
    return TestClient(app, base_url="http://192.168.1.4:8765", client=(host, 50001))


def make_wav(path: Path, seconds: float = 1.0) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(8000)
        w.writeframes(struct.pack("<h", 0) * int(8000 * seconds))
    return path


@pytest.fixture
def library(ctx, settings):
    """Two albums, three playable songs."""
    with ctx.Session() as s:
        a = Album(title="ASTROWORLD", artist="Travis Scott", year=2018, external_id="itunes:1421658111")
        b = Album(title="Rodeo", artist="Travis Scott", year=2015)
        s.add_all([a, b])
        s.flush()
        files = [make_wav(settings.media_root / "tracks" / f"{n}.wav") for n in ("sicko", "stargazing", "antidote")]
        s.add_all([
            Track(album_id=a.id, title="SICKO MODE", artist="Travis Scott", duration=312.8,
                  file_path="tracks/sicko.wav", track_number=3, external_id="itunes:3"),
            Track(album_id=a.id, title="STARGAZING", artist="Travis Scott", duration=270.7,
                  file_path="tracks/stargazing.wav", track_number=1),
            Track(album_id=b.id, title="Antidote", artist="Travis Scott", duration=262.0,
                  file_path=str(files[2])),
        ])
        s.commit()
        return {"astroworld": a.id, "rodeo": b.id}
