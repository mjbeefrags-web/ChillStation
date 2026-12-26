import time
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient
from sqlalchemy import select

from chillstation.models import DownloadJob, Track
from chillstation.services import catalog, downloader, starter

from .conftest import make_wav, remote_client


def wait_for(predicate, timeout=5.0):
    end = time.time() + timeout
    while time.time() < end:
        if predicate():
            return True
        time.sleep(0.05)
    return False


# ------------------------------------------------------------------ system & security

def test_health_is_public(app):
    with remote_client(app) as c:
        assert c.get("/api/v1/health").json()["ok"] is True


def test_this_computer_is_trusted(client):
    info = client.get("/api/v1/system").json()
    assert info["access"] == "local"
    assert info["media_dir"]


def test_other_devices_must_pair(app, client):
    with remote_client(app) as phone:
        assert phone.get("/api/v1/home").status_code == 401


def test_dns_rebinding_is_refused(app, client):
    with mock.patch("chillstation.security.host_name", return_value="evil.example"):
        assert client.get("/api/v1/home").status_code == 401


def test_cross_site_requests_are_refused(client):
    assert client.get("/api/v1/home", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403


def test_pairing_a_phone(app, client):
    pairing = client.post("/api/v1/devices/pairing").json()
    assert len(pairing["code"]) == 9
    with remote_client(app) as phone:
        response = phone.get(f"/pair?code={pairing['code']}", follow_redirects=False)
        assert response.status_code == 303
        assert "chill_device" in response.headers["set-cookie"]
        assert phone.get("/api/v1/system").json()["access"] == "device"
        assert phone.get("/api/v1/system").json()["media_dir"] is None
        # codes work once
        assert phone.get(f"/pair?code={pairing['code']}").status_code == 400
        # and paired devices can't reach this computer's disk
        assert phone.get("/api/v1/library/folders").status_code == 403
    assert len(client.get("/api/v1/devices").json()) == 1


def test_password_login(app, client):
    with remote_client(app) as laptop:
        assert laptop.post("/api/v1/auth/login", json={"password": "nope"}).status_code == 401
        assert laptop.post("/api/v1/auth/login", json={"password": "open sesame"}).status_code == 200
        assert laptop.get("/api/v1/home").status_code == 200


def test_forms_cant_post_without_json(client, library):
    response = client.put("/api/v1/tracks/1/like", content="liked=true",
                          headers={"Content-Type": "text/plain"})
    assert response.status_code == 422


# ------------------------------------------------------------------ library & media

def test_home_and_library(client, library):
    home = client.get("/api/v1/home").json()
    assert home["track_count"] == 3
    assert [a["title"] for a in home["albums"]] == ["Rodeo", "ASTROWORLD"]
    lib = client.get("/api/v1/library").json()
    assert [s["title"] for s in lib["songs"]] == ["Antidote", "SICKO MODE", "STARGAZING"]


def test_album_detail_orders_by_track_number(client, library):
    album = client.get(f"/api/v1/albums/{library['astroworld']}").json()
    assert [t["title"] for t in album["tracks"]] == ["STARGAZING", "SICKO MODE"]
    assert [m["title"] for m in album["more"]] == ["Rodeo"]
    assert client.get("/api/v1/albums/999").status_code == 404


def test_stream_supports_range_requests(client, library):
    track = client.get("/api/v1/library").json()["songs"][0]
    whole = client.get(track["src"])
    assert whole.status_code == 200 and whole.headers["content-type"].startswith("audio/")
    part = client.get(track["src"], headers={"Range": "bytes=0-99"})
    assert part.status_code == 206
    assert len(part.content) == 100


def test_like_and_play_count(client, library):
    track_id = client.get("/api/v1/library").json()["songs"][0]["id"]
    assert client.put(f"/api/v1/tracks/{track_id}/like", json={"liked": True}).json()["liked"] is True
    assert [t["id"] for t in client.get("/api/v1/liked").json()["tracks"]] == [track_id]
    client.post(f"/api/v1/tracks/{track_id}/played")
    home = client.get("/api/v1/home").json()
    assert home["recent"][0]["id"] == track_id
    assert home["on_repeat"][0]["play_count"] == 1


def test_library_search(client, library):
    result = client.get("/api/v1/search", params={"q": "sicko travis"}).json()
    assert [s["title"] for s in result["songs"]] == ["SICKO MODE"]


def test_delete_track_removes_owned_file_and_empty_album(client, ctx, library, settings):
    songs = client.get("/api/v1/library").json()["songs"]
    antidote = next(s for s in songs if s["title"] == "Antidote")
    path = settings.media_root / "tracks" / "antidote.wav"
    assert client.delete(f"/api/v1/tracks/{antidote['id']}").status_code == 204
    assert not path.exists()
    assert client.get(f"/api/v1/albums/{library['rodeo']}").status_code == 404


def test_import_folder_in_place(client, tmp_path):
    folder = tmp_path / "My Music" / "Kid Cudi" / "Man on the Moon"
    make_wav(folder / "01 - Soundtrack 2 My Life.wav")
    make_wav(folder / "Kid Cudi - Day 'N' Nite.wav")
    (folder / "notes.txt").write_text("not music")
    result = client.post("/api/v1/library/folders", json={"path": str(tmp_path / "My Music"), "watch": False})
    assert result.json() == {"added": 2, "skipped": 0, "albums": 1}
    songs = client.get("/api/v1/library").json()["songs"]
    assert {s["title"] for s in songs} == {"Soundtrack 2 My Life", "Day 'N' Nite"}
    assert client.post("/api/v1/library/folders", json={"path": str(tmp_path / "My Music"),
                                                        "watch": False}).json()["added"] == 0


def test_upload(client, tmp_path):
    wav = make_wav(tmp_path / "Voice memo.wav")
    with open(wav, "rb") as fh:
        response = client.post("/api/v1/library/upload", files=[("files", ("Voice memo.wav", fh, "audio/wav"))])
    assert response.status_code == 200, response.text
    assert response.json()[0]["album"] == "Uploads"


# ------------------------------------------------------------------ playlists

def test_playlist_lifecycle(client, library):
    ids = [s["id"] for s in client.get("/api/v1/library").json()["songs"]]
    created = client.post("/api/v1/playlists", json={"name": "Late night drive", "track_ids": ids[:2]})
    assert created.status_code == 201
    pid = created.json()["id"]
    assert created.json()["track_count"] == 2
    client.post(f"/api/v1/playlists/{pid}/tracks", json={"track_ids": [ids[2], ids[0]]})
    assert client.get(f"/api/v1/playlists/{pid}").json()["track_count"] == 3  # no duplicates
    order = list(reversed([t["id"] for t in client.get(f"/api/v1/playlists/{pid}").json()["tracks"]]))
    assert [t["id"] for t in client.put(f"/api/v1/playlists/{pid}/order", json={"track_ids": order})
            .json()["tracks"]] == order
    assert client.put(f"/api/v1/playlists/{pid}/order", json={"track_ids": order[:1]}).status_code == 409
    assert client.patch(f"/api/v1/playlists/{pid}", json={"name": "Drive"}).json()["name"] == "Drive"
    m3u = client.get(f"/api/v1/playlists/{pid}/export.m3u8").text
    assert m3u.startswith("#EXTM3U") and m3u.count("#EXTINF") == 3
    assert len(client.get(f"/api/v1/playlists/{pid}/files").json()) == 3
    client.delete(f"/api/v1/playlists/{pid}/tracks/{order[0]}")
    assert client.get(f"/api/v1/playlists/{pid}").json()["track_count"] == 2
    assert client.delete(f"/api/v1/playlists/{pid}").status_code == 204
    assert client.get(f"/api/v1/playlists/{pid}").status_code == 404


# ------------------------------------------------------------------ downloads

SONG = {"key": "itunes:9", "title": "Blinding Lights", "artist": "The Weeknd", "album": "After Hours",
        "album_artist": "The Weeknd", "album_id": "itunes:1499378108", "artwork": "https://is1.mzstatic.com/x.jpg",
        "duration": 200.0, "track_number": 9, "year": 2020}


def fake_process(settings, session, job, hooks):
    """Stands in for YouTube: writes a file and saves it like the real pipeline."""
    hooks.update(status=DownloadJob.SEARCHING, message="Finding the best match")
    job.matched_url, job.matched_title = "https://www.youtube.com/watch?v=x", "The Weeknd - Blinding Lights"
    hooks.update(status=DownloadJob.DOWNLOADING, progress=0.5)
    path = make_wav(Path(settings.data_dir) / "tmp" / f"{job.id}.wav")
    with mock.patch.object(downloader, "fetch_art", return_value=None):
        track = downloader.save_track(settings, session, job, path, {})
    downloader._file_into_playlist(session, job, track)
    job.track_id = track.id
    hooks.update(status=DownloadJob.DONE, message=f"Saved to {track.album.title}")
    return track


def test_download_into_new_playlist(client, ctx):
    events = []
    ctx.events.listeners.append(lambda kind, data: events.append((kind, data)))
    ctx.jobs.process = fake_process
    response = client.post("/api/v1/downloads", json={"songs": [SONG], "new_playlist": "Fresh"})
    assert response.status_code == 202
    job_id = response.json()["jobs"][0]["id"]
    assert wait_for(lambda: client.get("/api/v1/downloads").json()["jobs"][0]["status"] == "done")
    job = client.get("/api/v1/downloads").json()["jobs"][0]
    assert job["id"] == job_id and job["track"]["album"] == "After Hours"
    playlist = client.get(f"/api/v1/playlists/{response.json()['playlist_id']}").json()
    assert [t["title"] for t in playlist["tracks"]] == ["Blinding Lights"]
    statuses = [d["status"] for k, d in events if k == "job"]
    assert statuses[0] == "queued" and statuses[-1] == "done" and "downloading" in statuses
    assert any(k == "library" for k, _ in events)
    # the catalog now marks it as owned
    with ctx.Session() as s:
        assert s.scalar(select(Track).where(Track.external_id == "itunes:9")).duration


def test_existing_song_is_not_downloaded_twice(client, ctx, library):
    ctx.jobs.process = downloader.process
    song = {**SONG, "key": "itunes:3", "title": "SICKO MODE", "artist": "Travis Scott"}
    client.post("/api/v1/downloads", json={"songs": [song]})
    assert wait_for(lambda: client.get("/api/v1/downloads").json()["jobs"][0]["status"] == "done")
    assert client.get("/api/v1/downloads").json()["jobs"][0]["message"] == "Already in your library"


def test_failed_downloads_can_be_retried(client, ctx):
    def fail(*_):
        raise downloader.DownloadError("No match found on YouTube.")
    ctx.jobs.process = fail
    job_id = client.post("/api/v1/downloads", json={"songs": [SONG]}).json()["jobs"][0]["id"]
    assert wait_for(lambda: client.get("/api/v1/downloads").json()["jobs"][0]["status"] == "error")
    ctx.jobs.process = fake_process
    assert client.post(f"/api/v1/downloads/{job_id}/retry").status_code == 200
    assert wait_for(lambda: client.get("/api/v1/downloads").json()["jobs"][0]["status"] == "done")


def test_unfinished_downloads_resume_after_restart(ctx):
    with ctx.Session() as s:
        s.add_all([DownloadJob(title="a", status=DownloadJob.DOWNLOADING),
                   DownloadJob(title="b", status=DownloadJob.DONE)])
        s.commit()
    with mock.patch.object(ctx.jobs, "submit") as submit:
        ids = ctx.jobs.resume()
    assert len(ids) == 1 and submit.called
    with ctx.Session() as s:
        assert s.get(DownloadJob, ids[0]).status == DownloadJob.QUEUED


def test_only_youtube_links_download_directly(client):
    assert client.post("/api/v1/downloads", json={"url": "https://example.com/song.mp3"}).status_code == 400
    assert client.post("/api/v1/downloads", json={"songs": []}).status_code == 400


def test_youtube_match_scoring():
    job = DownloadJob(title="Blinding Lights", artist="The Weeknd", duration=200, variant="original")
    official = {"title": "The Weeknd - Blinding Lights (Official Audio)", "channel": "The Weeknd", "duration": 201}
    topic = {"title": "Blinding Lights", "channel": "The Weeknd - Topic", "duration": 200}
    remix = {"title": "The Weeknd - Blinding Lights (Remix)", "channel": "x", "duration": 210}
    live = {"title": "The Weeknd - Blinding Lights LIVE", "channel": "x", "duration": 330}
    scores = {k: downloader.score(v, job) for k, v in
              {"official": official, "topic": topic, "remix": remix, "live": live}.items()}
    assert min(scores["official"], scores["topic"]) > max(scores["remix"], scores["live"])
    job.variant = "8d"
    eight_d = {"title": "The Weeknd - Blinding Lights (8D AUDIO)", "channel": "8D Tunes", "duration": 205}
    assert downloader.score(eight_d, job) > downloader.score(official, job)


# ------------------------------------------------------------------ catalog

def test_catalog_search_marks_owned_songs(client, library):
    hit = {"key": "itunes:3", "title": "SICKO MODE", "artist": "Travis Scott"}
    with mock.patch.object(catalog, "search", return_value={"songs": [hit], "albums": []}):
        songs = client.get("/api/v1/catalog/search", params={"q": "sicko"}).json()["songs"]
    assert songs[0]["owned"] is True
    assert hit.get("owned") is None  # the cached original isn't modified


def test_pasted_links(client):
    with mock.patch.object(catalog, "spotify_link", return_value={
            "type": "playlist", "name": "Chill", "artist": "me", "artwork": "", "tracks": [SONG]}) as spotify:
        out = client.get("/api/v1/catalog/search",
                         params={"q": "https://open.spotify.com/intl-de/playlist/37i9dQZF1DX"}).json()
    spotify.assert_called_with("playlist", "37i9dQZF1DX")
    assert out["link"]["name"] == "Chill" and out["songs"][0]["title"] == "Blinding Lights"
    out = client.get("/api/v1/catalog/search", params={"q": "https://youtu.be/dQw4w9WgXcQ"}).json()
    assert out["link"]["type"] == "youtube"
    assert client.get("/api/v1/catalog/search", params={"q": "https://example.com/x"}).status_code == 502


# ------------------------------------------------------------------ starter

ALBUM = {"key": "itunes:1421658111", "title": "ASTROWORLD", "artist": "Travis Scott",
         "tracks": [{**SONG, "key": f"itunes:{n}", "title": f"Song {n}", "album_id": "itunes:1421658111"}
                    for n in range(3)]}


def test_starter_seeds_only_empty_installs(ctx):
    ctx.jobs.process = lambda *a: None
    with mock.patch.object(catalog, "album_details", return_value=ALBUM), \
            mock.patch.object(ctx.jobs, "submit") as submit:
        ids = ctx.seed_starter()
        assert len(ids) == 3 * len(starter.STARTER_ALBUMS) and submit.called
        assert ctx.seed_starter() == []  # history exists now
    with ctx.Session() as s:
        info = starter.progress(s)
    assert info["total"] == 9 and info["active"] == 9


def test_home_shows_starter_progress(client, ctx):
    with ctx.Session() as s:
        for status in (DownloadJob.DONE, DownloadJob.DOWNLOADING, DownloadJob.QUEUED):
            s.add(DownloadJob(title=status, album_external_id="itunes:1456179762", status=status))
        s.commit()
    info = client.get("/api/v1/home").json()["starter"]
    assert (info["done"], info["total"], info["active"]) == (1, 3, 2)


# ------------------------------------------------------------------ suggestions

def test_suggestion_board(app, client):
    with remote_client(app) as visitor:
        body = {"title": "Crossfade between songs", "body": "Like Spotify", "voter": "voter-aaaa"}
        created = visitor.post("/api/v1/suggestions", json=body, headers={"Origin": "https://site.example"})
        assert created.status_code == 201
        assert created.headers["access-control-allow-origin"] == "https://site.example"
        sid = created.json()["id"]
        # same idea from someone else counts as a vote
        again = visitor.post("/api/v1/suggestions", json={**body, "title": "crossfade  between songs",
                                                          "voter": "voter-bbbb"})
        assert again.json()["id"] == sid and again.json()["votes"] == 2
        # one vote per person
        assert visitor.post(f"/api/v1/suggestions/{sid}/vote", json={"voter": "voter-bbbb"}).json()["votes"] == 2
        listed = visitor.get("/api/v1/suggestions", params={"voter": "voter-aaaa"}).json()
        assert listed[0]["voted"] is True
        # spam trap
        assert visitor.post("/api/v1/suggestions", json={**body, "title": "Buy pills", "website": "x"}) \
            .status_code == 400
        # only the owner changes status
        assert visitor.patch(f"/api/v1/suggestions/{sid}", json={"status": "planned"}).status_code == 401
    assert client.patch(f"/api/v1/suggestions/{sid}", json={"status": "planned"}).json()["status"] == "planned"


def test_preflight_only_for_the_board(client):
    ok = client.options("/api/v1/suggestions", headers={"Origin": "https://site.example",
                                                        "Access-Control-Request-Method": "POST"})
    assert ok.headers.get("access-control-allow-origin") == "https://site.example"
    other = client.options("/api/v1/home", headers={"Origin": "https://site.example",
                                                    "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in other.headers


def test_system_reports_downloads_enabled(client):
    assert client.get("/api/v1/system").json()["downloads"] is True


def test_browse_only_station_refuses_downloads(app):
    from chillstation.app import create_app
    from chillstation.config import Settings

    settings = app.state.ctx.settings
    browse = create_app(Settings(data_dir=settings.data_dir, starter=False, workers=1, auth="local",
                                 password="open sesame", downloads=False))
    with TestClient(browse, base_url="http://127.0.0.1:8765", client=("127.0.0.1", 50000)) as c:
        assert c.get("/api/v1/system").json()["downloads"] is False
        blocked = c.post("/api/v1/downloads", json={"songs": [SONG], "new_playlist": "Nope"})
        assert blocked.status_code == 403


# ------------------------------------------------------------------ recap, portrait, shelves, import

def test_played_records_history_and_recap(client, library):
    from datetime import datetime

    from chillstation.models import Play

    first = client.get("/api/v1/library").json()["songs"][0]
    for _ in range(3):
        client.post(f"/api/v1/tracks/{first['id']}/played")

    ctx = client.app.state.ctx
    with ctx.Session() as s:
        assert s.query(Play).count() == 3

    recap = client.get("/api/v1/recap").json()
    assert recap["total_plays"] == 3
    assert recap["unique_songs"] == 1
    assert recap["top_tracks"][0]["plays"] == 3
    assert recap["year"] in recap["available_years"]
    assert recap["year"] == datetime.utcnow().year


def test_recap_empty_year_is_graceful(client, library):
    recap = client.get("/api/v1/recap?year=1999").json()
    assert recap["total_plays"] == 0
    assert recap["top_tracks"] == []


def test_portrait_waits_for_enough_songs(client):
    portrait = client.get("/api/v1/portrait").json()
    assert portrait["enough_data"] is False


def test_portrait_reads_the_library(client, library, settings):
    from chillstation.models import Track

    ctx = client.app.state.ctx
    with ctx.Session() as s:
        for i, title in enumerate(["Love In The Dark", "Midnight Dreams", "Lonely Night", "Fire Soul"]):
            make_wav(settings.media_root / "tracks" / f"n{i}.wav")
            s.add(Track(album_id=library["astroworld"], title=title, artist="Night Artist",
                        duration=200, file_path=f"tracks/n{i}.wav"))
        s.commit()
    portrait = client.get("/api/v1/portrait").json()
    assert portrait["enough_data"] is True
    assert portrait["name"]
    assert portrait["keywords"]
    assert portrait["generated_by"] == "local"


def test_shelf_lists_only_its_kind(client, library):
    from chillstation.models import Album, Track

    ctx = client.app.state.ctx
    with ctx.Session() as s:
        show = Album(title="The Joe Rogan Experience", artist="Joe Rogan", kind="podcast")
        s.add(show)
        s.flush()
        s.add(Track(album_id=show.id, title="Elon Musk", artist="Joe Rogan", kind="podcast",
                    file_path="tracks/sicko.wav"))
        s.commit()

    podcast = client.get("/api/v1/shelves/podcast").json()
    assert podcast["count"] == 1
    assert podcast["albums"][0]["kind"] == "podcast"
    # music views must not show the podcast
    songs = client.get("/api/v1/library").json()["songs"]
    assert all(t["kind"] == "music" for t in songs)
    assert client.get("/api/v1/shelves/music").status_code == 404


def test_import_preview_from_text(client):
    body = {"text": "Daft Punk - Get Lucky\n2. The Weeknd - Blinding Lights\nNas, The World Is Yours"}
    preview = client.post("/api/v1/import/preview", json=body).json()
    titles = [(t["artist"], t["title"]) for t in preview["tracks"]]
    assert ("Daft Punk", "Get Lucky") in titles
    assert ("The Weeknd", "Blinding Lights") in titles
    assert ("Nas", "The World Is Yours") in titles


def test_import_from_text_queues_into_a_playlist(client):
    body = {"text": "Daft Punk - Get Lucky\nJustice - Genesis", "name": "From my phone"}
    result = client.post("/api/v1/import", json=body)
    assert result.status_code == 202
    data = result.json()
    assert data["queued"] == 2
    playlist = client.get(f"/api/v1/playlists/{data['playlist_id']}").json()
    assert playlist["name"] == "From my phone"


def test_import_rejects_empty(client):
    assert client.post("/api/v1/import/preview", json={"text": "   "}).status_code in (400, 422)


def test_recommend_learns_from_plays(client, library, settings):
    """Playing an artist should make its songs surface in recommendations and a mix."""
    from chillstation.models import Album, Play, Track

    ctx = client.app.state.ctx
    with ctx.Session() as s:
        # A second artist the listener never plays, so taste can actually differ.
        other = Album(title="Blonde", artist="Frank Ocean", year=2016)
        s.add(other)
        s.flush()
        make_wav(settings.media_root / "tracks" / "nights.wav")
        s.add(Track(album_id=other.id, title="Nights", artist="Frank Ocean",
                    duration=307, file_path="tracks/nights.wav"))
        # Record many recent Travis Scott plays.
        travis = s.scalars(select(Track).where(Track.artist == "Travis Scott")).all()
        for _ in range(8):
            for t in travis:
                s.add(Play(track_id=t.id, seconds=t.duration or 60))
        s.commit()

    rec = client.get("/api/v1/recommend").json()
    assert rec["has_taste"] is True
    assert rec["songs"], "recommendations should not be empty"
    # The favourite artist earns a "Because you listened to" mix.
    mix_titles = [m["title"] for m in rec["mixes"]]
    assert "Travis Scott" in mix_titles
    mix = next(m for m in rec["mixes"] if m["title"] == "Travis Scott")
    assert all(t["artist"] == "Travis Scott" for t in mix["tracks"])


def _listens(ctx, settings, plan):
    """plan: (artist, title, [hours ago, ...]). Returns the track ids by title."""
    from datetime import timedelta

    from chillstation.db import utcnow
    from chillstation.models import Album, Play, Track

    ids = {}
    with ctx.Session() as s:
        for artist in dict.fromkeys(a for a, _, _ in plan):
            album = Album(title=f"{artist} LP", artist=artist, year=2020)
            s.add(album)
            s.flush()
            for a, title, hours in plan:
                if a != artist:
                    continue
                make_wav(settings.media_root / "tracks" / f"{title}.wav")
                t = Track(album_id=album.id, title=title, artist=artist, duration=200, file_path=f"tracks/{title}.wav")
                s.add(t)
                s.flush()
                ids[title] = t.id
                for h in hours:
                    s.add(Play(track_id=t.id, seconds=200, played_at=utcnow() - timedelta(hours=h)))
        s.commit()
    return ids


def test_because_you_listened_names_the_song_and_finds_what_goes_with_it(client, ctx, settings):
    ids = _listens(ctx, settings, [
        ("Ann", "a1", [1, 25, 49]), ("Ann", "a2", []), ("Ann", "a3", []), ("Ann", "a4", []),
        ("Bob", "b1", [1.2, 25.2, 49.2]),  # always in the same sitting as a1
        ("Cat", "c1", [200]), ("Cat", "c2", []),
    ])
    shelves = client.get("/api/v1/recommend").json()["because"]
    first = next(s for s in shelves if s["track"]["title"] == "a1")
    assert first["plays"] == 3
    titles = [t["title"] for t in first["songs"]]
    assert titles[0] == "b1", "what you play together comes first, whoever made it"
    assert {"a2", "a3", "a4"} <= set(titles)
    assert "a1" not in titles
    assert ids["c1"] not in [t["id"] for t in first["songs"]]


def test_because_shelves_differ_and_never_repeat_a_song(client, ctx, settings):
    _listens(ctx, settings, [(a, f"{a}{i}", [i + 1] if i < 2 else []) for a in ("Ann", "Bob", "Cat") for i in range(6)])
    shelves = client.get("/api/v1/recommend").json()["because"]
    assert len(shelves) == 3
    assert len({s["track"]["artist"] for s in shelves}) == 3, "one shelf an artist"
    songs = [t["id"] for s in shelves for t in s["songs"]]
    assert len(songs) == len(set(songs))
    assert not {s["track"]["id"] for s in shelves} & set(songs), "a song with its own shelf isn't inside another"


def test_a_song_you_have_twice_is_offered_once(client, ctx, settings):
    _listens(ctx, settings, [("Ann", "a1", [1]), ("Ann", "a2", []), ("Ann", "a2 (feat. Bob)", []),
                             ("Ann", "a3", []), ("Ann", "a4", [])])
    shelf = client.get("/api/v1/recommend").json()["because"][0]
    assert len([t for t in shelf["songs"] if t["title"].startswith("a2")]) == 1


def test_new_music_leaves_out_songs_you_got_from_another_service(client, ctx, settings, monkeypatch):
    from chillstation.services import catalog as catalog_service

    _listens(ctx, settings, [("Ann", "a1", [1]), ("Ann", "a2", [])])
    monkeypatch.setattr(catalog_service, "search", lambda term: {"songs": [
        {"key": "deezer:9", "title": "A2 (feat. Bob)", "artist": "Ann"},
        {"key": "deezer:8", "title": "a9", "artist": "Ann"}]})
    assert [s["title"] for s in client.get("/api/v1/recommend/discover").json()["songs"]] == ["a9"]


def test_because_needs_something_you_actually_played(client, library):
    assert client.get("/api/v1/recommend").json()["because"] == []


def test_because_forgets_what_you_stopped_playing(client, ctx, settings):
    _listens(ctx, settings, [("Old", f"o{i}", [24 * 90]) for i in range(5)])
    assert client.get("/api/v1/recommend").json()["because"] == []


def test_new_music_says_which_artist_it_is_because_of(client, ctx, settings, monkeypatch):
    from chillstation.services import catalog as catalog_service

    _listens(ctx, settings, [("Ann", "a1", [1, 2]), ("Bob", "b1", [3])])
    song = {"album": "LP", "duration": 200}
    monkeypatch.setattr(catalog_service, "search", lambda term: {
        "songs": [{**song, "key": f"{term}-{i}", "title": f"{term} new {i}", "artist": term} for i in range(40)]})
    groups = client.get("/api/v1/recommend/discover").json()["because"]
    assert [g["artist"] for g in groups] == ["Ann", "Bob"], "one artist can't take the whole page"
    assert all(s["artist"] == g["artist"] for g in groups for s in g["songs"])


def test_artist_page_marks_the_top_songs_you_already_have(client, library, monkeypatch):
    from chillstation.services import catalog as catalog_service

    mine = client.get(f"/api/v1/albums/{library['astroworld']}").json()["tracks"][0]
    song = {"source": "deezer", "artist": mine["artist"], "ranks": {"deezer": 1}}
    monkeypatch.setattr(catalog_service, "artist", lambda name: {
        "name": mine["artist"], "picture": "", "fans": 3, "sources": ["deezer"], "albums": [],
        "songs": [{**song, "key": "deezer:1", "title": mine["title"]},
                  {**song, "key": "deezer:2", "title": "Never Heard"}]})
    page = client.get("/api/v1/catalog/artist", params={"name": mine["artist"]}).json()
    assert page["songs"][0]["track"]["id"] == mine["id"] and page["songs"][0]["owned"] is True
    assert page["songs"][1]["track"] is None
    assert mine["id"] in [t["id"] for t in page["library"]]


def test_artist_page_still_shows_your_songs_offline(client, library, monkeypatch):
    from chillstation.services import catalog as catalog_service

    def down(name):
        raise catalog_service.CatalogError("offline")

    monkeypatch.setattr(catalog_service, "artist", down)
    page = client.get("/api/v1/catalog/artist", params={"name": "Travis Scott"}).json()
    assert page["name"] == "Travis Scott" and page["songs"] == [] and page["library"]
    assert client.get("/api/v1/catalog/artist", params={"name": "Nobody At All"}).status_code == 404


def test_recommend_next_builds_radio_from_a_seed(client, library):
    seed = client.get(f"/api/v1/albums/{library['astroworld']}").json()["tracks"][0]["id"]
    radio = client.get("/api/v1/recommend/next", params={"seed": seed, "limit": 5}).json()["tracks"]
    assert radio, "radio should return songs"
    assert seed not in [t["id"] for t in radio], "the seed should not recommend itself"


def test_recommend_is_empty_without_history(client, library):
    # No plays, no likes: we still return songs (cold start) but claim no taste.
    rec = client.get("/api/v1/recommend").json()
    assert rec["has_taste"] is False
    assert rec["mixes"] == [] or all(m["tracks"] for m in rec["mixes"])


def test_discover_without_taste_is_empty_and_offline_safe(client, library, monkeypatch):
    from chillstation.services import catalog as catalog_service

    def boom(term):
        raise catalog_service.CatalogError("offline")

    monkeypatch.setattr(catalog_service, "search", boom)
    # No taste → no terms to search → empty, and even a failing catalog must not 500.
    assert client.get("/api/v1/recommend/discover").json()["songs"] == []


def test_show_scripts_round_trip(client, ctx, tmp_path):
    wav = make_wav(tmp_path / "beat.wav", 2)
    with open(wav, "rb") as f:
        track = client.post("/api/v1/library/upload", files={"files": ("beat.wav", f, "audio/wav")}).json()[0]
    tid = track["id"]
    assert client.get(f"/api/v1/shows/{tid}").status_code == 404
    script = {"v": 1, "bpm": 120, "beats": [0.5, 1.0], "downbeats": [0.5], "sections": [], "drops": []}
    assert client.put(f"/api/v1/shows/{tid}", json=script).status_code == 204
    got = client.get(f"/api/v1/shows/{tid}")
    assert got.status_code == 200 and got.json()["bpm"] == 120
    assert client.put(f"/api/v1/shows/{tid}", json={"nope": 1}).status_code == 422
    assert client.put("/api/v1/shows/99999", json=script).status_code == 404


def test_show_edits_are_kept_apart_from_the_analysis(client, ctx, tmp_path):
    wav = make_wav(tmp_path / "beat.wav", 2)
    with open(wav, "rb") as f:
        tid = client.post("/api/v1/library/upload", files={"files": ("beat.wav", f, "audio/wav")}).json()[0]["id"]
    assert client.get("/api/v1/shows/plans").json() == {}
    edit = {"v": 1, "act": 5, "off": ["pyro-flames-410"]}
    assert client.put(f"/api/v1/shows/{tid}/plan", json=edit).status_code == 204
    assert client.get("/api/v1/shows/plans").json() == {str(tid): edit}
    assert client.get(f"/api/v1/shows/{tid}").status_code == 404  # still not analysed
    assert client.put(f"/api/v1/shows/{tid}/plan", json=[1]).status_code == 422
    assert client.put(f"/api/v1/shows/{tid}/plan", json={"v": 1, "x": "a" * 70_000}).status_code == 413
    assert client.put("/api/v1/shows/99999/plan", json=edit).status_code == 404
    # one unreadable file must not take everyone's shows down
    (ctx.settings.data_dir / "showbook" / "12345.json").write_text("{broken", encoding="utf-8")
    assert client.get("/api/v1/shows/plans").json() == {str(tid): edit}
    assert client.delete(f"/api/v1/shows/{tid}/plan").status_code == 204
    assert client.get("/api/v1/shows/plans").json() == {}


def test_popular_shelf_picks(client):
    pods = client.get("/api/v1/shelves/podcast/popular").json()
    assert any(p["title"] == "The Joe Rogan Experience" for p in pods)
    books = client.get("/api/v1/shelves/audiobook/popular").json()
    assert len(books) >= 10 and all("LibriVox" in b["search"] or "Gatsby" in b["search"] for b in books)
    assert client.get("/api/v1/shelves/esoteric/popular").json() == []
    assert client.post("/api/v1/shelves/podcast/popular/999").status_code in (403, 404)
