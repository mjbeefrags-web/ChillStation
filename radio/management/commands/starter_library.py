"""Download the starter albums now, from the terminal.

    python manage.py starter_library          # queue and wait, with progress
    python manage.py starter_library --force  # even if the library has songs
"""
import time

from django.core.management.base import BaseCommand

from radio import starter
from radio.models import DownloadJob


class Command(BaseCommand):
    help = "Download ASTROWORLD, Rodeo and Birds In The Trap Sing McKnight into the library."

    def add_arguments(self, parser):
        parser.add_argument("--force", action="store_true", help="Run even if the library isn't empty.")

    def handle(self, *args, force=False, **options):
        if not force and not starter.needs_seed():
            self.stdout.write("Your library already has songs or downloads. Use --force to add the starter albums anyway.")
            return
        started = time.time()
        count = starter.seed()
        if not count:
            self.stderr.write("Couldn't reach Apple Music to look up the albums. Check your connection.")
            return
        self.stdout.write(f"Queued {count} songs. Downloading two at a time...")
        ids = list(DownloadJob.objects.order_by("-id").values_list("id", flat=True)[:count])
        while True:
            jobs = DownloadJob.objects.filter(id__in=ids)
            done = jobs.filter(status=DownloadJob.DONE).count()
            failed = jobs.filter(status=DownloadJob.ERROR).count()
            self.stdout.write(f"\r  {done} of {count} ready, {failed} failed", ending="")
            self.stdout.flush()
            if done + failed >= count:
                break
            time.sleep(2)
        minutes = (time.time() - started) / 60
        self.stdout.write(f"\nFinished in {minutes:.1f} min.")
