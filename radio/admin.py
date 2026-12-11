from django.contrib import admin

from .models import Album, DownloadJob, Movies, Playlist, PlaylistItem, Track


class TrackInline(admin.TabularInline):
    model = Track
    extra = 1
    fields = ("order", "title", "artist", "file", "is_8d", "liked")


@admin.register(Album)
class AlbumAdmin(admin.ModelAdmin):
    list_display = ("name", "artist", "year", "created_at")
    search_fields = ("name", "artist")
    inlines = [TrackInline]


@admin.register(Track)
class TrackAdmin(admin.ModelAdmin):
    list_display = ("title", "artist", "album", "source", "liked", "play_count")
    list_filter = ("source", "liked", "is_8d")
    search_fields = ("title", "artist", "album__name")


class PlaylistItemInline(admin.TabularInline):
    model = PlaylistItem
    extra = 0
    raw_id_fields = ("track",)


@admin.register(Playlist)
class PlaylistAdmin(admin.ModelAdmin):
    list_display = ("name", "updated_at")
    inlines = [PlaylistItemInline]


@admin.register(DownloadJob)
class DownloadJobAdmin(admin.ModelAdmin):
    list_display = ("title", "artist", "status", "progress", "created_at")
    list_filter = ("status",)


admin.site.register(Movies)
