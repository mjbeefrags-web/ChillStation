from django.shortcuts import render, get_object_or_404
from .models import Album

def home(request):
    albums = Album.objects.all().order_by("-created_at")
    return render(request, "radio/index.html", {"albums": albums})

def album_detail(request, pk):
    album = get_object_or_404(Album.objects.prefetch_related("tracks"), pk=pk)
    return render(request, "radio/album_detail.html", {"album": album})

