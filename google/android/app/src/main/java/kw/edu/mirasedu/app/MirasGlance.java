package kw.edu.mirasedu.app;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.GregorianCalendar;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The widgets' reading, as src/server/live/miras-widget.ts sends it: kinds, times, course codes and names, and for a teacher
 * how many submissions wait. The rules and words follow apple/ios/App/App/Screens/Logic/MirasGlance.swift.
 * No Android types, so the unit tests run it.
 */
final class MirasGlance {
    private static final long KUWAIT_MS = 3 * 3600_000L;
    private static final long DAY_MS = 86_400_000L;
    private static final String[] DAYS = {"الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"};
    private static final String[] LETTERS = {"ح", "ن", "ث", "ر", "خ", "ج", "س"};

    static final class Item {
        String id = "", course = "", state = "";
        boolean exam;
        /** Milliseconds; 0 when absent. */
        long end, start, due;

        boolean running(long now) {
            return exam && start <= now && end > now;
        }

        /** The instant that matters next; 0 once it is over. */
        long target(long now) {
            if (end <= now) return 0;
            if (start > now) return start;
            return due > now ? due : end;
        }

        /** The day it is marked on: an exam when it opens, a project when it is due. */
        long mark() {
            return exam ? (start > 0 ? start : end) : (due > 0 ? due : end);
        }
    }

    boolean teacher;
    int waiting;
    final List<Item> items = new ArrayList<>();
    private final Map<String, String> courses = new HashMap<>();

    /** Null when there is no reading at all. */
    static MirasGlance parse(JSONObject json) {
        JSONArray list = json == null ? null : json.optJSONArray("items");
        if (list == null) return null;
        MirasGlance glance = new MirasGlance();
        glance.teacher = "teacher".equals(json.optString("role"));
        glance.waiting = Math.max(0, json.optInt("waiting"));
        for (int i = 0; i < list.length() && i < 30; i++) {
            JSONObject o = list.optJSONObject(i);
            if (o == null) continue;
            Item item = new Item();
            item.id = o.optString("id");
            item.exam = "exam".equals(o.optString("kind"));
            item.course = o.optString("course");
            item.state = o.optString("state");
            item.end = o.optLong("end") * 1000;
            item.start = o.optLong("start") * 1000;
            item.due = o.optLong("due") * 1000;
            glance.items.add(item);
        }
        JSONArray names = json.optJSONArray("courses");
        for (int i = 0; names != null && i < names.length(); i++) {
            JSONObject o = names.optJSONObject(i);
            if (o != null) glance.courses.put(o.optString("code"), o.optString("name"));
        }
        return glance;
    }

    String courseName(String code) {
        String name = courses.get(code);
        return name == null || name.isEmpty() ? code : name;
    }

    /** The next exam first: one running now, else the soonest to open. */
    List<Item> exams(long now) {
        List<Item> out = new ArrayList<>();
        for (Item i : items) if (i.exam && i.end > now) out.add(i);
        Collections.sort(out, (a, b) -> Long.compare(a.running(now) ? Long.MIN_VALUE : a.mark(), b.running(now) ? Long.MIN_VALUE : b.mark()));
        return out;
    }

    /** The submissions ahead, the nearest deadline first. */
    List<Item> works(long now) {
        List<Item> out = new ArrayList<>();
        for (Item i : items) if (!i.exam && i.end > now) out.add(i);
        Collections.sort(out, (a, b) -> Long.compare(a.target(now), b.target(now)));
        return out;
    }

    static long day(long ms) {
        return Math.floorDiv(ms + KUWAIT_MS, DAY_MS);
    }

    static long midnight(long now) {
        return day(now) * DAY_MS - KUWAIT_MS;
    }

    static int weekday(long ms) {
        return (int) Math.floorMod(day(ms) + 4, 7L);
    }

    private static Calendar kuwait(long ms) {
        Calendar calendar = new GregorianCalendar(TimeZone.getTimeZone("GMT+03:00"), Locale.ROOT);
        calendar.setTimeInMillis(ms);
        return calendar;
    }

    static int dayOfMonth(long ms) {
        return kuwait(ms).get(Calendar.DAY_OF_MONTH);
    }

    static String dayName(long ms) {
        return DAYS[weekday(ms)];
    }

    static String letter(long ms) {
        return LETTERS[weekday(ms)];
    }

    static String clock(long ms) {
        long minutes = Math.floorMod(ms + KUWAIT_MS, DAY_MS) / 60_000;
        long hour = minutes / 60, minute = minutes % 60;
        return hour + ":" + (minute < 10 ? "0" : "") + minute;
    }

    private static String date(long ms) {
        return dayOfMonth(ms) + "/" + (kuwait(ms).get(Calendar.MONTH) + 1);
    }

    /** «آخر تحديث أمس 14:05»: a fixed moment, so a widget drawn once never goes wrong with time. */
    static String stale(long at, long now) {
        long days = day(now) - day(at);
        return "آخر تحديث " + (days <= 0 ? clock(at) : days == 1 ? "أمس " + clock(at) : date(at));
    }

    static String heading(Item item, long now) {
        if (item.exam) return item.running(now) ? "اختبار يجري الآن" : "الاختبار القادم";
        if ("returned".equals(item.state)) return "أُرجع لك";
        if ("extended".equals(item.state)) return "تمديدك";
        return "التسليم القادم";
    }

    /** Fixed words, never a running count: an inexact alarm may be late, and a clock must not pass zero. */
    static String when(Item item, long now) {
        long target = item.target(now) == 0 ? item.mark() : item.target(now);
        String verb = item.exam ? (item.running(now) ? "ينتهي " : "يبدأ ") : "يُسلَّم ";
        long days = day(target) - day(now);
        String on = days <= 0 ? "اليوم" : days == 1 ? "غداً" : dayName(target) + " " + date(target);
        return verb + on + " · " + clock(target);
    }

    /** The two words on the bookmark: today, tomorrow, or how many days. An old reading shows the date. */
    static String[] ribbon(Item item, long now, boolean old) {
        long target = item.target(now) == 0 ? item.mark() : item.target(now);
        if (old) return new String[] {String.valueOf(dayOfMonth(item.mark())), dayName(item.mark())};
        long days = day(target) - day(now);
        if (days <= 0) return new String[] {"اليوم", ""};
        if (days == 1) return new String[] {"غداً", ""};
        if (days == 2) return new String[] {"2", "يومان"};
        return new String[] {String.valueOf(days), days <= 10 ? "أيام" : "يوماً"};
    }

    /** Exams and submissions on each of the seven days from today. */
    int[][] week(long now) {
        int[][] out = new int[7][2];
        for (Item i : items) {
            if (i.end <= now) continue;
            long offset = Math.max(0, day(i.mark()) - day(now));
            if (offset < 7) out[(int) offset][i.exam ? 0 : 1]++;
        }
        return out;
    }

    static String exams(int n) {
        return n == 1 ? "اختبار" : n == 2 ? "اختباران" : n <= 10 ? n + " اختبارات" : n + " اختباراً";
    }

    static String works(int n) {
        return n == 1 ? "تسليم" : n == 2 ? "تسليمان" : n <= 10 ? n + " تسليمات" : n + " تسليماً";
    }

    static String weekLine(int[][] week) {
        int e = 0, w = 0;
        for (int[] d : week) {
            e += d[0];
            w += d[1];
        }
        if (e == 0 && w == 0) return "أسبوع هادئ";
        return (e > 0 ? exams(e) : "") + (e > 0 && w > 0 ? " · " : "") + (w > 0 ? works(w) : "");
    }

    /** The instants after {@code now} at which the words change by the clock alone. */
    static long[] moments(MirasGlance glance, long now) {
        List<Long> all = new ArrayList<>();
        all.add(midnight(now) + DAY_MS);
        if (glance != null) {
            for (Item i : glance.items) {
                all.add(i.start);
                all.add(i.due);
                all.add(i.end);
            }
        }
        return all.stream().filter(at -> at > now).mapToLong(Long::longValue).toArray();
    }
}
