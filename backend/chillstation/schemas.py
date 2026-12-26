"""Request and response shapes. These generate the OpenAPI schema the clients are typed from."""
from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

UTCDateTime = Annotated[
    datetime,
    PlainSerializer(lambda d: d.replace(tzinfo=UTC).isoformat().replace("+00:00", "Z"), return_type=str),
]


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ------------------------------------------------------------------ library

class TrackOut(Out):
    id: int
    title: str
    artist: str
    album: str
    album_id: int
    duration: float | None
    liked: bool
    is_8d: bool
    track_number: int
    play_count: int
    source: str
    source_url: str
    src: str = Field(description="Audio stream URL (supports range requests)")
    art: str = Field(description="Cover image URL, or empty")
    kind: str = "music"
    resume_at: float = 0


class AlbumOut(Out):
    id: int
    title: str
    artist: str
    year: int | None
    art: str
    track_count: int
    duration: float
    kind: str = "music"


class AlbumDetail(AlbumOut):
    tracks: list[TrackOut]
    more: list[AlbumOut]


class PlaylistOut(Out):
    id: int
    name: str
    description: str
    track_count: int
    duration: float
    covers: list[str]
    updated_at: UTCDateTime


class PlaylistDetail(PlaylistOut):
    tracks: list[TrackOut]


class StarterOut(BaseModel):
    albums: list[str]
    total: int
    done: int
    failed: int
    active: int


class HomeOut(BaseModel):
    track_count: int
    liked_count: int
    recent: list[TrackOut]
    fresh: list[TrackOut]
    on_repeat: list[TrackOut]
    albums: list[AlbumOut]
    playlists: list[PlaylistOut]
    starter: StarterOut | None


class LibraryOut(BaseModel):
    albums: list[AlbumOut]
    playlists: list[PlaylistOut]
    songs: list[TrackOut]
    liked_count: int


class LibrarySearchOut(BaseModel):
    songs: list[TrackOut]
    albums: list[AlbumOut]
    playlists: list[PlaylistOut]


class LikedOut(BaseModel):
    tracks: list[TrackOut]
    duration: float


class TracksOut(BaseModel):
    tracks: list[TrackOut]


class LikeIn(BaseModel):
    liked: bool


class FolderIn(BaseModel):
    path: str = Field(min_length=1, max_length=800)
    watch: bool = True


class FolderOut(Out):
    id: int
    path: str
    watch: bool
    track_count: int
    last_scanned: UTCDateTime | None


class ImportResult(BaseModel):
    added: int
    skipped: int
    albums: int


# ------------------------------------------------------------------ playlists

class PlaylistCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=300)
    track_ids: list[int] = Field(default_factory=list, max_length=2000)


class PlaylistUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=300)


class TrackIds(BaseModel):
    track_ids: list[int] = Field(min_length=1, max_length=2000)


class ExportEntry(BaseModel):
    title: str
    artist: str
    duration: float | None
    path: str


# ------------------------------------------------------------------ catalog

class CatalogSong(BaseModel):
    key: str = ""
    source: str = ""
    title: str = ""
    artist: str = ""
    album: str = ""
    album_artist: str = ""
    album_id: str = ""
    artwork: str = ""
    artwork_small: str = ""
    duration: float | None = None
    track_number: int | None = 0
    year: int | None = None
    preview: str = ""
    explicit: bool = False
    popularity: int = 0
    owned: bool = False


class CatalogAlbum(BaseModel):
    key: str
    source: str
    title: str
    artist: str
    artwork: str = ""
    artwork_small: str = ""
    track_count: int = 0
    year: int | None = None


class ArtistSong(CatalogSong):
    ranks: dict[str, int] = {}
    """Where each service puts it: {"spotify": 1, "apple": 3}."""
    track: TrackOut | None = None
    """The same song in your library, when you have it."""


class ArtistOut(BaseModel):
    name: str
    picture: str = ""
    fans: int = 0
    sources: list[str] = []
    songs: list[ArtistSong] = []
    albums: list[CatalogAlbum] = []
    library: list[TrackOut] = []


class CatalogAlbumDetail(CatalogAlbum):
    tracks: list[CatalogSong]
    duration: float


class LinkOut(BaseModel):
    type: Literal["track", "album", "playlist", "youtube"]
    name: str = ""
    artist: str = ""
    artwork: str = ""
    url: str = ""
    album_key: str = ""


class CatalogSearchOut(BaseModel):
    songs: list[CatalogSong]
    albums: list[CatalogAlbum]
    link: LinkOut | None = None


# ------------------------------------------------------------------ downloads

class DownloadRequest(BaseModel):
    songs: list[CatalogSong] = Field(default_factory=list, max_length=300)
    url: str | None = Field(default=None, max_length=500, description="A YouTube link to download as is")
    playlist_id: int | None = None
    new_playlist: str | None = Field(default=None, max_length=120)
    variant: Literal["original", "8d"] = "original"
    kind: Literal["music", "podcast", "audiobook", "esoteric"] = "music"


class JobOut(Out):
    id: int
    title: str
    artist: str
    album: str
    artwork: str
    key: str
    variant: str
    playlist: str
    playlist_id: int | None
    status: str
    active: bool
    progress: float
    message: str
    matched: str
    matched_url: str
    track: TrackOut | None
    created: UTCDateTime


class DownloadsOut(BaseModel):
    jobs: list[JobOut]
    active: int


class Queued(BaseModel):
    jobs: list[JobOut]
    playlist_id: int | None


# ------------------------------------------------------------------ lyrics, system, devices

class LyricsOut(BaseModel):
    synced: str
    plain: str
    instrumental: bool


class SystemOut(BaseModel):
    version: str
    mode: str
    access: str
    auth: str
    password_login: bool
    lan_urls: list[str]
    listening_on_lan: bool
    media_dir: str | None
    ffmpeg: bool
    starter: bool
    feedback: bool
    downloads: bool
    github_repo: str


class DeviceOut(Out):
    id: int
    name: str
    created_at: UTCDateTime
    last_seen: UTCDateTime | None


class PairingOut(BaseModel):
    code: str
    url: str
    urls: list[str]
    expires_in: int
    reachable: bool


class LoginIn(BaseModel):
    password: str = Field(min_length=1, max_length=200)


# ------------------------------------------------------------------ suggestions

class SuggestionIn(BaseModel):
    title: str = Field(min_length=4, max_length=120)
    body: str = Field(default="", max_length=4000)
    kind: Literal["feature", "improvement", "bug"] = "feature"
    voter: str = Field(min_length=8, max_length=64, description="A random id the browser keeps")
    website: str = Field(default="", max_length=200, description="Leave empty (spam trap)")


class VoteIn(BaseModel):
    voter: str = Field(min_length=8, max_length=64)


class SuggestionOut(Out):
    id: int
    title: str
    body: str
    kind: str
    status: str
    votes: int
    created_at: UTCDateTime
    voted: bool = False


# ------------------------------------------------------------------ recap, portrait, import, shelves

class RecapTrack(Out):
    track: TrackOut
    plays: int


class RecapArtist(BaseModel):
    name: str
    plays: int
    art: str = ""


class RecapOut(BaseModel):
    year: int
    available_years: list[int]
    total_plays: int
    total_minutes: int
    unique_songs: int
    unique_artists: int
    top_tracks: list[RecapTrack]
    top_artists: list[RecapArtist]
    busiest_day: str = ""
    busiest_day_plays: int = 0
    first_song: TrackOut | None = None
    most_replayed: RecapTrack | None = None
    vibe: str = ""
    headline: str = ""


class PortraitTrait(BaseModel):
    title: str
    detail: str


class PortraitOut(BaseModel):
    name: str
    tagline: str
    portrait: str
    traits: list[PortraitTrait]
    top_artists: list[str]
    keywords: list[str]
    color: str
    energy: float
    enough_data: bool
    generated_by: Literal["local", "ai"] = "local"


class ImportIn(BaseModel):
    url: str | None = Field(default=None, max_length=500)
    text: str | None = Field(default=None, max_length=50000, description="One 'Artist - Title' per line")
    name: str | None = Field(default=None, max_length=120)


class ImportPreview(BaseModel):
    name: str
    source: str
    artwork: str = ""
    tracks: list[CatalogSong]


class ImportQueued(BaseModel):
    playlist_id: int | None
    name: str
    queued: int


class ShelfOut(BaseModel):
    kind: str
    albums: list[AlbumOut]
    recent: list[TrackOut]
    count: int


class ShelfSeedOut(BaseModel):
    queued: int


class PopularItem(BaseModel):
    index: int
    title: str   # show or book
    by: str      # one-line blurb (author first, for books)
    search: str
    album: str   # what it files under once added (the show or the author)


# ------------------------------------------------------------------ recommendations

class Mix(BaseModel):
    id: str
    title: str
    subtitle: str
    art: list[str]
    tracks: list[TrackOut]


class Because(BaseModel):
    """A song you played, and what goes with it."""

    track: TrackOut
    plays: int
    last_played: datetime
    songs: list[TrackOut]


class RecommendOut(BaseModel):
    has_taste: bool
    songs: list[TrackOut]
    mixes: list[Mix]
    because: list[Because] = []


class NewFrom(BaseModel):
    artist: str
    songs: list[CatalogSong]


class DiscoverOut(BaseModel):
    because: list[NewFrom] = []
    songs: list[CatalogSong]
