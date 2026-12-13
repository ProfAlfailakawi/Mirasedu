package kw.edu.mirasedu.app;

import java.util.Map;

/** Bounded parser for Miras' data-only FCM projection. It accepts no notification text. */
final class MirasLiveFcmState {
    final String action, key;
    final MirasLiveLogic.Item item;
    final long expiresAtMs;
    final boolean arabic;

    private MirasLiveFcmState(String action, String key, MirasLiveLogic.Item item, long expiresAtMs, boolean arabic) {
        this.action = action; this.key = key; this.item = item; this.expiresAtMs = expiresAtMs; this.arabic = arabic;
    }

    static MirasLiveFcmState parse(Map<String, String> data, long nowMs) {
        if (data == null || !"1".equals(data.get("liveVersion"))) return null;
        String action = data.get("liveAction"), kind = data.get("liveKind"), key = data.get("liveKey");
        if (!("start".equals(action) || "update".equals(action) || "end".equals(action))) return null;
        if (!("exam".equals(kind) || "project".equals(kind)) || key == null
                || !key.matches("(exam|project):[A-Za-z0-9._:-]{1,100}") || !key.startsWith(kind + ":")) return null;
        Long end = seconds(data.get("liveEnd"));
        Long expiry = number(data.get("liveExpiresAt"));
        Long start = data.containsKey("liveStart") ? seconds(data.get("liveStart")) : 0L;
        String arabic = data.get("liveArabic");
        if (end == null || expiry == null || start == null || !("0".equals(arabic) || "1".equals(arabic)) || (!"end".equals(action) && end * 1000L <= nowMs)) return null;
        if (expiry <= nowMs || expiry > nowMs + 24L * 60 * 60 * 1000) return null;
        return new MirasLiveFcmState(action, key, new MirasLiveLogic.Item(kind, key, start * 1000L, end * 1000L), expiry, "1".equals(arabic));
    }

    private static Long seconds(String value) {
        Long parsed = number(value);
        return parsed != null && parsed >= 1_600_000_000L && parsed <= 4_102_444_800L ? parsed : null;
    }

    private static Long number(String value) {
        if (value == null || !value.matches("[0-9]{1,16}")) return null;
        try { return Long.parseLong(value); } catch (NumberFormatException invalid) { return null; }
    }
}
