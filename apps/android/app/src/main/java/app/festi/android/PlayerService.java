package app.festi.android;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.webkit.CookieManager;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Keeps the music going with the screen off, and puts it on the lock screen, in the notification shade and on
 * headphone buttons. The sound itself comes from the web app in {@link MainActivity}; this only speaks for it.
 */
public final class PlayerService extends Service {
    private static final int ID = 1;
    private static final String CHANNEL = "playing";
    /** A paused song gives up its notification after this long. */
    private static final long GIVE_UP_MS = 10 * 60 * 1000;

    private static PlayerService running;
    private static NowPlaying now;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService loader = Executors.newSingleThreadExecutor();
    private MediaSession session;
    private String artUrl = "";
    private Bitmap art;
    private final Runnable giveUp = this::stopSelf;

    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            MainActivity.command("pause"); // headphones came out: don't play to the whole bus
        }
    };

    /** Called on the main thread with every change the web app reports. */
    static void show(Context context, NowPlaying next) {
        now = next;
        if (running != null) running.refresh();
        else if (next.playing) {
            try {
                context.startForegroundService(new Intent(context, PlayerService.class));
            } catch (IllegalStateException e) {
                // Android won't let an app in the background start one. The next song started in view gets it.
            }
        }
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, PlayerService.class));
    }

    @Override public void onCreate() {
        super.onCreate();
        NotificationChannel channel = new NotificationChannel(CHANNEL, getString(R.string.channel), NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);

        session = new MediaSession(this, "Festi");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { MainActivity.command("play"); }
            @Override public void onPause() { MainActivity.command("pause"); }
            @Override public void onStop() { MainActivity.command("pause"); }
            @Override public void onSkipToNext() { MainActivity.command("next"); }
            @Override public void onSkipToPrevious() { MainActivity.command("prev"); }
            @Override public void onSeekTo(long ms) { MainActivity.command("seek:" + ms / 1000.0); }
        });
        session.setSessionActivity(openApp());
        session.setActive(true);
        registerReceiver(unplugged, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        running = this;
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String command = intent == null ? null : intent.getAction();
        if (command != null) MainActivity.command(command);
        refresh();
        return START_NOT_STICKY; // without the web app there is nothing to play
    }

    @Override public void onTaskRemoved(Intent rootIntent) {
        stopSelf();
    }

    @Override public void onDestroy() {
        running = null;
        main.removeCallbacksAndMessages(null);
        unregisterReceiver(unplugged);
        loader.shutdownNow();
        session.release();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) {
        return null;
    }

    private void refresh() {
        NowPlaying n = now;
        if (n != null) {
            loadArt(n.art);
            describe(n);
        }
        // Android allows a started service five seconds to do this, whatever state it's in.
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, notification(n), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(ID, notification(n));
        main.removeCallbacks(giveUp);
        if (n == null || !n.playing) main.postDelayed(giveUp, n == null ? 0 : GIVE_UP_MS);
    }

    private void describe(NowPlaying n) {
        MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, n.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, n.artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, n.album)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, n.durationMs);
        if (art != null) meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
        session.setMetadata(meta.build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                        | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_STOP)
                .setState(n.playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, n.positionMs, 1f)
                .build());
    }

    private Notification notification(NowPlaying n) {
        boolean playing = n != null && n.playing;
        Notification.Builder b = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_note)
                .setColor(getColor(R.color.marigold))
                .setContentTitle(n == null ? getString(R.string.app_name) : n.title)
                .setContentText(n == null ? "" : n.artist)
                .setContentIntent(openApp())
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setOngoing(playing)
                .addAction(button(android.R.drawable.ic_media_previous, R.string.previous, "prev"))
                .addAction(playing ? button(android.R.drawable.ic_media_pause, R.string.pause, "pause")
                        : button(android.R.drawable.ic_media_play, R.string.play, "play"))
                .addAction(button(android.R.drawable.ic_media_next, R.string.next, "next"))
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        if (art != null) b.setLargeIcon(art);
        return b.build();
    }

    private Notification.Action button(int icon, int label, String command) {
        Intent intent = new Intent(this, PlayerService.class).setAction(command);
        PendingIntent tap = PendingIntent.getService(this, 0, intent, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), getString(label), tap).build();
    }

    private PendingIntent openApp() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    private void loadArt(String url) {
        if (url.equals(artUrl)) return;
        artUrl = url;
        art = null;
        if (!url.startsWith("http")) return;
        String cookie = CookieManager.getInstance().getCookie(url); // covers are behind the same pairing as the songs
        loader.execute(() -> {
            Bitmap found = fetch(url, cookie);
            main.post(() -> {
                if (found == null || running != this || !url.equals(artUrl)) return;
                art = found;
                refresh();
            });
        });
    }

    private static Bitmap fetch(String url, String cookie) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            if (cookie != null) c.setRequestProperty("Cookie", cookie);
            try (InputStream in = c.getInputStream()) {
                Bitmap full = BitmapFactory.decodeStream(in);
                if (full == null) return null;
                int longest = Math.max(full.getWidth(), full.getHeight());
                if (longest <= 512) return full; // the lock screen doesn't need more, and big ones don't fit through Binder
                float k = 512f / longest;
                return Bitmap.createScaledBitmap(full, Math.round(full.getWidth() * k), Math.round(full.getHeight() * k), true);
            }
        } catch (IOException e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
