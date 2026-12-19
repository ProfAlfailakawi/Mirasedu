/**
 * Push text (Dec 2026, detail restored Dec 19).
 *
 * A push is one short, readable line: an icon + short title, then one line of
 * detail (who, which exam/course, how much) so the owner does not need to open
 * the app. The text is built from the ORIGINAL bell title/body plus a few
 * server-resolved hints (course name, exam title). When the data needed for a
 * type is missing, the old generic words (RULES below) are used instead.
 *
 * Two boundaries stay: a grade never reaches a student's lock screen unless it
 * is published to them, and a student never sees the word "غش" (cheating).
 * Raw push data stays an id-only whitelist. No new events are added here: this
 * only rewrites the text of pushes that were already sent.
 *
 * Everything here is pure (no db, no network) so tests can drive it directly.
 * `notifyUsers` in server.ts still computes `notificationId`, the dedupe key and
 * the inbox copy from the ORIGINAL title/body.
 */

export type PushRole = "student" | "teacher" | "admin" | string;

export interface PushText {
  title: string;
  body: string;
}

export const PUSH_FALLBACK: PushText = {
  title: "تنبيه جديد من مِراس",
  body: "لديك تنبيه جديد. افتح مِراس للاطلاع على التفاصيل.",
};

type Rule = {
  match: RegExp;
  student: PushText;
  teacher: PushText;
};

const t = (title: string, body: string): PushText => ({ title, body });

// First match wins. Matching looks at the event `type` only, never at the text.
const RULES: Rule[] = [
  {
    match: /^grade(_|$)|^exam_grade|grade_released|score/i,
    student: t("درجة جديدة", "تتوفر درجة جديدة في أحد مقرراتك. افتح مِراس للاطلاع عليها."),
    teacher: t("تحديث الدرجات", "لديك تحديث جديد في الدرجات. افتح مِراس للاطلاع عليه."),
  },
  {
    match: /^code_integrity$/i,
    student: t("تحديث الحساب", "يوجد تحديث على حسابك. افتح مِراس للاطلاع على التفاصيل."),
    teacher: t("تنبيه أكواد الانضمام", "لديك تنبيه جديد على أكواد الانضمام. افتح مِراس لمراجعته."),
  },
  {
    match: /exam_cheating|exam_integrity|exam_warning|exam_exited|exam_withdrawn|seb_exit/i,
    student: t("تحديث على اختبارك", "يوجد تحديث على اختبارك. افتح مِراس للاطلاع على التفاصيل."),
    teacher: t("تنبيه نزاهة", "لديك تنبيه نزاهة جديد في الاختبارات. افتح مِراس لمراجعته."),
  },
  {
    match: /^exercise/i,
    student: t("التمارين", "لديك تحديث جديد في التمارين. افتح مِراس للاطلاع عليه."),
    teacher: t("التمارين", "لديك تحديث جديد في التمارين. افتح مِراس للاطلاع عليه."),
  },
  {
    match: /^exam(_|$)|^quiz/i,
    student: t("الاختبارات", "لديك تحديث جديد في الاختبارات. افتح مِراس للاطلاع عليه."),
    teacher: t("الاختبارات", "لديك تحديث جديد في الاختبارات. افتح مِراس للاطلاع عليه."),
  },
  {
    match: /^project|deadline|submission_returned|^assignment/i,
    student: t("المشاريع والتسليمات", "لديك تحديث جديد في المشاريع أو التسليمات. افتح مِراس للاطلاع عليه."),
    teacher: t("المشاريع والتسليمات", "لديك تحديث جديد في المشاريع أو التسليمات. افتح مِراس للاطلاع عليه."),
  },
  {
    match: /password/i,
    student: t("تحديث الحساب", "يوجد تحديث على حسابك. افتح مِراس للاطلاع على التفاصيل."),
    teacher: t("طلب جديد", "لديك طلب جديد بانتظار المراجعة. افتح مِراس للاطلاع عليه."),
  },
  {
    match: /login_blocked|^access_|course_student_|course_activation|assigned_code|device/i,
    student: t("تحديث الحساب", "يوجد تحديث على حسابك. افتح مِراس للاطلاع على التفاصيل."),
    teacher: t("تنبيه حساب", "لديك تنبيه جديد على أحد حسابات الطلاب. افتح مِراس لمراجعته."),
  },
  {
    match: /^course|student_registered|code_used/i,
    student: t("تحديث المقرر", "يوجد تحديث على أحد مقرراتك. افتح مِراس للاطلاع على التفاصيل."),
    teacher: t("تحديث المقرر", "يوجد تحديث على أحد مقرراتك. افتح مِراس للاطلاع على التفاصيل."),
  },
];

export function genericPushTextFor(type: unknown, role: PushRole): PushText {
  const key = String(type || "").trim();
  const rule = key ? RULES.find((r) => r.match.test(key)) : undefined;
  if (!rule) return { ...PUSH_FALLBACK };
  return { ...(String(role) === "student" ? rule.student : rule.teacher) };
}

export const pushTextFor = genericPushTextFor;

const clip = (text: string, max: number) => {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};
const dot = (...parts: Array<unknown>) =>
  parts
    .map((p) => String(p ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ");
const line = (title: string, body: string): PushText => ({
  title: clip(title, 60),
  body: clip(body, 140),
});

export interface PushOriginal {
  title?: string;
  body?: string;
  /** Resolved on the server from courseCode/sectionCode (display name). */
  courseName?: string;
  /** Resolved on the server from examId. */
  examTitle?: string;
}

/**
 * Short Arabic "when" for the new exam/project/exercise push: «الأحد ١٠:٠٠»
 * when it opens in the future, otherwise «حتى الخميس» from the close/due date.
 * Date-only values show the weekday alone. Empty string when nothing usable.
 */
export function shortWhenText(
  open: unknown,
  close: unknown,
  now: number = Date.now(),
): string {
  const parse = (v: unknown) => {
    const raw = String(v ?? "").trim();
    if (!raw) return null;
    const ms = new Date(raw).getTime();
    if (!Number.isFinite(ms)) return null;
    return { ms, hasTime: /T\d{2}:\d{2}|\d:\d{2}/.test(raw) && !/T00:00(:00(\.000)?)?(Z|\+00:00)?$/.test(raw) };
  };
  const fmt = (d: { ms: number; hasTime: boolean }) => {
    const day = new Intl.DateTimeFormat("ar-KW-u-nu-arab", {
      timeZone: "Asia/Kuwait",
      weekday: "long",
    }).format(d.ms);
    if (!d.hasTime) return day;
    const time = new Intl.DateTimeFormat("ar-KW-u-nu-arab", {
      timeZone: "Asia/Kuwait",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d.ms);
    return `${day} ${time}`;
  };
  const o = parse(open);
  if (o && o.ms > now + 60_000) return fmt(o);
  const c = parse(close);
  if (c && c.ms > now) return `حتى ${fmt(c)}`;
  return "";
}

/**
 * Detailed lock-screen text for one event, or null when the data needed for
 * this type is missing (the caller then falls back to the generic text).
 */
export function detailedPushText(
  eventData: Record<string, any>,
  role: PushRole,
  original: PushOriginal = {},
): PushText | null {
  const type = String(eventData?.type || "").trim();
  const title = String(original.title || "").trim();
  const body = String(original.body || "").trim();
  const course = String(original.courseName || "").trim();
  const isStudent = String(role) === "student";
  if (!type || !body) return null;

  // Free notice a teacher typed for a course.
  if (String(eventData.teacherNotice || "") === "1") {
    const text = title && !body.startsWith(title) ? `${title}: ${body}` : body;
    return line(`📢 ${course || title || "مِراس"}`, text);
  }

  if (isStudent) {
    let m: RegExpMatchArray | null;
    if (/^grade_(new|updated|released)$|^exam_grade$/.test(type)) {
      if (String(eventData.gradeHidden || "") === "1")
        return line("📊 نتيجة جديدة", body.split(":")[0]);
      const idx = body.lastIndexOf(":");
      if (idx < 1) return null;
      return line("📊 درجتك", dot(body.slice(0, idx), body.slice(idx + 1)));
    }
    if (type === "exam_result") {
      m = body.match(/^تم تسليم (.+?) وحفظ/);
      if (!m) return null;
      return line("✅ تم التسليم", dot(m[1], eventData.pushScore));
    }
    if (type === "exam_cheating_attempt") {
      m = body.match(/^تم إيقاف (.+?) بسبب/);
      return line(m ? `⛔ أُوقف ${m[1]}` : "⛔ أُوقف اختبارك", "سُجّلت مخالفة");
    }
    if (type === "exam_withdrawn") {
      m = body.match(/^تم حفظ (.+?)(?: ورصد| وإغلاق|\.|$)/);
      if (!m) return null;
      return line("🚪 حُفظ الانسحاب", m[1]);
    }
    if (type === "submission_returned") {
      const what = String(eventData.activityTitle || "").trim();
      if (!what) return null;
      const until = String(eventData.untilText || "").trim();
      return line("↩️ أُعيد لك", dot(what, until ? `حتى ${until}` : ""));
    }
    if (type === "deadline_extension") {
      m = body.match(/«(.+?)» حتى (.+?)\.(?:\s|$)/);
      if (!m) return null;
      return line("⏳ تمديد", dot(m[1], `حتى ${m[2]}`));
    }
    if (type === "exam_available") {
      m = body.match(/^تم نشر (.+?) لمقرر/);
      if (!m) return null;
      return line("📝 اختبار جديد", dot(m[1], course, eventData.whenText));
    }
    if (type === "project_available") {
      m = body.match(/^تم نشر (.+?) لمقرر/);
      if (!m) return null;
      return line("📝 مشروع جديد", dot(m[1], course, eventData.whenText));
    }
    if (type === "exercise_available") {
      m = body.match(/^تم نشر (.+)$/);
      if (!m) return null;
      return line("📝 واجب جديد", dot(m[1], course, eventData.whenText));
    }
    if (type === "exam_reminder") {
      m = body.match(/^(.+?): (.+?) •/);
      if (!m) return null;
      return line("⏰ تذكير", dot(m[1], m[2]));
    }
    if (type === "project_deleted") {
      m = body.match(/^تم حذف (.+?) من مقرر/);
      if (!m) return null;
      return line("🗑 حُذف مشروع", dot(m[1], course));
    }
    if (type === "course_enrolled" && course) return line(`📚 أُضفت إلى ${course}`, "أدخل كود المقرر لتفعيله");
    if (type === "course_opened" && course) return line(`📚 فُتح ${course}`, "المقرر متاح الآن");
    if (type === "course_closed" && course) return line(`📚 أُغلق ${course}`, "تعطّلت اختباراته ومشاريعه");
    if (type === "course_student_suspended" && course) return line("🔒 إيقاف مؤقت", course);
    if (type === "course_student_reactivated" && course) return line("🔒 أُعيد تفعيل المقرر", course);
    if (type === "course_activation_required" && course) return line("🔒 يلزم تفعيل المقرر", course);
    if (type === "assigned_code_deleted") return line("🔒 أُلغي رمز دخولك", course || "راجع أستاذ المقرر");
    if (type === "access_blocked") return line("👤 أُوقف حسابك مؤقتاً", "راجع أستاذ المقرر");
    if (type === "access_restored") return line("👤 أُعيد تفعيل حسابك", "يمكنك الدخول من جديد");
    if (type === "access_reset") return line("👤 أُعيد ربط جهازك", "افتح مِراس من الجهاز الجديد");
    if (type === "password_reset_ready") return line("🔐 رابط إعادة التعيين جاهز", "راجع أستاذ المقرر للحصول عليه");
    if (type === "password_changed") return line("🔐 تغيّرت كلمة مرورك", "إن لم تكن أنت فراجع أستاذ المقرر");
    if (type === "login_blocked") return line("🚫 دخول مرفوض", "جهاز غير معتمد");
    return null;
  }

  // Teacher / admin side.
  let m: RegExpMatchArray | null;
  if (type === "password_reset") {
    m = body.match(/^(.+?) طلب رابط/);
    if (!m) return null;
    return line("🔑 طلب كلمة مرور", dot(m[1], course));
  }
  if (type === "manual_password_changed") {
    m = body.match(/^(.+?): /);
    if (!m) return null;
    return line("🔑 تغيّرت كلمة مرور", m[1]);
  }
  if (type === "code_integrity") {
    const name = String(eventData.studentName || "").trim();
    if (!name) return null;
    if (/متصفح/.test(title)) return line("🚫 متصفح غير معتمد", dot(name, course));
    return line("🚫 كود مرفوض", dot(name, eventData.code, course));
  }
  if (type === "exam_cheating_attempt") {
    m = body.match(/^(.+?) حاول الغش في (.+?) \((.+)\) وتم/);
    if (!m) return null;
    return line("⚠️ محاولة غش", dot(m[1], m[2], m[3]));
  }
  if (type === "exam_exited_before_submit") {
    m = body.match(/^(.+?) انسحب أو أغلق شاشة (.+?) وتم رصد الدرجة التي وصل لها: (.+)$/);
    if (m) return line("🚪 انسحاب", dot(m[1], m[2], m[3]));
    m = body.match(/^(.+?) خرج من اختبار "(.+?)" قبل/);
    if (m) return line("🚪 خرج قبل التسليم", dot(m[1], m[2]));
    return null;
  }
  if (type === "exam_warning") {
    m = body.match(/^(.+?) حاول فتح (.+?) في جلسة أخرى/);
    if (m) return line("👥 جلسة ثانية", dot(m[1], m[2]));
    m = body.match(/^(.+?) أنهى اختبار/);
    if (m) {
      const mins = Number(eventData.minutes);
      return line("⚡ سرعة غير معتادة", dot(m[1], Number.isFinite(mins) && mins > 0 ? `${mins} دقائق` : original.examTitle));
    }
    m = body.match(/^(.+?): (.+)$/);
    if (m) return line("👁 تنبيه نزاهة", dot(m[1], title, original.examTitle));
    return null;
  }
  if (type === "exam_integrity_pulse") {
    m = body.match(/^(.+?) — (.+?): (.+)$/);
    if (!m) return null;
    return line("👁 تنبيه نزاهة", dot(m[2], m[3], m[1]));
  }
  return null;
}

// Keys the apps read from a push to route it, target it and de-duplicate it.
// All values are opaque ids/codes or the recipient's own identity, never
// display text. Anything else in the event data (student/exam names, titles,
// scores, reasons, activation codes, free text) is dropped from the push.
const PUSH_DATA_KEYS = [
  "type",
  "notificationId",
  "eventId",
  "messageId",
  "sentAt",
  "link",
  "courseCode",
  "sectionCode",
  "activityId",
  "examId",
  "projectId",
  "submissionId",
  "exerciseId",
  "requestId",
  "studentId",
  "userId",
  "teacherEmail",
  "targetRole",
  "role",
  "notifyStudents",
  "targetStudents",
] as const;

const SAFE_TYPE = /^[A-Za-z0-9_.:-]{1,60}$/;

export function pushDataFor(data: Record<string, any>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of PUSH_DATA_KEYS) {
    const value = data?.[key];
    if (value === undefined || value === null) continue;
    out[key] = String(value);
  }
  // `type` can be typed by a teacher on the free course-notice route.
  if (out.type && !SAFE_TYPE.test(out.type)) out.type = "course";
  // Tells the web app not to put the push text in its local bell: the inbox copy
  // (full detail, fetched behind login) stays the source of truth.
  out.pushPrivacy = "1";
  return out;
}

export interface OutgoingPush extends PushText {
  data: Record<string, string>;
}

const THREADED_TYPES = /^(exam_warning|exam_integrity_pulse)$/;

export function buildOutgoingPush(
  eventData: Record<string, any>,
  role: PushRole,
  original: PushOriginal = {},
): OutgoingPush {
  const text =
    detailedPushText(eventData, role, original) ||
    genericPushTextFor(eventData?.type, role);
  const data = pushDataFor(eventData);
  // One lock-screen stack per exam for the repeating integrity alerts.
  if (THREADED_TYPES.test(String(eventData?.type || "")) && eventData?.examId) {
    data.pushThread = `exam-${String(eventData.examId).slice(0, 80)}`;
  }
  return { ...text, data };
}

export function stringifyFcmData(
  data: Record<string, any>,
  title: string,
  body: string,
) {
  const out: Record<string, string> = {};
  Object.entries({ ...data, title, body }).forEach(([key, value]) => {
    if (value !== undefined && value !== null) out[key] = String(value);
  });
  if (!out.link) out.link = "/";
  return out;
}

export function buildApnsPayload(
  title: string,
  body: string,
  data: Record<string, any> = {},
): string {
  const custom = stringifyFcmData(data, title, body);
  return JSON.stringify({
    aps: {
      alert: { title, body },
      sound: "default",
      category: "MIRAS_ALERT",
      "thread-id": String(custom.pushThread || custom.courseCode || custom.type || "miras"),
    },
    ...custom,
  });
}
