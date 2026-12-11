"""Database engine, sessions and migrations."""
from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import Engine, String, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

MIGRATIONS = Path(__file__).resolve().parent / "migrations"


class Base(DeclarativeBase):
    pass


@event.listens_for(Base, "before_insert", propagate=True)
@event.listens_for(Base, "before_update", propagate=True)
def _fit_strings(_mapper, _connection, target) -> None:  # noqa: ANN001
    """Trim text to its column's length. SQLite ignores VARCHAR limits but PostgreSQL rejects longer
    values, and titles, tags and error messages come from outside (files, YouTube, forms)."""
    for column in target.__table__.columns:
        if isinstance(column.type, String) and column.type.length:
            value = getattr(target, column.key, None)
            if isinstance(value, str) and len(value) > column.type.length:
                setattr(target, column.key, value[: column.type.length])


def utcnow() -> datetime:
    """Naive UTC, which is what SQLite stores and returns."""
    return datetime.now(UTC).replace(tzinfo=None)


def make_engine(url: str) -> Engine:
    sqlite = url.startswith("sqlite")
    engine = create_engine(
        url,
        connect_args={"check_same_thread": False, "timeout": 30} if sqlite else {},
        # Hosted Postgres (Neon, Render…) closes idle connections and may sleep: check before use, recycle often.
        pool_pre_ping=not sqlite,
        pool_recycle=-1 if sqlite else 300,
        **({} if sqlite else {"pool_size": 5, "max_overflow": 5}),
    )
    if sqlite:
        @event.listens_for(engine, "connect")
        def _pragmas(dbapi_conn, _record):  # noqa: ANN001
            cur = dbapi_conn.cursor()
            # WAL: the player keeps reading while downloads write.
            cur.execute("PRAGMA journal_mode=WAL")
            cur.execute("PRAGMA synchronous=NORMAL")
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()
    return engine


def make_sessionmaker(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(engine, expire_on_commit=False)


def migrate(engine: Engine) -> None:
    """Bring the database schema up to date (runs on every start, on SQLite and PostgreSQL alike)."""
    from alembic import command
    from alembic.config import Config

    cfg = Config()
    cfg.set_main_option("script_location", str(MIGRATIONS))
    with engine.begin() as connection:
        cfg.attributes["connection"] = connection
        command.upgrade(cfg, "head")
