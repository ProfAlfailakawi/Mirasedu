package kw.edu.mirasedu.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertFalse;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class MirasLiveLogicTest {
    private static final long H = 3600_000L;
    private static final long NOW = 1_800_000_000_000L;

    private static MirasLiveLogic.Item exam(String key, long start, long end) { return new MirasLiveLogic.Item("exam", key, start, end); }
    private static MirasLiveLogic.Item project(String key, long end) { return new MirasLiveLogic.Item("project", key, 0, end); }

    @Test public void uploadAcceptsOnlyTheTrustedHttpsOrigin() {
        assertTrue(MirasLiveLogic.trustedUploadOrigin("https://mirasedu.web.app/projects"));
        assertTrue(MirasLiveLogic.trustedUploadOrigin("https://mirasedu.web.app:443/"));
        assertFalse(MirasLiveLogic.trustedUploadOrigin("http://mirasedu.web.app/"));
        assertFalse(MirasLiveLogic.trustedUploadOrigin("https://mirasedu.web.app.evil.example/"));
        assertFalse(MirasLiveLogic.trustedUploadOrigin("https://mirasedu.web.app@evil.example/"));
        assertFalse(MirasLiveLogic.trustedUploadOrigin("https://mirasedu.web.app:444/"));
        assertFalse(MirasLiveLogic.trustedUploadOrigin(null));
    }

    @Test public void examShowsAnHourBeforeOpeningButNeverMoreThanSevenHoursBeforeClose() {
        MirasLiveLogic.Item e = exam("exam:a", NOW + 2 * H, NOW + 4 * H);
        assertEquals(NOW + H, MirasLiveLogic.showFrom(e));
        assertNull(MirasLiveLogic.select(Collections.singletonList(exam("exam:a", NOW + 3 * H, NOW + 5 * H)), NOW));
        MirasLiveLogic.Item longWindow = exam("exam:l", NOW - 100 * H, NOW + 100 * H);
        assertEquals(NOW + 93 * H, MirasLiveLogic.showFrom(longWindow));
        assertNull(MirasLiveLogic.select(Collections.singletonList(longWindow), NOW));
        assertEquals(longWindow, MirasLiveLogic.select(Collections.singletonList(longWindow), NOW + 94 * H));
    }

    @Test public void examWithoutOpenShowsInTheLastSevenHours() {
        MirasLiveLogic.Item e = exam("exam:n", 0, NOW + 6 * H);
        assertEquals(e, MirasLiveLogic.select(Collections.singletonList(e), NOW));
        assertNull(MirasLiveLogic.select(Collections.singletonList(exam("exam:n", 0, NOW + 8 * H)), NOW));
    }

    @Test public void projectShowsInTheLastSixHours() {
        assertEquals(NOW - 0, MirasLiveLogic.showFrom(project("project:p", NOW + 6 * H)) );
        assertNull(MirasLiveLogic.select(Collections.singletonList(project("project:p", NOW + 7 * H)), NOW));
        assertTrue(MirasLiveLogic.select(Collections.singletonList(project("project:p", NOW + 5 * H)), NOW) != null);
    }

    @Test public void followsTheSoonestEndAndDropsFinishedOnes() {
        MirasLiveLogic.Item a = project("project:a", NOW + 5 * H), b = exam("exam:b", NOW - H, NOW + 2 * H), gone = project("project:g", NOW - 1);
        assertEquals(b, MirasLiveLogic.select(Arrays.asList(a, gone, b), NOW));
        assertNull(MirasLiveLogic.select(Collections.singletonList(gone), NOW));
        assertNull(MirasLiveLogic.select(Collections.<MirasLiveLogic.Item>emptyList(), NOW));
    }

    @Test public void waitingToOpenAndWords() {
        MirasLiveLogic.Item e = exam("exam:w", NOW + H / 2, NOW + 3 * H);
        assertTrue(MirasLiveLogic.waitingToOpen(e, NOW));
        assertFalse(MirasLiveLogic.waitingToOpen(e, NOW + H));
        assertEquals("يبدأ بعد", MirasLiveLogic.line(e, NOW, true));
        assertEquals("Ends in", MirasLiveLogic.line(e, NOW + H, false));
        assertEquals("اختبار", MirasLiveLogic.title(e, true));
        assertEquals("Project", MirasLiveLogic.title(project("project:x", NOW + H), false));
    }

    @Test public void countdownExpiresAtRealBoundary() {
        MirasLiveLogic.Item e = exam("exam:w", NOW + H / 2, NOW + 3 * H);
        assertEquals(H / 2, MirasLiveLogic.timeoutMs(e, NOW));
        assertEquals(2 * H, MirasLiveLogic.timeoutMs(e, NOW + H));
        assertEquals(1L, MirasLiveLogic.timeoutMs(e, NOW + 3 * H));
    }
}
