/**
 * Push privacy (Dec 2026).
 *
 * A push reaches a lock screen, so it carries only words about WHAT KIND of
 * event happened. Names, exam/project titles, grades, reasons, codes and any
 * text a teacher typed stay on the server: they live in the in-app inbox (behind
 * login) and the app fetches them after the user opens it.
 *
 * Everything here is pure (no db, no network) so tests can drive it directly.
 * `notifyUsers` in server.ts still computes `notificationId`, the dedupe key and
 * the inbox copy from the ORIGINAL title/body; only the outgoing push text and
 * data are rewritten, at the last step before APNs/FCM.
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

export function pushTextFor(type: unknown, role: PushRole): PushText {
  const key = String(type || "").trim();
  const rule = key ? RULES.find((r) => r.match.test(key)) : undefined;
  if (!rule) return { ...PUSH_FALLBACK };
  return { ...(String(role) === "student" ? rule.student : rule.teacher) };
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
  // Tells the web app the push text is generic, so it must show the inbox copy
  // (full detail, fetched behind login) instead of the push text.
  out.pushPrivacy = "1";
  return out;
}

export interface OutgoingPush extends PushText {
  data: Record<string, string>;
}

export function buildOutgoingPush(
  eventData: Record<string, any>,
  role: PushRole,
): OutgoingPush {
  const text = pushTextFor(eventData?.type, role);
  return { ...text, data: pushDataFor(eventData) };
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
      "thread-id": String(custom.courseCode || custom.type || "miras"),
    },
    ...custom,
  });
}
