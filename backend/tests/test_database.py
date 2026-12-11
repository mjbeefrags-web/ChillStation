from sqlalchemy import select

from chillstation.config import Settings
from chillstation.models import Album, DownloadJob


def test_postgres_urls_from_hosts_are_accepted(monkeypatch):
    assert Settings(database_url="postgres://u:p@db.example/chill").db_url == "postgresql+psycopg://u:p@db.example/chill"
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@ep-x.neon.tech/chill?sslmode=require")
    settings = Settings()
    assert settings.db_url == "postgresql+psycopg://u:p@ep-x.neon.tech/chill?sslmode=require"
    assert not settings.is_sqlite


def test_sqlite_is_the_default(tmp_path, monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("CHILL_DATABASE_URL", raising=False)
    assert Settings(data_dir=tmp_path).is_sqlite


def test_long_text_is_trimmed_to_fit_its_column(ctx):
    with ctx.Session() as session:
        session.add(Album(title="x" * 500, artist="y" * 300))
        job = DownloadJob(title="Song", message="e" * 1000)
        session.add(job)
        session.commit()
        album = session.scalar(select(Album).where(Album.title.startswith("xxx")))
        assert len(album.title) == 200 and len(album.artist) == 200
        job.message = "f" * 999
        session.commit()
        assert len(job.message) == 300
