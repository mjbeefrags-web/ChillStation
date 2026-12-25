import app.festi.android.StationAddress;

/** Plain Java, no Android and no test library: see README.md. The same cases as apps/site/src/station.test.ts. */
public class StationAddressTest {
    static int failed = 0;

    static void check(String typed, String code, String want) {
        String got = StationAddress.toOpen(typed, code);
        if (want == null ? got != null : !want.equals(got)) {
            failed++;
            System.out.println("FAIL  " + typed + " + " + code + "\n  want " + want + "\n  got  " + got);
        }
    }

    public static void main(String[] args) {
        // on the home network: http, Festi's port
        check("192.168.1.20", "", "http://192.168.1.20:8765/app/");
        check("beast-pc.local", "", "http://beast-pc.local:8765/app/");
        check("my-nas", "", "http://my-nas:8765/app/");
        check("100.101.102.103:9000", "", "http://100.101.102.103:9000/app/");
        // a real web address: https, no port
        check("music.example.com", "", "https://music.example.com/app/");
        check("beast.tail1234.ts.net/", null, "https://beast.tail1234.ts.net/app/");
        // typed or pasted in full
        check(" https://music.example.com/app/library?x=1 ", "", "https://music.example.com/app/");
        check("HTTP://192.168.1.20:9000", "", "http://192.168.1.20:9000/app/");
        // pairing, by link or by code
        check("http://192.168.1.20:8765/pair?code=ABCD-1234", "", "http://192.168.1.20:8765/pair?code=ABCD1234");
        check("192.168.1.20", "abcd-1234", "http://192.168.1.20:8765/pair?code=ABCD1234");
        // refused
        for (String bad : new String[] {"", "  ", "not an address", "javascript:alert(1)", "ftp://x.com", "http://", "http://user:pw@example.com", "intent://x#Intent;end"}) check(bad, "", null);

        same("http://192.168.1.20:8765/app/", "http://192.168.1.20:8765/pair?code=A", true);
        same("http://music.example.com/app/", "https://MUSIC.example.com/app/", true);
        same("https://music.example.com/app/", "https://evil.example.com/app/", false);
        same("https://music.example.com/app/", "intent://music.example.com/", false);
        same("https://music.example.com/app/", "about:blank", false);
        if (failed > 0) System.exit(1);
        System.out.println("StationAddress: all good");
    }

    static void same(String station, String url, boolean want) {
        if (StationAddress.belongsTo(station, url) != want) { failed++; System.out.println("FAIL  belongsTo " + station + " / " + url); }
    }
}
