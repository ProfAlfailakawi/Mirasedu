package kw.edu.mirasedu.app;

import android.util.Log;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import kw.edu.glancekit.GlanceKit;

/** Data-only remote lifecycle. No network, arbitrary text, or browser launch is performed here. */
public final class MirasLiveFcmService extends FirebaseMessagingService {
    @Override
    public void onMessageReceived(RemoteMessage message) {
        if (message == null) return;
        // A widget nudge carries no data about anyone: it only says «ask again».
        if (GlanceKit.onMessage(getApplicationContext(), message.getData())) return;
        MirasLiveFcmState state = MirasLiveFcmState.parse(message.getData(), System.currentTimeMillis());
        if (state == null) {
            Log.w("MirasLiveFcm", "ignored malformed or expired live event");
            return;
        }
        MirasLiveNotifier.applyRemote(getApplicationContext(), state, System.currentTimeMillis());
    }

    @Override
    public void onNewToken(String token) {
        GlanceKit.onNewToken(getApplicationContext());
    }
}
