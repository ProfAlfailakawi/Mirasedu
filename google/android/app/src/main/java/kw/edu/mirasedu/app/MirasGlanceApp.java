package kw.edu.mirasedu.app;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import java.util.List;
import kw.edu.glancekit.GlanceApp;
import kw.edu.glancekit.GlanceLimits;
import kw.edu.glancekit.GlanceState;
import kw.edu.glancekit.GlanceWidgetProvider;
import org.json.JSONObject;

/** This app's half of GlanceKit: the squared page and its hanging bookmark (MirasGlanceFaces.swift). A tap only opens the app. */
public final class MirasGlanceApp implements GlanceApp {
    private static final int[] TAB = {R.id.gw_tab0, R.id.gw_tab1, R.id.gw_tab2, R.id.gw_tab3, R.id.gw_tab4, R.id.gw_tab5, R.id.gw_tab6};
    private static final int[] LETTER = {R.id.gw_letter0, R.id.gw_letter1, R.id.gw_letter2, R.id.gw_letter3, R.id.gw_letter4, R.id.gw_letter5, R.id.gw_letter6};
    private static final int[] NUMBER = {R.id.gw_number0, R.id.gw_number1, R.id.gw_number2, R.id.gw_number3, R.id.gw_number4, R.id.gw_number5, R.id.gw_number6};
    private static final int[] MARK = {R.id.gw_mark0, R.id.gw_mark1, R.id.gw_mark2, R.id.gw_mark3, R.id.gw_mark4, R.id.gw_mark5, R.id.gw_mark6};
    private static final int WIDE_DP = 220;

    @Override public String baseUrl() { return "https://" + MainActivity.APP_LINK_HOST; }
    @Override public String apiPath() { return "/api/widget"; }
    @Override public GlanceLimits limits() { return new GlanceLimits(12 * 60, 48 * 60); }
    @Override public boolean isActive(JSONObject reading) {
        MirasGlance glance = MirasGlance.parse(reading);
        return glance != null && (!glance.items.isEmpty() || glance.waiting > 0);
    }
    @Override public long[] moments(JSONObject reading, long now) { return MirasGlance.moments(MirasGlance.parse(reading), now); }

    @Override
    @SuppressWarnings("unchecked")
    public Class<? extends GlanceWidgetProvider>[] providers() {
        return new Class[] {MirasNextWidget.class, MirasExamWidget.class, MirasWeekWidget.class};
    }

    @Override
    public RemoteViews render(Context context, Class<? extends GlanceWidgetProvider> provider, int widthDp, int heightDp, GlanceState state) {
        MirasGlance glance = MirasGlance.parse(state.reading);
        if (state.locked) return quiet(context, "مِراس", "افتح التطبيق لتشوف مواعيدك");
        if (state.kind == GlanceState.Kind.SIGNED_OUT) return quiet(context, "مِراس", "افتح التطبيق وسجّل الدخول لتظهر مواعيدك");
        if (state.kind == GlanceState.Kind.EXPIRED) return quiet(context, "افتح مِراس", "مضى وقت على آخر تحديث");
        if (glance == null) return quiet(context, "مِراس", "صفحتك خالية الآن");
        long now = System.currentTimeMillis();
        boolean old = state.kind == GlanceState.Kind.OLD;
        boolean wide = widthDp >= WIDE_DP;
        if (provider == MirasWeekWidget.class) return week(context, glance, wide, old, state.checkedAt, now);
        if (provider == MirasExamWidget.class) {
            List<MirasGlance.Item> exams = glance.exams(now);
            return exams.isEmpty() ? quiet(context, "لا اختبار قادم", "صفحتك خالية الآن")
                : item(context, glance, exams.get(0), wide, old, state.checkedAt, now);
        }
        if (glance.teacher) {
            return glance.waiting == 0 ? quiet(context, "لا شيء ينتظرك", "التصحيح مكتمل")
                : marking(context, glance.waiting, old, state.checkedAt, now);
        }
        List<MirasGlance.Item> works = glance.works(now);
        return works.isEmpty() ? quiet(context, "لا تسليم عليك", "صفحتك خالية الآن")
            : item(context, glance, works.get(0), wide, old, state.checkedAt, now);
    }

    private static RemoteViews base(Context context, int layout) {
        RemoteViews views = new RemoteViews(context.getPackageName(), layout);
        views.setOnClickPendingIntent(android.R.id.background, open(context));
        return views;
    }

    private static RemoteViews quiet(Context context, String title, String line) {
        RemoteViews views = base(context, R.layout.widget_miras_quiet);
        views.setTextViewText(R.id.gw_title, title);
        views.setTextViewText(R.id.gw_words, line);
        return views;
    }

    private static void stale(RemoteViews views, boolean old, long checkedAt, long now) {
        views.setViewVisibility(R.id.gw_time, old ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.gw_time, MirasGlance.stale(checkedAt, now));
    }

    /** One thing ahead. The course is named on the wide size only: the small one can be read across a room. */
    private static RemoteViews item(Context context, MirasGlance glance, MirasGlance.Item item, boolean wide, boolean old, long checkedAt, long now) {
        RemoteViews views = base(context, wide ? R.layout.widget_miras_item_wide : R.layout.widget_miras_item);
        String[] ribbon = MirasGlance.ribbon(item, now, old);
        views.setTextViewText(R.id.gw_top, ribbon[0]);
        views.setTextViewText(R.id.gw_bottom, ribbon[1]);
        views.setViewVisibility(R.id.gw_bottom, ribbon[1].isEmpty() ? View.GONE : View.VISIBLE);
        String heading = MirasGlance.heading(item, now);
        String name = wide ? glance.courseName(item.course) : item.exam ? "اختبار" : "تسليم";
        String when = MirasGlance.when(item, now);
        views.setTextViewText(R.id.gw_title, heading);
        views.setTextViewText(R.id.gw_name, name);
        views.setTextViewText(R.id.gw_when, when);
        stale(views, old, checkedAt, now);
        views.setContentDescription(android.R.id.background, heading + "، " + name + "، " + when + (old ? "، " + MirasGlance.stale(checkedAt, now) : ""));
        return views;
    }

    private static RemoteViews marking(Context context, int waiting, boolean old, long checkedAt, long now) {
        RemoteViews views = base(context, R.layout.widget_miras_marking);
        views.setTextViewText(R.id.gw_number, String.valueOf(waiting));
        stale(views, old, checkedAt, now);
        views.setContentDescription(android.R.id.background, "بانتظار التصحيح " + waiting);
        return views;
    }

    /** Seven page tabs: a filled dot is an exam, a hollow diamond a submission. */
    private static RemoteViews week(Context context, MirasGlance glance, boolean wide, boolean old, long checkedAt, long now) {
        RemoteViews views = base(context, R.layout.widget_miras_week);
        int[][] week = glance.week(now);
        for (int i = 0; i < 7; i++) {
            long at = MirasGlance.midnight(now) + i * 86_400_000L + 3600_000L;
            String marks = (week[i][0] > 0 ? "●" : "") + (week[i][1] > 0 ? "◇" : "");
            views.setTextViewText(LETTER[i], MirasGlance.letter(at));
            views.setTextViewText(NUMBER[i], String.valueOf(MirasGlance.dayOfMonth(at)));
            views.setViewVisibility(NUMBER[i], wide ? View.VISIBLE : View.GONE);
            views.setTextViewText(MARK[i], marks);
            views.setContentDescription(TAB[i], MirasGlance.dayName(at) + " " + MirasGlance.dayOfMonth(at)
                + (week[i][0] > 0 ? "، " + MirasGlance.exams(week[i][0]) : "") + (week[i][1] > 0 ? "، " + MirasGlance.works(week[i][1]) : ""));
        }
        views.setTextViewText(R.id.gw_words, old ? MirasGlance.stale(checkedAt, now) : MirasGlance.weekLine(week));
        return views;
    }

    /** Just the app. Nothing is changed by a tap. */
    private static PendingIntent open(Context context) {
        Intent intent = new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN);
        return PendingIntent.getActivity(context, 40, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
