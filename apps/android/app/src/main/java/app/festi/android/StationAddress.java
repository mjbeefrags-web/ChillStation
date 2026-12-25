package app.festi.android;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Turns what someone types for their station into the address to open. Mirrors apps/site/src/station.ts. */
public final class StationAddress {
    private static final Pattern SCHEME = Pattern.compile("^([a-zA-Z][a-zA-Z0-9+.-]*)://");
    private static final Pattern CODE = Pattern.compile("(?:^|&)code=([^&]+)");
    private static final Pattern AT_HOME = Pattern.compile("^[\\d.]+$|^\\[|^[^.]+$|\\.(local|lan|home|internal)$");

    private StationAddress() {}

    /** The page to open, or null when it isn't an address. A pairing code, typed or in a pasted link, pairs on the way in. */
    public static String toOpen(String typed, String code) {
        String text = typed == null ? "" : typed.trim();
        if (text.isEmpty() || text.matches(".*\\s.*")) return null;
        Matcher m = SCHEME.matcher(text);
        String scheme = m.find() ? m.group(1).toLowerCase(Locale.ROOT) : null;
        if (scheme != null && !scheme.equals("http") && !scheme.equals("https")) return null;
        URI uri = parse(scheme == null ? "http://" + text : text);
        if (uri == null || uri.getHost() == null || uri.getUserInfo() != null) return null;

        String host = uri.getHost().toLowerCase(Locale.ROOT);
        int port = uri.getPort();
        if (scheme == null) {
            boolean home = AT_HOME.matcher(host).find();
            scheme = home ? "http" : "https";
            if (home && port < 0) port = 8765;
        }
        String origin = scheme + "://" + host + (port < 0 ? "" : ":" + port);

        String pair = clean(code);
        if (pair.isEmpty() && "/pair".equals(uri.getPath()) && uri.getQuery() != null) {
            Matcher c = CODE.matcher(uri.getQuery());
            if (c.find()) pair = clean(c.group(1));
        }
        return pair.isEmpty() ? origin + "/app/" : origin + "/pair?code=" + pair;
    }

    /** Pages of the station stay in the app; everything else belongs in a browser. */
    public static boolean belongsTo(String station, String url) {
        URI a = parse(station), b = parse(url);
        return a != null && b != null && a.getHost() != null && a.getHost().equalsIgnoreCase(b.getHost())
                && ("http".equalsIgnoreCase(b.getScheme()) || "https".equalsIgnoreCase(b.getScheme()));
    }

    private static String clean(String code) {
        return code == null ? "" : code.replaceAll("[^A-Za-z0-9]", "").toUpperCase(Locale.ROOT);
    }

    private static URI parse(String url) {
        try {
            return url == null ? null : new URI(url);
        } catch (URISyntaxException e) {
            return null;
        }
    }
}
