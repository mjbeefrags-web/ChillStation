import json
import shutil
import tempfile
from unittest import mock

from django.core.files.base import ContentFile
from django.test import TestCase, override_settings

from . import catalog, downloader, starter
from .models import Album, DownloadJob, Playlist, PlaylistItem, Track
from .templatetags.chill import mmss, runtime

TMP_MEDIA = tempfile.mkdtemp(prefix="chill-test-media-")


@override_settings(MEDIA_ROOT=TMP_MEDIA, CHILL_STARTER=False)
class LibraryTestBase(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP_MEDIA, ignore_errors=True)

    def setUp(self):
        self.album = Album.objects.create(name="ASTROWORLD", artist="Travis Scott", year=2018)
        self.track = Track(album=self.album, title="SICKO MODE", artist="Travis Scott", duration=312.8, order=1)
        self.track.file.save("sicko.mp3", ContentFile(b"ID3fake"), save=True)
        self.bare = Album.objects.create(name="No Cover")

    def post(self, url, body=None):
        return self.client.post(url, json.dumps(body or {}), content_type="application/json")


class PageTests(LibraryTestBase):
    def test_pages_render(self):
        playlist = Playlist.objects.create(name="Night drive")
        PlaylistItem.objects.create(playlist=playlist, track=self.track, position=1)
        urls = ["/", "/search/", "/search/?q=sicko", "/library/", "/liked/", "/downloads/",
                f"/album/{self.album.pk}/", f"/album/{self.bare.pk}/", f"/playlist/{playlist.pk}/"]
        for url in urls:
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 200)
                self.assertContains(response, 'id="view"')

    def test_album_page_lists_tracks_with_duration(self):
        response = self.client.get(f"/album/{self.album.pk}/")
        self.assertContains(response, "SICKO MODE")
        self.assertContains(response, "5:13")
        self.assertContains(response, 'data-src="/media/tracks/')

    def test_local_search_matches_artist(self):
        response = self.client.get("/search/?q=travis")
        self.assertContains(response, "In your library")
        self.assertContains(response, "SICKO MODE")

    def test_catalog_album_page(self):
        album = {"key": "itunes:1", "source": "apple", "title": "ASTROWORLD", "artist": "Travis Scott",
                 "artwork": "", "artwork_small": "", "track_count": 1, "year": 2018,
                 "tracks": [{"key": "itunes:9", "title": "STARGAZING", "artist": "Travis Scott",
                             "duration": 270.0}]}
        with mock.patch.object(catalog, "album_details", return_value=album):
            response = self.client.get("/catalog/album/itunes:1/")
        self.assertContains(response, "Download album")
        self.assertContains(response, "STARGAZING")


class LibraryApiTests(LibraryTestBase):
    def test_like_toggles(self):
        data = self.post(f"/api/tracks/{self.track.pk}/like").json()
        self.assertTrue(data["liked"])
        self.assertEqual(data["count"], 1)
        data = self.post(f"/api/tracks/{self.track.pk}/like", {"liked": False}).json()
        self.assertFalse(data["liked"])

    def test_played_counts_and_backfills_duration(self):
        self.track.duration = None
        self.track.save()
        self.post(f"/api/tracks/{self.track.pk}/played", {"duration": 200.5})
        self.track.refresh_from_db()
        self.assertEqual(self.track.play_count, 1)
        self.assertEqual(self.track.duration, 200.5)
        self.assertIsNotNone(self.track.last_played)

    def test_playlist_lifecycle(self):
        created = self.post("/api/playlists/new", {"name": "Late", "tracks": [self.track.pk]}).json()
        pid = created["id"]
        self.assertEqual(Playlist.objects.get(pk=pid).items.count(), 1)

        added = self.post(f"/api/playlists/{pid}/add", {"tracks": [self.track.pk]}).json()
        self.assertEqual(added["added"], 0)  # no duplicates

        other = Track.objects.create(album=self.album, title="STOP TRYING TO BE GOD", order=2)
        self.post(f"/api/playlists/{pid}/add", {"tracks": [other.pk]})
        self.post(f"/api/playlists/{pid}/reorder", {"tracks": [other.pk, self.track.pk]})
        order = list(Playlist.objects.get(pk=pid).items.values_list("track_id", flat=True))
        self.assertEqual(order, [other.pk, self.track.pk])

        self.post(f"/api/playlists/{pid}/update", {"name": "Later", "description": "after 2am"})
        self.assertEqual(Playlist.objects.get(pk=pid).name, "Later")

        self.post(f"/api/playlists/{pid}/remove", {"track": other.pk})
        self.assertEqual(Playlist.objects.get(pk=pid).items.count(), 1)

        self.post(f"/api/playlists/{pid}/delete")
        self.assertFalse(Playlist.objects.filter(pk=pid).exists())
        self.assertTrue(Track.objects.filter(pk=other.pk).exists())

    def test_post_requires_csrf(self):
        from django.test import Client
        strict = Client(enforce_csrf_checks=True)
        response = strict.post(f"/api/tracks/{self.track.pk}/like", "{}", content_type="application/json")
        self.assertEqual(response.status_code, 403)


class CatalogApiTests(LibraryTestBase):
    def test_search_marks_owned_songs(self):
        self.track.external_id = "itunes:42"
        self.track.save()
        result = {"songs": [{"key": "itunes:42", "title": "SICKO MODE"}, {"key": "deezer:1", "title": "X"}],
                  "albums": []}
        with mock.patch.object(catalog, "search", return_value=result):
            data = self.client.get("/api/catalog/search?q=sicko").json()
        self.assertTrue(data["songs"][0]["owned"])
        self.assertFalse(data["songs"][1]["owned"])

    def test_catalog_failure_is_reported(self):
        with mock.patch.object(catalog, "search", side_effect=catalog.CatalogError("down")):
            response = self.client.get("/api/catalog/search?q=x")
        self.assertEqual(response.status_code, 502)

    def test_link_resolution_dispatch(self):
        with mock.patch.object(catalog, "spotify_link", return_value={"type": "playlist", "tracks": []}) as spotify:
            catalog.resolve_link("https://open.spotify.com/intl-de/playlist/abc123?si=x")
        spotify.assert_called_once_with("playlist", "abc123")
        with mock.patch.object(catalog, "apple_track", return_value={}) as apple:
            catalog.resolve_link("https://music.apple.com/us/album/astroworld/1421241217?i=1421241853")
        apple.assert_called_once_with("1421241853")
        self.assertEqual(catalog.resolve_link("https://youtu.be/abc")["type"], "youtube")
        with self.assertRaises(catalog.CatalogError):
            catalog.resolve_link("https://example.com/song")


class DownloadApiTests(LibraryTestBase):
    def test_creates_jobs_and_playlist(self):
        song = {"key": "itunes:7", "title": "STARGAZING", "artist": "Travis Scott", "album": "ASTROWORLD",
                "duration": "270.5", "track_number": 1, "artwork": "javascript:alert(1)"}
        with mock.patch.object(downloader, "enqueue") as enqueue:
            data = self.post("/api/downloads/new", {"songs": [song], "newPlaylist": "Road trip", "variant": "8d"}).json()
        self.assertEqual(enqueue.call_count, 1)
        job = DownloadJob.objects.get(pk=data["jobs"][0]["id"])
        self.assertEqual(job.variant, "8d")
        self.assertEqual(job.duration, 270.5)
        self.assertEqual(job.artwork_url, "")  # only http(s) artwork is kept
        self.assertEqual(job.playlist.name, "Road trip")

    def test_rejects_non_youtube_links(self):
        response = self.post("/api/downloads/new", {"url": "https://example.com/a.mp3"})
        self.assertEqual(response.status_code, 400)

    def test_existing_song_is_not_downloaded_again(self):
        self.track.external_id = "itunes:42"
        self.track.save()
        playlist = Playlist.objects.create(name="Mix")
        job = DownloadJob.objects.create(title="SICKO MODE", artist="Travis Scott", external_id="itunes:42",
                                         playlist=playlist)
        with mock.patch.object(downloader, "_find_on_youtube") as search:
            downloader._run(job.pk)
        search.assert_not_called()
        job.refresh_from_db()
        self.assertEqual(job.status, DownloadJob.DONE)
        self.assertEqual(job.track, self.track)
        self.assertTrue(playlist.items.filter(track=self.track).exists())

    def test_full_pipeline_files_track_into_album(self):
        job = DownloadJob.objects.create(title="STARGAZING", artist="Travis Scott", album_name="ASTROWORLD",
                                         album_artist="Travis Scott", duration=270, track_number=1,
                                         external_id="itunes:7")

        def fake_download(job_, url, workdir):
            path = workdir / "abc.m4a"
            path.write_bytes(b"fake audio")
            return {"duration": 271}, path

        found = {"url": "https://www.youtube.com/watch?v=abc", "title": "STARGAZING (Audio)", "channel": "x"}
        with mock.patch.object(downloader, "_find_on_youtube", return_value=found), \
                mock.patch.object(downloader, "_download_audio", side_effect=fake_download):
            downloader._run(job.pk)
        job.refresh_from_db()
        self.assertEqual(job.status, DownloadJob.DONE, job.message)
        self.assertEqual(job.track.album, self.album)  # matched the existing album by name + artist
        self.assertEqual(job.track.source, Track.SOURCE_YOUTUBE)
        self.assertFalse(job.track.is_8d)
        self.assertTrue(job.track.file.name.endswith(".m4a"))

    def test_failures_are_recorded(self):
        job = DownloadJob.objects.create(title="Nope", artist="Nobody", album_name="X")
        with mock.patch.object(downloader, "_find_on_youtube", side_effect=downloader.DownloadError("No match")):
            downloader._run(job.pk)
        job.refresh_from_db()
        self.assertEqual(job.status, DownloadJob.ERROR)
        self.assertEqual(job.message, "No match")


class MatchScoringTests(TestCase):
    def job(self, **kw):
        defaults = dict(title="SICKO MODE", artist="Travis Scott", duration=312, variant="original")
        defaults.update(kw)
        return DownloadJob(**defaults)

    def test_prefers_studio_audio_over_variants(self):
        job = self.job()
        topic = {"title": "SICKO MODE", "channel": "Travis Scott - Topic", "duration": 313}
        live = {"title": "Travis Scott - SICKO MODE (Live at Rolling Loud)", "channel": "Fan", "duration": 330}
        slowed = {"title": "Travis Scott - SICKO MODE (slowed + reverb)", "channel": "x", "duration": 360}
        self.assertGreater(downloader._score(topic, job), downloader._score(live, job))
        self.assertGreater(downloader._score(topic, job), downloader._score(slowed, job))

    def test_8d_variant_prefers_8d_upload(self):
        job = self.job(variant="8d")
        plain = {"title": "SICKO MODE", "channel": "Travis Scott - Topic", "duration": 313}
        eight = {"title": "Travis Scott - SICKO MODE (8D AUDIO)", "channel": "8D Tunes", "duration": 315}
        self.assertGreater(downloader._score(eight, job), downloader._score(plain, job))


class FilterTests(TestCase):
    def test_mmss(self):
        self.assertEqual(mmss(312.8), "5:13")
        self.assertEqual(mmss(3725), "1:02:05")
        self.assertEqual(mmss(None), "")

    def test_runtime(self):
        self.assertEqual(runtime(2820), "47 min")
        self.assertEqual(runtime(4320), "1 hr 12 min")


@override_settings(MEDIA_ROOT=TMP_MEDIA, CHILL_STARTER=True)
class StarterTests(TestCase):
    ALBUM = {"key": "itunes:1421658111", "title": "ASTROWORLD", "artist": "Travis Scott", "tracks": [
        {"key": "itunes:1", "title": "STARGAZING", "artist": "Travis Scott", "album": "ASTROWORLD",
         "album_artist": "Travis Scott", "album_id": "itunes:1421658111", "duration": 270.7, "track_number": 1},
        {"key": "itunes:3", "title": "SICKO MODE", "artist": "Travis Scott", "album": "ASTROWORLD",
         "album_artist": "Travis Scott", "album_id": "itunes:1421658111", "duration": 312.8, "track_number": 3},
    ]}

    def setUp(self):
        starter._started = False

    def test_seed_queues_every_song_of_every_album(self):
        with mock.patch.object(catalog, "album_details", return_value=self.ALBUM), \
                mock.patch.object(downloader, "enqueue") as enqueue:
            created = starter.seed()
        self.assertEqual(created, 2 * len(starter.STARTER_ALBUMS))
        self.assertEqual(enqueue.call_count, created)
        job = DownloadJob.objects.filter(external_id="itunes:3").first()
        self.assertEqual((job.track_number, job.album_name), (3, "ASTROWORLD"))

    def test_only_empty_installs_are_seeded(self):
        self.assertTrue(starter.needs_seed())
        album = Album.objects.create(name="Mine")
        Track.objects.create(album=album, title="Already here")
        self.assertFalse(starter.needs_seed())

    @override_settings(CHILL_STARTER=False)
    def test_can_be_turned_off(self):
        self.assertFalse(starter.needs_seed())
        self.assertFalse(starter.ensure_seeded())

    def test_home_starts_seeding_once_and_shows_progress(self):
        with mock.patch("radio.starter.threading.Thread") as thread:
            self.client.get("/")
            self.client.get("/")
        self.assertEqual(thread.call_count, 1)
        response = self.client.get("/")
        self.assertContains(response, "Setting up your starter library")
        self.assertContains(response, "Looking up the albums")

    def test_banner_counts_finished_songs(self):
        for status in (DownloadJob.DONE, DownloadJob.DOWNLOADING, DownloadJob.QUEUED):
            DownloadJob.objects.create(title=status, album_external_id="itunes:1456179762", status=status)
        info = starter.progress()
        self.assertEqual((info["done"], info["total"], info["active"]), (1, 3, 2))


class RecoveryTests(TestCase):
    def test_only_jobs_from_before_the_restart_are_marked_failed(self):
        from datetime import timedelta
        from django.utils import timezone
        old = DownloadJob.objects.create(title="old", status=DownloadJob.DOWNLOADING)
        DownloadJob.objects.filter(pk=old.pk).update(updated_at=downloader._process_started - timedelta(minutes=5))
        new = DownloadJob.objects.create(title="new", status=DownloadJob.QUEUED)
        downloader._recovered = False
        downloader.recover_stale_jobs()
        old.refresh_from_db(); new.refresh_from_db()
        self.assertEqual(old.status, DownloadJob.ERROR)
        self.assertEqual(new.status, DownloadJob.QUEUED)
