from django.db.models import Count

from .models import Album, DownloadJob, Playlist, Track


def library(request):
    """Sidebar contents, available on every page."""
    if request.path.startswith("/admin/"):
        return {}
    return {
        "library_albums": Album.objects.annotate(track_count=Count("tracks"))
                                       .filter(track_count__gt=0).order_by("-created_at"),
        "library_playlists": Playlist.objects.annotate(track_count=Count("items")),
        "library_liked": Track.objects.filter(liked=True).count(),
        "library_active_downloads": DownloadJob.objects.filter(status__in=DownloadJob.ACTIVE).count(),
    }
