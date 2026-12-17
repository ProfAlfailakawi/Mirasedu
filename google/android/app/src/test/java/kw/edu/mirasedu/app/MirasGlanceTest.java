package kw.edu.mirasedu.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

public class MirasGlanceTest {
    /** 2027-01-10 11:00 in Kuwait, a Sunday. */
    private static final long NOW = 1799568000000L;
    private static final long S = NOW / 1000;

    private static MirasGlance reading() throws Exception {
        return MirasGlance.parse(new JSONObject("{\"role\":\"student\",\"waiting\":0,\"courses\":[{\"code\":\"ET1\",\"name\":\"مقرر\"}],\"items\":["
            + "{\"id\":\"project:p\",\"kind\":\"project\",\"course\":\"ET1\",\"end\":" + (S + 4 * 86400) + ",\"due\":" + (S + 3 * 86400) + "},"
            + "{\"id\":\"exam:e\",\"kind\":\"exam\",\"course\":\"ET1\",\"start\":" + (S + 3600) + ",\"end\":" + (S + 7200) + "}]}"));
    }

    @Test public void sortsAndNamesWhatIsAhead() throws Exception {
        MirasGlance g = reading();
        assertEquals(0, MirasGlance.weekday(NOW));
        assertEquals("مقرر", g.courseName("ET1"));
        assertEquals("exam:e", g.exams(NOW).get(0).id);
        assertEquals("يبدأ اليوم · 12:00", MirasGlance.when(g.exams(NOW).get(0), NOW));
        assertArrayEquals(new String[] {"3", "أيام"}, MirasGlance.ribbon(g.works(NOW).get(0), NOW, false));
        assertEquals("اختبار · تسليم", MirasGlance.weekLine(g.week(NOW)));
        assertTrue(g.exams(NOW + 7200_000L).isEmpty());
    }

    @Test public void movesOnlyForward() throws Exception {
        for (long at : MirasGlance.moments(reading(), NOW)) assertTrue(at > NOW);
        assertNull(MirasGlance.parse(new JSONObject()));
    }
}
