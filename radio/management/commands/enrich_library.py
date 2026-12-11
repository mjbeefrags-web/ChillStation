"""Fill in what older uploads are missing: song lengths and album artist/year.

    python manage.py enrich_library
"""
from django.core.management.base import BaseCommand

from radio import catalog
from radio.models import Album, Track


class Command(BaseCommand):
    help = "Read song lengths from audio files and look up album artists on Apple Music."

    def handle(self, *args, **options):
        import mutagen

        measured = 0
        for track in Track.objects.filter(duration__isnull=True).exclude(file=""):
            try:
                audio = mutagen.File(track.file.path)
            except Exception:
                audio = None
            if audio is not None and getattr(audio.info, "length", None):
                track.duration = audio.info.length
                track.save(update_fields=["duration"])
                measured += 1
        self.stdout.write(f"Measured {measured} songs.")

        for album in Album.objects.filter(artist=""):
            if album.name.lower() == "liked songs":
                continue
            try:
                hits = catalog.apple_album_search(album.name, limit=10)
            except catalog.CatalogError as exc:
                self.stdout.write(f"  {album.name}: lookup failed ({exc})")
                continue
            want = catalog._norm(album.name).replace(" ", "")
            match = next((h for h in hits if catalog._norm(h["title"]).replace(" ", "") == want), None)
            if not match:
                self.stdout.write(f"  {album.name}: no confident match, left as is")
                continue
            album.artist = match["artist"]
            album.year = album.year or match["year"]
            album.save(update_fields=["artist", "year"])
            album.tracks.filter(artist="").update(artist=match["artist"])
            self.stdout.write(f"  {album.name}: {match['artist']} ({match['year']})")
