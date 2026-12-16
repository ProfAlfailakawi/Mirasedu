package kw.edu.mirasedu.app;

import java.util.List;

/**
 * The Android card's rules, with no Android classes so a plain JVM test runs them. They equal the iPhone's and the server's:
 * an exam card shows from max(open - 60 min, close - 7 h) until close; a project card from end - 6 h until its end. The page
 * has already parsed the dates (Kuwait-day rules, private extensions, hand-ins) and sends only kind, key and milliseconds.
 * Nothing here ever sees a title, a course, a name or a grade.
 */
final class MirasLiveLogic {
    static final long EXAM_LEAD_MS = 3600_000L;
    static final long WINDOW_MAX_MS = 7L * 3600_000L;
    static final long PROJECT_WINDOW_MS = 6L * 3600_000L;

    /** Accept only the HTTPS origin used by the app's live WebView. */
    static boolean trustedUploadOrigin(String url) {
        if (url == null) return false;
        try {
            java.net.URI uri = new java.net.URI(url);
            return "https".equalsIgnoreCase(uri.getScheme())
                    && "mirasedu.web.app".equalsIgnoreCase(uri.getHost())
                    && uri.getRawUserInfo() == null
                    && (uri.getPort() == -1 || uri.getPort() == 443);
        } catch (java.net.URISyntaxException ignored) { return false; }
    }

    private MirasLiveLogic() {}

    static final class Item {
        final String kind, key;
        final long startMs;   // exam opening time; 0 when unknown (always for projects)
        final long endMs;
        Item(String kind, String key, long startMs, long endMs) {
            this.kind = "exam".equals(kind) ? "exam" : "project";
            this.key = key == null ? "" : key;
            this.startMs = startMs;
            this.endMs = endMs;
        }
    }

    /** The first moment the card may show. */
    static long showFrom(Item i) {
        if ("exam".equals(i.kind)) {
            long cap = i.endMs - WINDOW_MAX_MS;
            return i.startMs > 0 ? Math.max(i.startMs - EXAM_LEAD_MS, cap) : cap;
        }
        return i.endMs - PROJECT_WINDOW_MS;
    }

    /** The item the card follows: the soonest end among those inside their show window; null means no card. */
    static Item select(List<Item> items, long nowMs) {
        Item best = null;
        for (Item i : items) {
            if (i.key.isEmpty() || i.endMs <= nowMs || showFrom(i) > nowMs) continue;
            if (best == null || i.endMs < best.endMs) best = i;
        }
        return best;
    }

    /** True while an exam has not opened yet (the card counts down to the opening). */
    static boolean waitingToOpen(Item i, long nowMs) {
        return "exam".equals(i.kind) && i.startMs > nowMs;
    }

    /** Expire at the next true boundary, so a closed app never leaves a countdown at 0:00. */
    static long timeoutMs(Item i, long nowMs) {
        long boundary = waitingToOpen(i, nowMs) ? i.startMs : i.endMs;
        return Math.max(1L, boundary - nowMs);
    }

    static String title(Item i, boolean arabic) {
        if ("exam".equals(i.kind)) return arabic ? "اختبار" : "Exam";
        return arabic ? "مشروع" : "Project";
    }

    static String line(Item i, long nowMs, boolean arabic) {
        if (waitingToOpen(i, nowMs)) return arabic ? "يبدأ بعد" : "Starts in";
        return arabic ? "ينتهي بعد" : "Ends in";
    }
}
