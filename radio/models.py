from django.db import models
from django.utils import timezone


class Album(models.Model):
    name = models.CharField(max_length=200)
    artist = models.CharField(max_length=200, blank=True)
    cover = models.ImageField(upload_to="album_cover/", blank=True, null=True)
    year = models.PositiveIntegerField(blank=True, null=True)
    # e.g. "itunes:1421241217" so repeat downloads land in the same album
    external_id = models.CharField(max_length=120, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

    @property
    def cover_url(self):
        return self.cover.url if self.cover else ""


class Track(models.Model):
    SOURCE_UPLOAD = "upload"
    SOURCE_YOUTUBE = "youtube"
    SOURCE_CHOICES = [(SOURCE_UPLOAD, "Upload"), (SOURCE_YOUTUBE, "YouTube")]

    album = models.ForeignKey(Album, related_name="tracks", on_delete=models.CASCADE)
    title = models.CharField(max_length=200)
    artist = models.CharField(max_length=200, blank=True)
    file = models.FileField(upload_to="tracks/", blank=True, null=True)
    duration = models.FloatField(blank=True, null=True, help_text="Seconds")
    is_8d = models.BooleanField(default=True)
    order = models.IntegerField(default=0)

    liked = models.BooleanField(default=False)
    liked_at = models.DateTimeField(blank=True, null=True)
    play_count = models.PositiveIntegerField(default=0)
    last_played = models.DateTimeField(blank=True, null=True)

    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default=SOURCE_UPLOAD)
    source_url = models.URLField(max_length=500, blank=True)
    external_id = models.CharField(max_length=120, blank=True, db_index=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return self.title

    @property
    def display_artist(self):
        return self.artist or self.album.artist


class Playlist(models.Model):
    name = models.CharField(max_length=120)
    description = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self):
        return self.name

    def cover_tracks(self):
        """Up to four distinct album covers for the mosaic artwork."""
        seen, covers = set(), []
        for item in self.items.select_related("track__album"):
            album = item.track.album
            if album.cover and album.pk not in seen:
                seen.add(album.pk)
                covers.append(album.cover.url)
            if len(covers) == 4:
                break
        return covers


class PlaylistItem(models.Model):
    playlist = models.ForeignKey(Playlist, related_name="items", on_delete=models.CASCADE)
    track = models.ForeignKey(Track, related_name="playlist_items", on_delete=models.CASCADE)
    position = models.PositiveIntegerField(default=0)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "id"]


class DownloadJob(models.Model):
    QUEUED, SEARCHING, DOWNLOADING, SAVING, DONE, ERROR = (
        "queued", "searching", "downloading", "saving", "done", "error",
    )
    STATUS_CHOICES = [(s, s.title()) for s in (QUEUED, SEARCHING, DOWNLOADING, SAVING, DONE, ERROR)]
    ACTIVE = (QUEUED, SEARCHING, DOWNLOADING, SAVING)

    title = models.CharField(max_length=200)
    artist = models.CharField(max_length=200, blank=True)
    album_name = models.CharField(max_length=200, blank=True)
    album_artist = models.CharField(max_length=200, blank=True)
    album_external_id = models.CharField(max_length=120, blank=True)
    artwork_url = models.URLField(max_length=500, blank=True)
    duration = models.FloatField(blank=True, null=True)
    track_number = models.IntegerField(default=0)
    year = models.PositiveIntegerField(blank=True, null=True)
    external_id = models.CharField(max_length=120, blank=True)
    # A YouTube link the user pasted; skips the search step
    direct_url = models.URLField(max_length=500, blank=True)
    # "original" (studio recording) or "8d" (8D audio edit)
    variant = models.CharField(max_length=10, default="original")

    playlist = models.ForeignKey(Playlist, null=True, blank=True, on_delete=models.SET_NULL)

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=QUEUED)
    progress = models.FloatField(default=0)
    message = models.CharField(max_length=300, blank=True)
    matched_url = models.URLField(max_length=500, blank=True)
    matched_title = models.CharField(max_length=300, blank=True)
    track = models.ForeignKey(Track, null=True, blank=True, on_delete=models.SET_NULL)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.artist} - {self.title} ({self.status})"


class Movies(models.Model):
    title = models.CharField(max_length=120)
    file = models.FileField(upload_to="movies/", blank=True, null=True)
