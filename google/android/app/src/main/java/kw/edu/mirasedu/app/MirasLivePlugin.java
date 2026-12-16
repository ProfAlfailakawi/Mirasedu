package kw.edu.mirasedu.app;

import android.Manifest;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;
import com.google.firebase.messaging.FirebaseMessaging;

/**
 * The page hands this plugin the signed-in student's exams and projects as (kind, key, start, end): no titles. It keeps one
 * ongoing countdown notification in step. The notification permission is asked for only when a card is due to show, once.
 * Silent, no speech. Students only: a teacher's card on Android is deferred (see apple/LIVE_ACTIVITY.md).
 */
@CapacitorPlugin(name = "MirasLive", permissions = {@Permission(strings = {Manifest.permission.POST_NOTIFICATIONS}, alias = "notifications")})
public class MirasLivePlugin extends Plugin {

    @PluginMethod
    public void sync(PluginCall call) {
        run(call, false);
    }

    /** FCM token is returned only to the signed-in WebView, which posts it to the session-bound server route. */
    @PluginMethod
    public void getFcmToken(PluginCall call) {
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            if (!task.isSuccessful() || task.getResult() == null) {
                call.reject("FCM token unavailable");
                return;
            }
            JSObject out = new JSObject();
            out.put("token", task.getResult());
            out.put("canPost", MirasLiveNotifier.canPost(getContext()));
            call.resolve(out);
        });
    }

    private void run(PluginCall call, boolean alreadyAsked) {
        try {
            List<MirasLiveLogic.Item> items = new ArrayList<>();
            JSArray raw = call.getArray("items");
            if (raw != null) {
                for (int i = 0; i < Math.min(raw.length(), 40); i++) {
                    JSONObject o = raw.getJSONObject(i);
                    items.add(new MirasLiveLogic.Item(o.optString("kind", ""), o.optString("key", ""), o.optLong("startsMs", 0), o.optLong("endMs", 0)));
                }
            }
            boolean arabic = !"en".equals(call.getString("locale", "ar"));
            long now = System.currentTimeMillis();
            MirasLiveLogic.Item item = MirasLiveLogic.select(items, now);
            boolean needsPermission = item != null && !MirasLiveNotifier.canPost(getContext());
            if (needsPermission && !alreadyAsked && !MirasLiveNotifier.asked(getContext()) && getPermissionState("notifications") != PermissionState.GRANTED) {
                requestPermissionForAlias("notifications", call, "afterPermission");
                return;
            }
            boolean shown = MirasLiveNotifier.apply(getContext(), item, arabic, now);
            JSObject out = new JSObject();
            out.put("shown", shown && item != null);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("sync failed");
        }
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        MirasLiveNotifier.markAsked(getContext());
        run(call, true);
    }

    @PluginMethod
    public void upload(PluginCall call) {
        if (getActivity() == null) { call.reject("WebView unavailable"); return; }
        getActivity().runOnUiThread(() -> {
            if (getBridge() == null || getBridge().getWebView() == null
                    || !MirasLiveLogic.trustedUploadOrigin(getBridge().getWebView().getUrl())) {
                call.reject("Untrusted origin");
                return;
            }
            MirasLiveNotifier.upload(getContext(), call.getString("id"), call.getString("phase"),
                    call.getInt("percent", -1), !"en".equals(call.getString("locale", "ar")));
            call.resolve();
        });
    }

    @PluginMethod
    public void clear(PluginCall call) {
        MirasLiveNotifier.clear(getContext());
        call.resolve();
    }
}
