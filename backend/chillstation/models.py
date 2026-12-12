"""Database tables."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, utcnow

# What a record holds. Shelves filter on this; "esoteric" is the occult/spiritual shelf.
KINDS = ("music", "podcast", "audiobook", "esoteric")


class Album(Base):
    __tablename__ = "albums"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    artist: Mapped[str] = mapped_column(String(200), default="")
    year: Mapped[int | None] = mapped_column(Integer)
    # Relative to the media folder, or absolute for imported folders
    cover_path: Mapped[str] = mapped_column(String(600), default="")
    # e.g. "itunes:1421658111", so repeat downloads land in the same album
    external_id: Mapped[str] = mapped_column(String(120), default="", index=True)
    kind: Mapped[str] = mapped_column(String(12), default="music", index=True)  # music | podcast | audiobook
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    tracks: Mapped[list[Track]] = relationship(
        back_populates="album", order_by="(Track.track_number, Track.id)", cascade="all, delete-orphan"
    )


class Track(Base):
    __tablename__ = "tracks"

    SOURCES = ("download", "import", "upload")

    id: Mapped[int] = mapped_column(primary_key=True)
    album_id: Mapped[int] = mapped_column(ForeignKey("albums.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    artist: Mapped[str] = mapped_column(String(200), default="")
    duration: Mapped[float | None] = mapped_column(Float)
    file_path: Mapped[str] = mapped_column(String(800), default="")
    is_8d: Mapped[bool] = mapped_column(Boolean, default=False)
    track_number: Mapped[int] = mapped_column(Integer, default=0)

    kind: Mapped[str] = mapped_column(String(12), default="music", index=True)  # music | podcast | audiobook
    liked: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    liked_at: Mapped[datetime | None]
    play_count: Mapped[int] = mapped_column(Integer, default=0)
    last_played: Mapped[datetime | None] = mapped_column(index=True)
    # For podcasts and audiobooks: where the listener left off, in seconds.
    resume_at: Mapped[float] = mapped_column(Float, default=0)

    source: Mapped[str] = mapped_column(String(20), default="download")
    source_url: Mapped[str] = mapped_column(String(500), default="")
    external_id: Mapped[str] = mapped_column(String(120), default="", index=True)
    created_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)

    album: Mapped[Album] = relationship(back_populates="tracks")

    @property
    def display_artist(self) -> str:
        return self.artist or (self.album.artist if self.album else "")


class Playlist(Base):
    __tablename__ = "playlists"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)

    items: Mapped[list[PlaylistItem]] = relationship(
        back_populates="playlist", order_by="(PlaylistItem.position, PlaylistItem.id)", cascade="all, delete-orphan"
    )


class PlaylistItem(Base):
    __tablename__ = "playlist_items"
    __table_args__ = (UniqueConstraint("playlist_id", "track_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    playlist_id: Mapped[int] = mapped_column(ForeignKey("playlists.id", ondelete="CASCADE"), index=True)
    track_id: Mapped[int] = mapped_column(ForeignKey("tracks.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    added_at: Mapped[datetime] = mapped_column(default=utcnow)

    playlist: Mapped[Playlist] = relationship(back_populates="items")
    track: Mapped[Track] = relationship()


class DownloadJob(Base):
    __tablename__ = "download_jobs"

    QUEUED, SEARCHING, DOWNLOADING, SAVING, DONE, ERROR, CANCELLED = (
        "queued", "searching", "downloading", "saving", "done", "error", "cancelled",
    )
    ACTIVE = (QUEUED, SEARCHING, DOWNLOADING, SAVING)

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200), default="")
    artist: Mapped[str] = mapped_column(String(200), default="")
    album: Mapped[str] = mapped_column(String(200), default="")
    album_artist: Mapped[str] = mapped_column(String(200), default="")
    album_external_id: Mapped[str] = mapped_column(String(120), default="", index=True)
    artwork_url: Mapped[str] = mapped_column(String(500), default="")
    duration: Mapped[float | None] = mapped_column(Float)
    track_number: Mapped[int] = mapped_column(Integer, default=0)
    year: Mapped[int | None] = mapped_column(Integer)
    external_id: Mapped[str] = mapped_column(String(120), default="")
    direct_url: Mapped[str] = mapped_column(String(500), default="")  # a pasted YouTube link
    variant: Mapped[str] = mapped_column(String(10), default="original")  # original | 8d
    kind: Mapped[str] = mapped_column(String(12), default="music")  # music | podcast | audiobook
    playlist_id: Mapped[int | None] = mapped_column(ForeignKey("playlists.id", ondelete="SET NULL"))

    status: Mapped[str] = mapped_column(String(20), default=QUEUED, index=True)
    progress: Mapped[float] = mapped_column(Float, default=0)
    message: Mapped[str] = mapped_column(String(300), default="")
    matched_url: Mapped[str] = mapped_column(String(500), default="")
    matched_title: Mapped[str] = mapped_column(String(300), default="")
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    track_id: Mapped[int | None] = mapped_column(ForeignKey("tracks.id", ondelete="SET NULL"))

    created_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)

    playlist: Mapped[Playlist | None] = relationship()
    track: Mapped[Track | None] = relationship()

    @property
    def active(self) -> bool:
        return self.status in self.ACTIVE


class Device(Base):
    """A phone or computer that was paired with this server."""

    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    last_seen: Mapped[datetime | None]


class LibraryFolder(Base):
    """A folder of music you already had, imported in place."""

    __tablename__ = "library_folders"

    id: Mapped[int] = mapped_column(primary_key=True)
    path: Mapped[str] = mapped_column(String(800), unique=True)
    watch: Mapped[bool] = mapped_column(Boolean, default=True)
    track_count: Mapped[int] = mapped_column(Integer, default=0)
    last_scanned: Mapped[datetime | None]


class Suggestion(Base):
    __tablename__ = "suggestions"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text, default="")
    kind: Mapped[str] = mapped_column(String(20), default="feature")  # feature | improvement | bug
    status: Mapped[str] = mapped_column(String(20), default="open")  # open | planned | shipped
    votes: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class SuggestionVote(Base):
    __tablename__ = "suggestion_votes"
    __table_args__ = (UniqueConstraint("suggestion_id", "voter"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    suggestion_id: Mapped[int] = mapped_column(ForeignKey("suggestions.id", ondelete="CASCADE"), index=True)
    voter: Mapped[str] = mapped_column(String(64))


class Play(Base):
    """One listen, so the yearly recap and the taste portrait can look back over time.

    A row is written once a song has played long enough to count (see the played endpoint).
    """

    __tablename__ = "plays"

    id: Mapped[int] = mapped_column(primary_key=True)
    track_id: Mapped[int] = mapped_column(ForeignKey("tracks.id", ondelete="CASCADE"), index=True)
    played_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)
    seconds: Mapped[float] = mapped_column(Float, default=0)  # how much of it was heard

    track: Mapped[Track] = relationship()
