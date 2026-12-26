package pk.zahi.bazaar.admin;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;

/** Asks the server about once a minute whether something new came, and rings. Runs only while somebody is logged in. */
public class WatchService extends Service {
    private static final String SITE = "website", QUIET = "chal_raha", ORDERS = "naye_orders", NEWS = "khabrein";
    private HandlerThread thread; private Handler h;
    private final Runnable round = this::round;

    static void start(Context c) {
        if (Store.key(c) == null) return;
        if (BuildConfig.PLAY) { WatchJob.on(c); return; }
        try { c.startForegroundService(new Intent(c, WatchService.class)); } catch (RuntimeException e) { /* the phone does not allow it at this moment; the next alarm or opening the app tries again */ }
    }
    static void stop(Context c) { if (BuildConfig.PLAY) { WatchJob.off(c); return; } c.stopService(new Intent(c, WatchService.class)); alarm(c, false); }

    static void channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel q = new NotificationChannel(QUIET, "App chal rahi hai", NotificationManager.IMPORTANCE_MIN); q.setShowBadge(false); m.createNotificationChannel(q);
        NotificationChannel o = new NotificationChannel(ORDERS, c.getString(R.string.ring_channel), NotificationManager.IMPORTANCE_HIGH);
        o.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).build());
        o.enableVibration(true); o.setVibrationPattern(new long[]{0, 600, 300, 600, 300, 600}); o.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE); m.createNotificationChannel(o);
        if (BuildConfig.WHO.equals("Admin")) m.createNotificationChannel(new NotificationChannel(SITE, "Website band ho to", NotificationManager.IMPORTANCE_HIGH));
        m.createNotificationChannel(new NotificationChannel(NEWS, "Baqi khabrein", NotificationManager.IMPORTANCE_DEFAULT));
    }
    private static PendingIntent open(Context c, String link, int id) {
        return PendingIntent.getActivity(c, id, new Intent(c, MainActivity.class).putExtra("link", link).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    /** While the phone sleeps this thread sleeps too; the alarm is what still gets through then. */
    private static void alarm(Context c, boolean on) {
        AlarmManager a = c.getSystemService(AlarmManager.class);
        PendingIntent p = PendingIntent.getBroadcast(c, 1, new Intent(c, WakeReceiver.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (on) a.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 90_000L, p); else a.cancel(p);
    }

    @Override public void onCreate() { super.onCreate(); channels(this); thread = new HandlerThread("news"); thread.start(); h = new Handler(thread.getLooper()); }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        Notification n = new Notification.Builder(this, QUIET).setSmallIcon(R.drawable.ic_note).setContentTitle(getString(R.string.wait_title)).setContentText(getString(R.string.wait_text)).setContentIntent(open(this, BuildConfig.ORDERS, 0)).setOngoing(true).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(1, n);
        if (Store.key(this) == null) { stopSelf(); return START_NOT_STICKY; }
        alarm(this, true); h.removeCallbacks(round); h.post(round); return START_STICKY;
    }
    private void round() {
        String key = Store.key(this); if (key == null) { stopSelf(); return; }
        PowerManager.WakeLock w = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "zahi:news"); w.acquire(40_000L);
        try {
            Store.Answer a = Store.call("GET", "/device-watch/news", key);
            if (a.status == 401 && a.text.contains("unauthenticated")) { if (key.equals(Store.key(this))) Store.key(this, null); loginAgain(this); alarm(this, false); stopSelf(); return; }
            site(a.status < 500);
            if (a.status == 200) { JSONArray l = new JSONObject(a.text).getJSONArray("news"); for (int k = 0; k < l.length(); k++) show(this, l.getJSONObject(k)); }
        } catch (java.io.IOException e) { site(false); /* the server keeps the news for a day, the next round asks again */ }
        catch (Exception e) { /* an answer nobody can read: ask again next round */ }
        finally { if (w.isHeld()) w.release(); }
        h.postDelayed(round, BuildConfig.EVERY_SECONDS * 1000L);
    }
    /** The owner's app also notices when the website itself is gone: this phone has internet, but the site did not answer three rounds in a row. */
    private int misses; private boolean told;
    private void site(boolean up) {
        if (!BuildConfig.WHO.equals("Admin")) return;
        if (up) { misses = 0; if (told) { told = false; show(this, "site", SITE, "Website wapas chal rahi hai", "zahi.pk theek hai.", "/admin"); } return; }
        if (told || ++misses < 3) return;
        try {
            java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL("https://www.gstatic.com/generate_204").openConnection(); h.setConnectTimeout(8000); h.setReadTimeout(8000);
            try { if (h.getResponseCode() != 204) return; } finally { h.disconnect(); }
            told = true; show(this, "site", SITE, "Website nahi khul rahi", "Aap ka internet chal raha hai magar zahi.pk jawab nahi de rahi. Theek hote hi yahan khabar aayegi.", "/admin");
        } catch (java.io.IOException e) { misses = 0; /* this phone itself has no internet */ }
    }
    static void loginAgain(Context c) { show(c, "login", NEWS, "Dobara login karein", "Is phone par ghanti band ho gayi hai. App khol kar login karein.", BuildConfig.HOME); }
    static void show(Context c, JSONObject n) throws org.json.JSONException { show(c, n.getString("id"), n.optBoolean("order") ? ORDERS : NEWS, n.optString("title"), n.optString("body"), n.optString("link", BuildConfig.HOME)); }
    private static void show(Context c, String id, String channel, String title, String text, String link) {
        c.getSystemService(NotificationManager.class).notify(id, 2, new Notification.Builder(c, channel).setSmallIcon(R.drawable.ic_note).setColor(0xFFFF7A1F).setContentTitle(title).setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(open(c, link, id.hashCode())).setCategory(Notification.CATEGORY_EVENT).build());
    }
    @Override public void onDestroy() { thread.quitSafely(); super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}
