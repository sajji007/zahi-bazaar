package pk.zahi.bazaar.admin;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.File;
import java.io.OutputStream;

/** The admin side of bazaar.zahi.pk as an app of its own, with the camera, printing, files and a ring for new orders. */
public class MainActivity extends Activity {
    private static final int FILES = 1, ASK_PLACE = 2, ASK_NEWS = 3;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private WebView web, printing;
    private ValueCallback<Uri[]> files; private Uri photo;
    private GeolocationPermissions.Callback place; private String placeFor;
    private String last = BuildConfig.SITE + BuildConfig.HOME; private boolean broken; private long backAt;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        WatchService.channels(this);
        web = new WebView(this); setContentView(web); edges();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setGeolocationEnabled(true); s.setSupportMultipleWindows(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " ZahiBazaar" + BuildConfig.WHO + "App/" + BuildConfig.VERSION_NAME + " (c" + BuildConfig.VERSION_CODE + ")");
        web.addJavascriptInterface(new Bridge(), "ZahiAdmin");
        web.setWebViewClient(new Pages()); web.setWebChromeClient(new Asks());
        web.setDownloadListener((url, ua, cd, mime, len) -> { if (url.startsWith("http")) out(Uri.parse(url)); });
        if (b == null || web.restoreState(b) == null) go(getIntent());
        WatchService.start(this);
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); if (i.hasExtra("link")) go(i); }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onResume() { super.onResume(); web.onResume(); WatchService.start(this); if (BuildConfig.PLAY) { ui.removeCallbacks(news); ui.post(news); } }
    @Override protected void onPause() { ui.removeCallbacks(news); web.onPause(); super.onPause(); }
    /** Play Store app: while it is on the screen it asks for news itself. */
    private final Runnable news = new Runnable() { @Override public void run() { final android.content.Context c = getApplicationContext(); if (Store.key(c) != null) new Thread(() -> WatchJob.ask(c)).start(); ui.postDelayed(this, BuildConfig.EVERY_SECONDS * 1000L); } };
    /** From Android 15 on, an app made for it is drawn under the clock and the buttons; the page keeps clear of them and of the keyboard. */
    private void edges() {
        if (Build.VERSION.SDK_INT < 35 || getApplicationInfo().targetSdkVersion < 35) return;
        android.widget.FrameLayout f = new android.widget.FrameLayout(this); f.setBackgroundColor(0xFF14121F); ((android.view.ViewGroup) web.getParent()).removeView(web); f.addView(web); setContentView(f);
        f.setOnApplyWindowInsetsListener((v, i) -> { android.graphics.Insets e = i.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime()); v.setPadding(e.left, e.top, e.right, e.bottom); return android.view.WindowInsets.CONSUMED; });
    }
    private void go(Intent i) { String l = i == null ? null : i.getStringExtra("link"); last = BuildConfig.SITE + (l != null && l.startsWith("/") && !l.startsWith("//") ? l : BuildConfig.HOME); web.loadUrl(last); }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (broken) { finish(); return; }
        if (web.canGoBack()) { web.goBack(); return; }
        if (System.currentTimeMillis() - backAt < 2500) super.onBackPressed(); else { backAt = System.currentTimeMillis(); say("Band karne ke liye dobara dabayein"); }
    }
    private void say(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }
    private static boolean ours(Uri u) { Uri s = Uri.parse(BuildConfig.SITE); return s.getScheme().equals(u.getScheme()) && s.getAuthority().equals(u.getAuthority()); }
    private void out(Uri u) {
        String s = String.valueOf(u.getScheme());
        if (!(s.equals("http") || s.equals("https") || s.equals("tel") || s.equals("mailto") || s.equals("sms") || s.equals("geo") || s.equals("whatsapp"))) return;
        try { startActivity(new Intent(s.equals("tel") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (ActivityNotFoundException e) { say("Is phone mein is ke liye koi app nahi"); }
    }

    /** Files made in the page (reports, documents) go through the app, and once somebody is logged in this phone gets its key for the ring. */
    private static final String HELP = "(function(){if(window.zaIn)return;window.zaIn=1;"
        + "function give(u,n){return fetch(u).then(function(r){return r.blob()}).then(function(b){var f=new FileReader();f.onload=function(){ZahiAdmin.save(n,b.type,String(f.result).split(',')[1]||'')};f.readAsDataURL(b)})}"
        + "var c=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download&&this.href.indexOf('blob:')===0)give(this.href,this.download);else c.call(this)};"
        + "var o=window.open;window.open=function(u){if(String(u).indexOf('blob:')!==0)return o.apply(window,arguments);fetch(u).then(function(r){return r.blob()}).then(function(b){"
        + "if(b.type.indexOf('image/')!==0){give(u,'zahi-bazaar-'+Date.now()+(b.type==='application/pdf'?'.pdf':''));return}var d=document.createElement('div');d.style.cssText='position:fixed;inset:0;z-index:9999;background:#14121F;display:grid;place-items:center';"
        + "var i=new Image();i.src=URL.createObjectURL(b);i.style.cssText='max-width:100%;max-height:100%';d.appendChild(i);d.onclick=function(){d.remove()};document.body.appendChild(d)});return null}})();";
    private static final String KEY = "(function(){var z=window.zbSession;if(!z||window.zaAsk)return;window.zaAsk=1;z.token().then(function(t){if(!t)throw 0;return fetch((z.api||'')+'/v1/device-watch',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({app:'" + BuildConfig.WHO.toLowerCase(java.util.Locale.ROOT) + "'})})})"
        + ".then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){ZahiAdmin.key(j.key)}).catch(function(){setTimeout(function(){window.zaAsk=0},30000)})})();";
    private final Runnable askKey = new Runnable() { @Override public void run() {
        ui.removeCallbacks(this); Uri u = Uri.parse(String.valueOf(web.getUrl())); String p = String.valueOf(u.getPath());
        if (Store.key(MainActivity.this) != null || broken || !ours(u)) return;
        if (p.startsWith(BuildConfig.HOME) && !p.startsWith("/admin/login") && !p.startsWith("/admin/setup")) web.evaluateJavascript(KEY, null);
        ui.postDelayed(this, 10_000);
    } };
    private final Runnable again = new Runnable() { @Override public void run() { if (broken && !isDestroyed()) new Thread(() -> {
        boolean ok = false; try { ok = Store.call("GET", "/cities", "").status == 200; } catch (Exception e) { /* still nothing */ }
        final boolean back = ok; ui.post(() -> { if (!broken || isDestroyed()) return; if (back) { broken = false; web.loadUrl(last); } else ui.postDelayed(again, 4000); });
    }).start(); } };

    private final class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl(); if (!r.isForMainFrame()) return false;
            if (ours(u) || "blob".equals(u.getScheme())) return false; out(u); return true;
        }
        @Override public void onPageStarted(WebView v, String url, Bitmap i) { if (ours(Uri.parse(url))) v.evaluateJavascript(HELP, null); }
        @Override public void onPageFinished(WebView v, String url) { if (broken) return; v.evaluateJavascript(HELP, null); ui.removeCallbacks(askKey); ui.postDelayed(askKey, 1500); }
        @Override public void doUpdateVisitedHistory(WebView v, String url, boolean re) { if (ours(Uri.parse(url))) last = url; ui.removeCallbacks(askKey); ui.postDelayed(askKey, 1500); }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return; broken = true; last = r.getUrl().toString();
            v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width,initial-scale=1'><body style='margin:0;min-height:100vh;display:grid;place-items:center;background:#FF7A1F;color:#14121F;font:18px/1.6 sans-serif;text-align:center'><div style='background:#fff;border-radius:28px;padding:26px;margin:24px'><h2 style='margin:0 0 8px'>Internet nahi hai</h2>Internet aate hi yeh khud khul jayega.</div>", "text/html", "utf-8", null);
            ui.removeCallbacks(again); ui.postDelayed(again, 4000);
        }
        @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { recreate(); return true; }
    }

    private final class Asks extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (files != null) files.onReceiveValue(null); files = cb; photo = null;
            String[] t = p.getAcceptTypes(); boolean img = false; java.util.List<String> types = new java.util.ArrayList<>();
            for (String x : t) for (String y : x.split(",")) { y = y.trim(); if (y.contains("/")) types.add(y); if (y.startsWith("image/")) img = true; }
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(types.size() == 1 ? types.get(0) : img ? "image/*" : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            if (types.size() > 1) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
            Intent all = Intent.createChooser(pick, img ? "Tasveer" : "File chunein");
            if (img && Build.VERSION.SDK_INT >= 29) try {
                ContentValues c = new ContentValues(); c.put(MediaStore.Images.Media.DISPLAY_NAME, "zahi-" + System.currentTimeMillis() + ".jpg"); c.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg"); c.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Zahi Bazaar");
                photo = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, c);
                Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION); cam.setClipData(android.content.ClipData.newRawUri("", photo));
                all.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam});
            } catch (RuntimeException e) { photo = null; }
            try { startActivityForResult(all, FILES); return true; } catch (ActivityNotFoundException e) { files = null; return false; }
        }
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!ours(Uri.parse(origin))) { cb.invoke(origin, false, false); return; }
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { cb.invoke(origin, true, false); return; }
            place = cb; placeFor = origin; requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, ASK_PLACE);
        }
    }
    @Override protected void onActivityResult(int code, int result, Intent d) {
        super.onActivityResult(code, result, d);
        if (code != FILES || files == null) return;
        Uri[] got = null;
        if (result == RESULT_OK) {
            if (d != null && d.getClipData() != null && d.getClipData().getItemCount() > 0 && d.getData() == null) { got = new Uri[d.getClipData().getItemCount()]; for (int i = 0; i < got.length; i++) got[i] = d.getClipData().getItemAt(i).getUri(); }
            else if (d != null && d.getData() != null) got = new Uri[]{d.getData()};
            else if (photo != null) got = new Uri[]{photo};
        }
        // an empty picture was made ready for the camera; without a photo it goes away again
        if (photo != null && (got == null || !photo.equals(got[0]))) try { getContentResolver().delete(photo, null, null); } catch (RuntimeException e) { /* nothing to remove */ }
        photo = null; files.onReceiveValue(got); files = null;
    }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        super.onRequestPermissionsResult(code, p, r);
        if (code == ASK_PLACE && place != null) { boolean ok = false; for (int x : r) ok |= x == PackageManager.PERMISSION_GRANTED; place.invoke(placeFor, ok, false); place = null; }
        if (code == ASK_NEWS) { if (r.length > 0 && r[0] != PackageManager.PERMISSION_GRANTED) say("Notification ki ijazat ke baghair naye order par phone nahi bajega"); battery(); WatchService.start(this); }
    }
    /** Without this the phone lets the app sleep and the ring comes late. Asked once. */
    @SuppressLint("BatteryLife")
    private void battery() {
        if (BuildConfig.PLAY || Store.p(this).getBoolean("asked", false) || getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())) return;
        Store.p(this).edit().putBoolean("asked", true).apply();
        try { startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); } catch (ActivityNotFoundException e) { /* this phone has no such page */ }
    }

    private final class Bridge {
        @JavascriptInterface public void key(String k) { if (k == null || !k.matches("[0-9a-f]{64}")) return; Store.key(MainActivity.this, k); ui.post(() -> {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK_NEWS); else battery();
            WatchService.start(MainActivity.this); }); }
        @JavascriptInterface public void loggedOut() { String k = Store.key(MainActivity.this); Store.key(MainActivity.this, null); WatchService.stop(MainActivity.this);
            if (k != null) new Thread(() -> { try { Store.call("POST", "/device-watch/stop", k); } catch (Exception e) { /* the key is gone from this phone either way */ } }).start(); }
        @JavascriptInterface public void print(String html) { ui.post(() -> {
            printing = new WebView(MainActivity.this);
            printing.setWebViewClient(new WebViewClient() { private boolean done; @Override public void onPageFinished(WebView v, String u) { if (done) return; done = true; ui.postDelayed(() -> { if (!isDestroyed()) getSystemService(PrintManager.class).print("Zahi Bazaar", v.createPrintDocumentAdapter("zahi-bazaar"), null); }, 500); } });
            printing.loadDataWithBaseURL(BuildConfig.SITE + "/", html, "text/html", "utf-8", null); }); }
        @JavascriptInterface public void save(String name, String mime, String b64) {
            String n = String.valueOf(name).replaceAll("[^\\p{L}\\p{N}._ -]", "_"), m = mime == null || mime.isEmpty() ? "application/octet-stream" : mime.split(";")[0];
            try {
                byte[] data = Base64.decode(b64, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues c = new ContentValues(); c.put(MediaStore.Downloads.DISPLAY_NAME, n); c.put(MediaStore.Downloads.MIME_TYPE, m);
                    Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, c); try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(data); }
                } else { File f = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), n); try (OutputStream o = new java.io.FileOutputStream(f)) { o.write(data); } }
                ui.post(() -> say("Downloads mein mehfooz: " + n));
            } catch (Exception e) { ui.post(() -> say("File mehfooz nahi ho saki")); }
        }
    }
}
