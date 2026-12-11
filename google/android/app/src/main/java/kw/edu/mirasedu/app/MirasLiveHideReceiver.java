package kw.edu.mirasedu.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** «إخفاء» on the card: hides this exam or project's card on this device. It changes no record, submission or grade. */
public class MirasLiveHideReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        MirasLiveNotifier.hide(context, intent == null ? null : intent.getStringExtra("key"));
    }
}
