package pk.zahi.bazaar.admin;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** After the phone starts again, after an update of this app, and now and then while the phone sleeps. */
public class WakeReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { WatchService.start(c); }
}
