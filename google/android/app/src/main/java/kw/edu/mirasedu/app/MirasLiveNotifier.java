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
    private static final String PREFS = "miras.live", HIDDEN = "hiddenKey", ASKED = "asked";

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
        boolean asked = asked(c);
        prefs(c).edit().clear().putBoolean(ASKED, asked).apply();
    }

    static void hide(Context c, String key) {
        if (key != null) prefs(c).edit().putString(HIDDEN, key).apply();
        cancel(c);
    }

    /** Shows, updates or removes the card for `item` (null: none). Returns false when the permission is missing. */
    static boolean apply(Context c, MirasLiveLogic.Item item, boolean arabic, long nowMs) {
        if (item == null) { cancel(c); return true; }
        if (item.key.equals(prefs(c).getString(HIDDEN, null))) { cancel(c); return true; }
        if (!canPost(c)) return false;
        channel(c);
        Intent hideIntent = new Intent(c, MirasLiveHideReceiver.class).putExtra("key", item.key);
        PendingIntent hide = PendingIntent.getBroadcast(c, 0, hideIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        PendingIntent tap = open == null ? null : PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        boolean waiting = MirasLiveLogic.waitingToOpen(item, nowMs);
        long target = waiting ? item.startMs : item.endMs;
        Notification publicVersion = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_recent_history)
                .setContentTitle(arabic ? "مِراس" : "Miras")
                .setContentText(arabic ? "لديك تحديث" : "You have an update")
                .build();
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_recent_history)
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
                // It goes at the end; while waiting it is replaced by the page's next sync when the exam opens.
                .setTimeoutAfter(Math.max(1000, item.endMs - nowMs))
                .addAction(0, arabic ? "إخفاء" : "Hide", hide);
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        try {
            NotificationManagerCompat.from(c).notify(ID, b.build());
        } catch (SecurityException e) {
            return false;
        }
        return true;
    }
}
