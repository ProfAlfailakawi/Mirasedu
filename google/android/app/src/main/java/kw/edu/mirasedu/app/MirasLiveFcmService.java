package kw.edu.mirasedu.app;

import android.util.Log;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/** Data-only remote lifecycle. No network, arbitrary text, or browser launch is performed here. */
public final class MirasLiveFcmService extends FirebaseMessagingService {
    @Override
    public void onMessageReceived(RemoteMessage message) {
        if (message == null) return;
        MirasLiveFcmState state = MirasLiveFcmState.parse(message.getData(), System.currentTimeMillis());
        if (state == null) {
            Log.w("MirasLiveFcm", "ignored malformed or expired live event");
            return;
        }
        MirasLiveNotifier.applyRemote(getApplicationContext(), state, System.currentTimeMillis());
    }
}
