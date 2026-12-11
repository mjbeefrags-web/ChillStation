import json

import requests
from django.db.models import Count, Max, Q
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_POST

from . import catalog, downloader, starter
from .models import Album, DownloadJob, Playlist, PlaylistItem, Track


# ------------------------------------------------------------------ helpers

def _tracks():
    return Track.objects.select_related("album").exclude(file="").exclude(file__isnull=True)


def track_json(track):
    album = track.album
    return {
        "id": track.pk,
        "title": track.title,
        "artist": track.display_artist,
        "album": album.name,
        "albumUrl": reverse("radio:album_detail", args=[album.pk]),
        "src": track.file.url if track.file else "",
        "art": album.cover.url if album.cover else "",
        "duration": track.duration,
        "liked": track.liked,
        "is8d": track.is_8d,
    }


def job_json(job):
    return {
        "id": job.pk,
        "title": job.title,
        "artist": job.artist,
        "album": job.album_name,
        "artwork": job.artwork_url,
        "key": job.external_id,
        "variant": job.variant,
        "playlist": job.playlist.name if job.playlist_id else "",
        "status": job.status,
        "active": job.status in DownloadJob.ACTIVE,
        "progress": round(job.progress, 3),
        "message": job.message,
        "matched": job.matched_title,
        "matchedUrl": job.matched_url,
        "track": track_json(job.track) if job.track_id else None,
        "created": job.created_at.isoformat(),
    }


def _body(request):
    try:
        return json.loads(request.body or b"{}")
    except ValueError:
        return {}


def _error(message, status=400):
    return JsonResponse({"error": message}, status=status)


def _library_keys():
    """External ids already downloaded, so catalog results can show 'In library'."""
    return set(Track.objects.exclude(external_id="").values_list("external_id", flat=True))


def _total_seconds(tracks):
    return sum(t.duration or 0 for t in tracks)


# -------------------------------------------------------------------- pages

def home(request):
    starter.ensure_seeded()
    tracks = _tracks()
    context = {
        "recent": tracks.filter(last_played__isnull=False).order_by("-last_played")[:8],
        "fresh": tracks.filter(source=Track.SOURCE_YOUTUBE).order_by("-created_at")[:6],
        "most_played": tracks.filter(play_count__gt=0).order_by("-play_count")[:6],
        "albums": Album.objects.annotate(n=Count("tracks")).filter(n__gt=0).order_by("-created_at"),
        "playlists": Playlist.objects.annotate(n=Count("items"))[:8],
        "liked_count": tracks.filter(liked=True).count(),
        "track_count": tracks.count(),
    }
    context["starter"] = starter.progress()
    return render(request, "radio/index.html", context)


def search(request):
    query = request.GET.get("q", "").strip()
    context = {"query": query, "is_link": query.startswith(("http://", "https://"))}
    if query and not context["is_link"]:
        words = Q()
        for word in query.split():
            words &= (Q(title__icontains=word) | Q(artist__icontains=word)
                      | Q(album__name__icontains=word) | Q(album__artist__icontains=word))
        context["songs"] = _tracks().filter(words)[:12]
        context["albums"] = Album.objects.filter(
            Q(name__icontains=query) | Q(artist__icontains=query)).annotate(n=Count("tracks"))[:8]
        context["playlists"] = Playlist.objects.filter(name__icontains=query).annotate(n=Count("items"))[:8]
    return render(request, "radio/search.html", context)


def library(request):
    context = {
        "albums": Album.objects.annotate(n=Count("tracks")).order_by("name"),
        "playlists": Playlist.objects.annotate(n=Count("items")),
        "liked_count": _tracks().filter(liked=True).count(),
        "songs": _tracks().order_by("title"),
    }
    return render(request, "radio/library.html", context)


def album_detail(request, pk):
    album = get_object_or_404(Album, pk=pk)
    tracks = list(album.tracks.select_related("album").all())
    more = Album.objects.filter(artist__iexact=album.artist).exclude(pk=album.pk) if album.artist else []
    return render(request, "radio/album_detail.html", {
        "album": album, "tracks": tracks, "total": _total_seconds(tracks), "more": more,
    })


def playlist_detail(request, pk):
    playlist = get_object_or_404(Playlist, pk=pk)
    items = list(playlist.items.select_related("track__album"))
    tracks = [i.track for i in items]
    return render(request, "radio/playlist_detail.html", {
        "playlist": playlist, "tracks": tracks, "total": _total_seconds(tracks),
        "covers": playlist.cover_tracks(),
    })


def liked(request):
    tracks = list(_tracks().filter(liked=True).order_by("-liked_at"))
    return render(request, "radio/liked.html", {"tracks": tracks, "total": _total_seconds(tracks)})


def downloads(request):
    downloader.recover_stale_jobs()
    return render(request, "radio/downloads.html", {
        "jobs": DownloadJob.objects.select_related("track__album", "playlist")[:60],
    })


def catalog_album(request, key):
    try:
        album = catalog.album_details(key)
    except catalog.CatalogError as exc:
        raise Http404(str(exc))
    owned = _library_keys()
    for track in album["tracks"]:
        track["owned"] = track["key"] in owned
    album["total"] = sum(t["duration"] or 0 for t in album["tracks"])
    return render(request, "radio/catalog_album.html", {
        "c": album, "tracks_json": album["tracks"],
    })


# ---------------------------------------------------------------- catalog API

@require_GET
def api_catalog_search(request):
    query = request.GET.get("q", "").strip()
    if not query:
        return _error("Type a song, artist or album.")
    try:
        if query.startswith(("http://", "https://")):
            result = catalog.resolve_link(query)
            if result["type"] == "youtube":
                return JsonResponse({"link": result, "songs": [], "albums": []})
            owned = _library_keys()
            for song in result["tracks"]:
                song["owned"] = song["key"] in owned
            return JsonResponse({"link": result, "songs": result["tracks"], "albums": []})
        result = catalog.search(query)
    except catalog.CatalogError as exc:
        return _error(str(exc), status=502)
    owned = _library_keys()
    for song in result["songs"]:
        song["owned"] = song["key"] in owned
    return JsonResponse(result)


@require_GET
def api_lyrics(request, pk):
    track = get_object_or_404(Track.objects.select_related("album"), pk=pk)
    params = {"track_name": track.title, "artist_name": track.display_artist}
    if track.album and not track.album.name.endswith(("(Single)", "downloads")):
        params["album_name"] = track.album.name
    if track.duration:
        params["duration"] = round(track.duration)
    try:
        response = requests.get("https://lrclib.net/api/get", params=params,
                                headers=catalog.UA, timeout=8)
        if response.status_code == 404:
            response = requests.get("https://lrclib.net/api/search",
                                    params={"track_name": track.title,
                                            "artist_name": track.display_artist},
                                    headers=catalog.UA, timeout=8)
            hits = response.json() if response.ok else []
            data = hits[0] if hits else {}
        else:
            data = response.json() if response.ok else {}
    except (requests.RequestException, ValueError):
        return _error("Lyrics service didn't respond.", status=502)
    return JsonResponse({
        "synced": data.get("syncedLyrics") or "",
        "plain": data.get("plainLyrics") or "",
        "instrumental": bool(data.get("instrumental")),
    })


# --------------------------------------------------------------- download API

@require_POST
def api_download(request):
    data = _body(request)
    playlist = None
    if data.get("playlist"):
        playlist = Playlist.objects.filter(pk=data["playlist"]).first()
    elif data.get("newPlaylist"):
        playlist = Playlist.objects.create(name=str(data["newPlaylist"])[:120] or "New playlist")
    variant = "8d" if data.get("variant") == "8d" else "original"

    jobs = []
    if data.get("url"):
        url = str(data["url"]).strip()
        if not catalog.is_youtube_url(url):
            return _error("Only YouTube links can be downloaded directly.")
        jobs.append(DownloadJob(title="", direct_url=url[:500], playlist=playlist, variant=variant))
    else:
        songs = data.get("songs") or []
        if not isinstance(songs, list) or not songs:
            return _error("Pick at least one song to download.")
        for raw in songs[:200]:
            job = downloader.job_from_song(raw, playlist=playlist, variant=variant)
            if job.title:
                jobs.append(job)
    if not jobs:
        return _error("Pick at least one song to download.")

    downloader.recover_stale_jobs()
    created = []
    for job in jobs:
        job.save()
        downloader.enqueue(job)
        created.append(job_json(job))
    return JsonResponse({"jobs": created, "playlist": playlist and {
        "id": playlist.pk, "name": playlist.name,
        "url": reverse("radio:playlist_detail", args=[playlist.pk])}})


@require_GET
def api_downloads(request):
    downloader.recover_stale_jobs()
    ids = [int(i) for i in request.GET.get("ids", "").split(",") if i.isdigit()]
    jobs = DownloadJob.objects.select_related("track__album", "playlist")
    if ids:
        jobs = jobs.filter(pk__in=ids)
    else:
        jobs = jobs[:60]
    jobs = list(jobs)
    return JsonResponse({
        "jobs": [job_json(j) for j in jobs],
        "active": DownloadJob.objects.filter(status__in=DownloadJob.ACTIVE).count(),
    })


@require_POST
def api_download_retry(request, pk):
    job = get_object_or_404(DownloadJob, pk=pk)
    if job.status in DownloadJob.ACTIVE:
        return JsonResponse({"job": job_json(job)})
    job.status, job.progress, job.message = DownloadJob.QUEUED, 0, "Waiting to start"
    job.save()
    downloader.enqueue(job)
    return JsonResponse({"job": job_json(job)})


@require_POST
def api_downloads_clear(request):
    DownloadJob.objects.exclude(status__in=DownloadJob.ACTIVE).delete()
    return JsonResponse({"ok": True})


# ---------------------------------------------------------------- library API

@require_POST
def api_like(request, pk):
    track = get_object_or_404(Track, pk=pk)
    data = _body(request)
    track.liked = bool(data["liked"]) if "liked" in data else not track.liked
    track.liked_at = timezone.now() if track.liked else None
    track.save(update_fields=["liked", "liked_at"])
    return JsonResponse({"liked": track.liked, "count": Track.objects.filter(liked=True).count()})


@require_POST
def api_played(request, pk):
    track = get_object_or_404(Track, pk=pk)
    data = _body(request)
    fields = ["play_count", "last_played"]
    track.play_count += 1
    track.last_played = timezone.now()
    # Older uploads have no stored length; the browser reports it once it loads the file.
    if not track.duration and isinstance(data.get("duration"), (int, float)) and data["duration"] > 0:
        track.duration = float(data["duration"])
        fields.append("duration")
    track.save(update_fields=fields)
    return JsonResponse({"ok": True})


@require_GET
def api_tracks(request):
    ids = [int(i) for i in request.GET.get("ids", "").split(",") if i.isdigit()]
    tracks = {t.pk: t for t in _tracks().filter(pk__in=ids)}
    return JsonResponse({"tracks": [track_json(tracks[i]) for i in ids if i in tracks]})


@require_GET
def api_playlists(request):
    playlists = Playlist.objects.annotate(n=Count("items"))
    return JsonResponse({"playlists": [
        {"id": p.pk, "name": p.name, "count": p.n,
         "url": reverse("radio:playlist_detail", args=[p.pk])} for p in playlists]})


@require_POST
def api_playlist_create(request):
    data = _body(request)
    name = str(data.get("name") or "").strip()[:120] or "New playlist"
    playlist = Playlist.objects.create(name=name, description=str(data.get("description") or "")[:300])
    track_ids = [int(i) for i in data.get("tracks") or [] if str(i).isdigit()]
    for position, track in enumerate(Track.objects.filter(pk__in=track_ids), start=1):
        PlaylistItem.objects.create(playlist=playlist, track=track, position=position)
    return JsonResponse({"id": playlist.pk, "name": playlist.name,
                         "url": reverse("radio:playlist_detail", args=[playlist.pk])})


@require_POST
def api_playlist_update(request, pk):
    playlist = get_object_or_404(Playlist, pk=pk)
    data = _body(request)
    if "name" in data:
        playlist.name = str(data["name"]).strip()[:120] or playlist.name
    if "description" in data:
        playlist.description = str(data["description"]).strip()[:300]
    playlist.save()
    return JsonResponse({"id": playlist.pk, "name": playlist.name, "description": playlist.description})


@require_POST
def api_playlist_delete(request, pk):
    get_object_or_404(Playlist, pk=pk).delete()
    return JsonResponse({"ok": True, "redirect": reverse("radio:library")})


@require_POST
def api_playlist_add(request, pk):
    playlist = get_object_or_404(Playlist, pk=pk)
    data = _body(request)
    ids = [int(i) for i in data.get("tracks") or [] if str(i).isdigit()]
    present = set(playlist.items.values_list("track_id", flat=True))
    position = playlist.items.aggregate(m=Max("position"))["m"] or 0
    added = 0
    tracks = {t.pk: t for t in Track.objects.filter(pk__in=ids)}
    for track_id in ids:
        if track_id in tracks and track_id not in present:
            position += 1
            added += 1
            present.add(track_id)
            PlaylistItem.objects.create(playlist=playlist, track=tracks[track_id], position=position)
    playlist.save(update_fields=["updated_at"])
    return JsonResponse({"added": added, "skipped": len(ids) - added, "name": playlist.name})


@require_POST
def api_playlist_remove(request, pk):
    playlist = get_object_or_404(Playlist, pk=pk)
    track_id = _body(request).get("track")
    playlist.items.filter(track_id=track_id).delete()
    playlist.save(update_fields=["updated_at"])
    return JsonResponse({"ok": True})


@require_POST
def api_playlist_reorder(request, pk):
    playlist = get_object_or_404(Playlist, pk=pk)
    order = [int(i) for i in _body(request).get("tracks") or [] if str(i).isdigit()]
    items = {i.track_id: i for i in playlist.items.all()}
    for position, track_id in enumerate(order, start=1):
        if track_id in items:
            items[track_id].position = position
    PlaylistItem.objects.bulk_update(items.values(), ["position"])
    return JsonResponse({"ok": True})
