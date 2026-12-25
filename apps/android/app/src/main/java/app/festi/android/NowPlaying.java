package app.festi.android;

import org.json.JSONException;
import org.json.JSONObject;

/** What the web app says is playing. */
final class NowPlaying {
    final String title, artist, album, art;
    final boolean playing;
    final long positionMs, durationMs;

    NowPlaying(String json) throws JSONException {
        JSONObject o = new JSONObject(json);
        title = o.optString("title");
        artist = o.optString("artist");
        album = o.optString("album");
        art = o.optString("art");
        playing = o.optBoolean("playing");
        positionMs = (long) (o.optDouble("position", 0) * 1000);
        durationMs = (long) (o.optDouble("duration", 0) * 1000);
    }
}
