from django.db import migrations
from django.utils import timezone


def mark_liked(apps, schema_editor):
    """Songs filed under the old 'Liked songs' album become real likes."""
    Track = apps.get_model("radio", "Track")
    Track.objects.filter(album__name__iexact="liked songs").update(liked=True, liked_at=timezone.now())


class Migration(migrations.Migration):
    dependencies = [("radio", "0004_playlist_album_artist_album_external_id_album_year_and_more")]
    operations = [migrations.RunPython(mark_liked, migrations.RunPython.noop)]
