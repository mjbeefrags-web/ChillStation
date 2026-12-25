package app.festi.android;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

/** One window: either the web app of the station you chose, or the screen that asks which station. */
public final class MainActivity extends Activity {
    private static final String STATION = "station";
    private static final String HOME = "https://mjbeefrags-web.github.io/ChillStation/";
    private static final int PICK_FILE = 7;

    private static MainActivity current;

    private SharedPreferences prefs;
    private FrameLayout root;
    private WebView web;
    private View start;
    private EditText address, code;
    private TextView problem;
    private String station;
    private boolean failed;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback leaveFullscreen;
    private ValueCallback<Uri[]> picking;

    /** Lock screen, notification and headphone buttons, passed on to the web app. */
    static void command(String name) {
        MainActivity a = current;
        if (a != null && a.web != null) a.web.evaluateJavascript("window.festiCommand && festiCommand(" + JSONObject.quote(name) + ")", null);
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        current = this;
        prefs = getSharedPreferences("festi", MODE_PRIVATE);
        station = prefs.getString(STATION, null);

        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.dusk));
        root.setFitsSystemWindows(true);
        setContentView(root);
        buildWeb();
        getLayoutInflater().inflate(R.layout.start, root);
        start = root.findViewById(R.id.start);
        address = root.findViewById(R.id.address);
        code = root.findViewById(R.id.code);
        problem = root.findViewById(R.id.problem);
        root.findViewById(R.id.open).setOnClickListener(v -> open());
        root.findViewById(R.id.no_station).setOnClickListener(v -> openOutside(Uri.parse(HOME)));
        code.setOnEditorActionListener((v, action, event) -> { open(); return true; });

        if (station == null) ask(null);
        else load(station);
    }

    @Override protected void onStop() {
        super.onStop();
        CookieManager.getInstance().flush(); // the pairing has to survive the phone killing the app
    }

    @Override protected void onDestroy() {
        if (current == this) current = null;
        PlayerService.stop(this);
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    // ---------------------------------------------------------------- which station

    private void open() {
        String url = StationAddress.toOpen(address.getText().toString(), code.getText().toString());
        if (url == null) {
            say(getString(R.string.bad_address));
            return;
        }
        Uri u = Uri.parse(url);
        station = u.buildUpon().path("/app/").clearQuery().build().toString();
        prefs.edit().putString(STATION, station).apply();
        code.setText(""); // it only works once
        load(url);
    }

    private void load(String url) {
        failed = false;
        start.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.loadUrl(url);
    }

    /** Show the start screen, saying what went wrong if something did. */
    private void ask(String why) {
        web.setVisibility(View.GONE);
        start.setVisibility(View.VISIBLE);
        if (station != null) {
            Uri u = Uri.parse(station);
            address.setText("https".equals(u.getScheme()) ? "https://" + u.getAuthority() : u.getAuthority());
        }
        if (why == null) problem.setVisibility(View.GONE);
        else say(why);
    }

    private void say(String text) {
        problem.setText(text);
        problem.setVisibility(View.VISIBLE);
    }

    private void openOutside(Uri uri) {
        String scheme = uri.getScheme();
        if (!"http".equals(scheme) && !"https".equals(scheme) && !"mailto".equals(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_browser, Toast.LENGTH_LONG).show();
        }
    }

    @SuppressWarnings("deprecation") // the replacement needs Android 13 and we support 8
    @Override public void onBackPressed() {
        if (fullscreen != null) leaveFullscreen.onCustomViewHidden();
        else if (start.getVisibility() == View.VISIBLE) moveTaskToBack(true);
        else if (web.canGoBack()) web.goBack();
        else if (!String.valueOf(web.getUrl()).contains("/app/")) ask(null); // a used pairing code ends here
        else moveTaskToBack(true); // like pressing Home, so the music keeps playing
    }

    // ---------------------------------------------------------------- the web app

    @SuppressLint("SetJavaScriptEnabled")
    private void buildWeb() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.dusk));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // the next song starts by itself
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " FestiAndroid");
        web.addJavascriptInterface(new Bridge(), "FestiAndroid");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        root.addView(web, 0, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    /** Everything a page can ask of the phone. Keep it harmless: any script in the page can call it. */
    private final class Bridge {
        @JavascriptInterface public void nowPlaying(String json) {
            runOnUiThread(() -> {
                try {
                    PlayerService.show(MainActivity.this, new NowPlaying(json));
                } catch (JSONException ignored) {
                    // not ours to fix; the notification keeps what it had
                }
            });
        }

        @JavascriptInterface public void changeStation() {
            runOnUiThread(() -> ask(null));
        }
    }

    private final class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame() || StationAddress.belongsTo(station, request.getUrl().toString())) return false;
            openOutside(request.getUrl());
            return true;
        }

        @Override public void onPageStarted(WebView view, String url, Bitmap icon) {
            PlayerService.stop(MainActivity.this); // a fresh page has nothing playing
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) fail(R.string.unreachable);
        }

        @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            handler.cancel();
            if (StationAddress.belongsTo(station, error.getUrl())) fail(R.string.bad_certificate);
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // The phone took the memory back. Start the page again instead of taking the whole app down.
            PlayerService.stop(MainActivity.this);
            root.removeView(web);
            web.destroy();
            buildWeb();
            if (station != null && start.getVisibility() != View.VISIBLE) load(station);
            return true;
        }

        private void fail(int message) {
            if (failed) return;
            failed = true;
            ask(getString(message, Uri.parse(station).getHost()));
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreen != null) {
                callback.onCustomViewHidden();
                return;
            }
            fullscreen = view;
            leaveFullscreen = callback;
            root.setFitsSystemWindows(false);
            root.setPadding(0, 0, 0, 0);
            root.addView(view, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            bars(false);
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }

        @Override public void onHideCustomView() {
            if (fullscreen == null) return;
            root.removeView(fullscreen);
            fullscreen = null;
            leaveFullscreen = null;
            root.setFitsSystemWindows(true);
            bars(true);
            root.requestApplyInsets();
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }

        @SuppressWarnings("deprecation") // startActivityForResult is all the platform itself offers
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = callback;
            try {
                startActivityForResult(params.createIntent(), PICK_FILE);
                return true;
            } catch (ActivityNotFoundException e) {
                picking = null;
                return false;
            }
        }
    }

    @SuppressWarnings("deprecation")
    private void bars(boolean visible) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (visible) c.show(WindowInsets.Type.systemBars());
            else c.hide(WindowInsets.Type.systemBars());
        } else {
            root.setSystemUiVisibility(visible ? View.SYSTEM_UI_FLAG_VISIBLE
                    : View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_FILE || picking == null) return;
        picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picking = null;
    }
}
