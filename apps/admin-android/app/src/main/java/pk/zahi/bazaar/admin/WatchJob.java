package pk.zahi.bazaar.admin;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;

/** Play Store app: asks for news about every 15 minutes, when the phone allows it. While the app is open MainActivity asks every minute. */
public class WatchJob extends JobService {
    private static final int ID = 7;

    static void on(Context c) {
        JobScheduler s = c.getSystemService(JobScheduler.class);
        if (s.getPendingJob(ID) == null) s.schedule(new JobInfo.Builder(ID, new ComponentName(c, WatchJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60_000L).setPersisted(true).build());
    }
    static void off(Context c) { c.getSystemService(JobScheduler.class).cancel(ID); }

    /** One question to the server. Not on the main thread. */
    static synchronized void ask(Context c) {
        String key = Store.key(c); if (key == null) { off(c); return; }
        try {
            Store.Answer a = Store.call("GET", "/device-watch/news", key);
            if (a.status == 401 && a.text.contains("unauthenticated")) { if (key.equals(Store.key(c))) Store.key(c, null); off(c); WatchService.loginAgain(c); return; }
            if (a.status == 200) { JSONArray l = new JSONObject(a.text).getJSONArray("news"); for (int k = 0; k < l.length(); k++) WatchService.show(c, l.getJSONObject(k)); }
        } catch (Exception e) { /* the server keeps the news for a day, the next round asks again */ }
    }

    @Override public boolean onStartJob(JobParameters p) { WatchService.channels(this); new Thread(() -> { ask(this); jobFinished(p, false); }).start(); return true; }
    @Override public boolean onStopJob(JobParameters p) { return true; }
}
