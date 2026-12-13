package kw.edu.mirasedu.app;

import org.junit.Test;
import java.util.HashMap;
import java.util.Map;
import static org.junit.Assert.*;

public class MirasLiveFcmStateTest {
    private static final long NOW = 1_797_000_000_000L;

    private Map<String, String> data(String action) {
        Map<String, String> values = new HashMap<>();
        values.put("liveVersion", "1"); values.put("liveAction", action);
        values.put("liveKind", "exam"); values.put("liveKey", "exam:ownOpaqueId");
        values.put("liveExpiresAt", Long.toString(NOW + 60_000));
        values.put("liveStart", Long.toString((NOW + 300_000) / 1000));
        values.put("liveEnd", Long.toString((NOW + 3_600_000) / 1000));
        values.put("liveArabic", "1");
        return values;
    }

    @Test public void parsesBoundedServerDataWithoutAnyMessageText() {
        MirasLiveFcmState state = MirasLiveFcmState.parse(data("start"), NOW);
        assertNotNull(state);
        assertEquals("exam:ownOpaqueId", state.key);
        assertEquals("exam", state.item.kind);
        assertTrue(state.arabic);
        assertEquals(NOW + 60_000, state.expiresAtMs);
    }

    @Test public void rejectsMalformedOrStaleDataAndAllowsAnEndAfterItsBoundary() {
        Map<String, String> malformed = data("start");
        malformed.put("liveTitle", "secret exam title");
        malformed.put("liveKey", "exam:secret title");
        assertNull(MirasLiveFcmState.parse(malformed, NOW));

        Map<String, String> stale = data("update");
        stale.put("liveExpiresAt", Long.toString(NOW));
        assertNull(MirasLiveFcmState.parse(stale, NOW));

        Map<String, String> ended = data("end");
        ended.put("liveEnd", Long.toString((NOW - 60_000) / 1000));
        assertNotNull(MirasLiveFcmState.parse(ended, NOW));
    }

    @Test public void rejectsUnknownKindAndMismatchedKey() {
        Map<String, String> values = data("start");
        values.put("liveKind", "grades");
        assertNull(MirasLiveFcmState.parse(values, NOW));
        values.put("liveKind", "exam");
        values.put("liveKey", "project:other");
        assertNull(MirasLiveFcmState.parse(values, NOW));
    }
}
