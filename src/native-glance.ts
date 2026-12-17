/*
 * ودجت أندرويد (google/android/GlanceKit): الصفحةُ صاحبةُ الجلسة تعطي الودجت مفتاحها وتسحبه.
 * المفتاحُ يُصنع ويُحفظ في التطبيق ولا يمرّ بالصفحة. ورمزُ الجلسة يُمرَّر لطلب التسجيل وحده لأن الاستضافة
 * تُسقط الكعكات، ولا يُحفظ في الودجت.
 */
type GlancePlugin = {
  enroll: (options: { owner: string; proof: Record<string, string>; headers: Record<string, string> }) => Promise<unknown>;
  clear: () => Promise<unknown>;
};

export type MirasGlanceSessions = { student: any; teacher: any; demo: boolean; storedSession: boolean };

export type MirasGlanceAction = "keep" | "clear" | { owner: string; token: string };

/** «keep» حين يكون القفلُ قد أفرغ الذاكرة والجلسةُ المحفوظة باقية: القفلُ ليس خروجاً. */
export function mirasGlanceAction({ student, teacher, demo, storedSession }: MirasGlanceSessions): MirasGlanceAction {
  if (demo) return "clear";
  const session = teacher?.authToken ? teacher : student?.authToken ? student : null;
  if (!session) return storedSession ? "keep" : "clear";
  if (session.publicDeviceSession === true || session.role === "admin") return "clear";
  const owner = session === teacher
    ? `teacher:${String(teacher.email || "").trim().toLowerCase()}`
    : `student:${String(student.id || "").trim()}`;
  return owner.endsWith(":") ? "keep" : { owner, token: String(session.authToken) };
}

function glance(): GlancePlugin | null {
  try {
    const cap = typeof window === "undefined" ? null : (window as any).Capacitor;
    return cap?.getPlatform?.() === "android" ? (cap.Plugins?.Glance as GlancePlugin) ?? null : null;
  } catch {
    return null;
  }
}

/** لا يرمي أبداً: الودجت إضافةٌ لا تُعطّل الصفحة. */
export function syncMirasGlance(sessions: MirasGlanceSessions): void {
  const plugin = glance();
  if (!plugin) return;
  const action = mirasGlanceAction(sessions);
  if (action === "keep") return;
  const done = action === "clear"
    ? plugin.clear()
    : plugin.enroll({ owner: action.owner, proof: { language: "ar" }, headers: { Authorization: `Bearer ${action.token}` } });
  void Promise.resolve(done).catch(() => {});
}
