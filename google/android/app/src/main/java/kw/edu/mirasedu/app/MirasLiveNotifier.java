package kw.edu.mirasedu.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Notification;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * One ongoing, silent notification with a counting-down chronometer for the nearest exam or project. It carries the kind word
 * only (never a title, course, name or grade) and makes no sound. The page drives it while the app has loaded the student's
 * state; Android has no push-to-start for this, so it is not started from the server while the app is closed.
 */
final class MirasLiveNotifier {
    static final String CHANNEL = "miras_live_deadline";
    static final int ID = 7201;
    private static final int UPLOAD_ID = 7202;
    private static String uploadId;
    private static long uploadUntil;
    private static final String PREFS = "miras.live", HIDDEN = "hiddenKey", ASKED = "asked", ACTIVE_KEY = "activeKey";

    private MirasLiveNotifier() {}

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static boolean canPost(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    private static void channel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "مواعيد الاختبارات والمشاريع", NotificationManager.IMPORTANCE_LOW);
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    /** The permission is asked once; a refusal is respected until notifications are turned on in Settings. */
    static boolean asked(Context c) { return prefs(c).getBoolean(ASKED, false); }
    static void markAsked(Context c) { prefs(c).edit().putBoolean(ASKED, true).apply(); }

    static void cancel(Context c) { NotificationManagerCompat.from(c).cancel(ID); }

    /** Another person or signed out: nothing of the last one stays. */
    static void clear(Context c) {
        cancel(c);
        cancelUpload(c);
        boolean asked = asked(c);
        prefs(c).edit().clear().putBoolean(ASKED, asked).apply();
    }

    static void hide(Context c, String key) {
        if (key != null) prefs(c).edit().putString(HIDDEN, key).remove(ACTIVE_KEY).apply();
        cancel(c);
    }

    static void cancelUpload(Context c) {
        NotificationManagerCompat.from(c).cancel(UPLOAD_ID);
        uploadId = null;
        uploadUntil = 0;
    }

    /** A measured, local attachment transfer. Never includes file or account information. */
    static void upload(Context c, String id, String phase, int percent, boolean arabic) {
        if (id == null || !id.matches("[0-9a-fA-F-]{36}") || percent < 0 || percent > 100) return;
        if ("done".equals(phase) || "failed".equals(phase)) {
            if (id.equals(uploadId)) cancelUpload(c);
            return;
        }
        if (!"uploading".equals(phase) && !"securing".equals(phase)) return;
        String active = prefs(c).getString(ACTIVE_KEY, null);
        if (!canPost(c) || (active != null && active.startsWith("exam:"))) return;
        if (active != null) {
            cancel(c);
            prefs(c).edit().remove(ACTIVE_KEY).apply();
        }
        channel(c);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_miras_live)
                .setContentTitle("securing".equals(phase) ? (arabic ? "جارٍ تأكيد الملف" : "Confirming file") : (arabic ? "جارٍ رفع الملف" : "Uploading file"))
                .setContentText("uploading".equals(phase) ? percent + "%" : "")
                .setOngoing(true).setSilent(true).setOnlyAlertOnce(true)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setTimeoutAfter(120000);
        if ("uploading".equals(phase)) b.setProgress(100, percent, false);
        else b.setProgress(0, 0, true);
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (open != null) b.setContentIntent(PendingIntent.getActivity(c, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        b.setPublicVersion(new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_miras_live).setContentTitle(arabic ? "مِراس" : "Miras")
                .setContentText(arabic ? "لديك تحديث" : "You have an update").build());
        try { NotificationManagerCompat.from(c).notify(UPLOAD_ID, b.build()); uploadId = id; uploadUntil = System.currentTimeMillis() + 120000; }
        catch (SecurityException ignored) {}
    }

    /** Applies a server-authored lifecycle event without waking the WebView or fetching current academic records. */
    static void applyRemote(Context c, MirasLiveFcmState state, long nowMs) {
        if (state == null) return;
        SharedPreferences p = prefs(c);
        if ("end".equals(state.action)) {
            if (state.key.equals(p.getString(ACTIVE_KEY, ""))) {
                cancel(c);
                p.edit().remove(ACTIVE_KEY).apply();
            }
            return;
        }
        if (state.expiresAtMs <= nowMs) return;
        apply(c, state.item, state.arabic, nowMs);
    }

    /** Shows, updates or removes the card for `item` (null: none). Returns false when the permission is missing. */
    static boolean apply(Context c, MirasLiveLogic.Item item, boolean arabic, long nowMs) {
        if (uploadId != null) {
            if (nowMs < uploadUntil && (item == null || !"exam".equals(item.kind))) return true;
            cancelUpload(c);
        }
        if (item == null) { cancel(c); prefs(c).edit().remove(ACTIVE_KEY).apply(); return true; }
        if (item.key.equals(prefs(c).getString(HIDDEN, null))) { cancel(c); prefs(c).edit().remove(ACTIVE_KEY).apply(); return true; }
        if (!canPost(c)) return false;
        channel(c);
        Intent hideIntent = new Intent(c, MirasLiveHideReceiver.class).putExtra("key", item.key);
        PendingIntent hide = PendingIntent.getBroadcast(c, 0, hideIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        PendingIntent tap = open == null ? null : PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        boolean waiting = MirasLiveLogic.waitingToOpen(item, nowMs);
        long target = waiting ? item.startMs : item.endMs;
        Notification publicVersion = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_miras_live)
                .setContentTitle(arabic ? "مِراس" : "Miras")
                .setContentText(arabic ? "لديك تحديث" : "You have an update")
                .build();
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_miras_live)
                .setContentTitle(MirasLiveLogic.title(item, arabic))
                .setContentText(MirasLiveLogic.line(item, nowMs, arabic))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(publicVersion)
                .setContentIntent(tap)
                .setShowWhen(true).setWhen(target).setUsesChronometer(true).setChronometerCountDown(true)
                // A waiting card expires at opening if the page cannot replace it while closed.
                .setTimeoutAfter(MirasLiveLogic.timeoutMs(item, nowMs))
                .addAction(0, arabic ? "إخفاء" : "Hide", hide);
        if (Build.VERSION.SDK_INT >= 36 && NotificationManagerCompat.from(c).canPostPromotedNotifications()) {
            long from = Math.min(MirasLiveLogic.showFrom(item), nowMs);
            long span = Math.max(1L, item.endMs - from);
            int progress = (int) Math.max(0L, Math.min(100L, (nowMs - from) * 100L / span));
            NotificationCompat.ProgressStyle style = new NotificationCompat.ProgressStyle()
                    .addProgressSegment(new NotificationCompat.ProgressStyle.Segment(100))
                    .setProgress(progress);
            b.setStyle(style)
                    .setRequestPromotedOngoing(true)
                    .setShortCriticalText("exam".equals(item.kind) ? (arabic ? "اختبار" : "Exam") : (arabic ? "مشروع" : "Project"));
        }
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        try {
            NotificationManagerCompat.from(c).notify(ID, b.build());
            prefs(c).edit().putString(ACTIVE_KEY, item.key).apply();
        } catch (SecurityException e) {
            return false;
        }
        return true;
    }
}
