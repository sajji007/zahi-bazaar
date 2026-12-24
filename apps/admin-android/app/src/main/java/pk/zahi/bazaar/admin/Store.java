package pk.zahi.bazaar.admin;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** What the app keeps: only the key with which this phone asks for news. No password, no login. */
final class Store {
    static SharedPreferences p(Context c) { return c.getSharedPreferences("watch", Context.MODE_PRIVATE); }
    static String key(Context c) { return p(c).getString("key", null); }
    static void key(Context c, String k) { if (k == null) p(c).edit().remove("key").apply(); else p(c).edit().putString("key", k).apply(); }

    static final class Answer { int status; String text = ""; }
    static Answer call(String method, String path, String key) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.SITE + "/v1" + path).openConnection();
        try {
            h.setRequestMethod(method); h.setConnectTimeout(15000); h.setReadTimeout(15000); h.setRequestProperty("x-watch-key", key); h.setInstanceFollowRedirects(false);
            Answer a = new Answer(); a.status = h.getResponseCode();
            try (InputStream in = a.status < 400 ? h.getInputStream() : h.getErrorStream()) { if (in != null) { java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); a.text = o.toString("UTF-8"); } }
            return a;
        } finally { h.disconnect(); }
    }
}
