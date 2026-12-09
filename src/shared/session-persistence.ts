/*
 * حفظ الجلسة في المتصفح: متى تُكتب، ومتى تُمحى — ومتى لا تُمسّ.
 *
 * كان «قفل البصمة» بعد غيابٍ يزيد على ٩٠ دقيقة يُفرغ الجلسة من الذاكرة، ثم
 * يمحوها أثرُ الحفظ في App.tsx من localStorage لأنه يرى الجلسة فارغة. فالقفل
 * كان خروجًا كاملًا: من ألغى نافذة Face ID أو لم تظهر له وجد نفسه خارج حسابه
 * ويحتاج كلمة المرور. وهذا ما وصفه صاحب المنتج: «كل ما اطلع من البرنامج يسوي
 * تسجيل خروج للطالب والمعلم، وانا معلم مفعل البصمة».
 *
 * القفل الآن قفلٌ لا خروج: الجلسة المحفوظة تبقى ما دام القفل قائمًا، وتُفتح
 * بالبصمة (أو بكلمة المرور) فيُكتب فوقها ما يصدره الخادم. ولا تُمحى إلا بخروجٍ
 * صريح أو برفض الخادم لها (401) — وكلاهما يمحوها بنفسه صراحةً.
 *
 * وجلسة «جهاز عام» قصيرة العمر عمدًا: مكانها sessionStorage وحده، فلا تُكتب
 * في localStorage أبدًا (فتعيش بعد إغلاق المتصفح على جهازٍ ليس لصاحبها).
 */

export const MIRAS_STUDENT_SESSION_STORAGE_KEY = "miras_student_session";
export const MIRAS_TEACHER_SESSION_STORAGE_KEY = "miras_teacher_session";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function persistSessionToStorage(
  role: "student" | "teacher",
  session: any,
  options: { locked: boolean },
  storage: StorageLike = localStorage,
): void {
  const key =
    role === "student"
      ? MIRAS_STUDENT_SESSION_STORAGE_KEY
      : MIRAS_TEACHER_SESSION_STORAGE_KEY;
  try {
    if (session) {
      if (role === "teacher" && session.publicDeviceSession === true) {
        storage.removeItem(key);
        return;
      }
      storage.setItem(key, JSON.stringify(session));
      return;
    }
    // جلسة فارغة في الذاكرة لأن قفل البصمة قائم: المحفوظة تبقى لتُفتح.
    if (options.locked) return;
    storage.removeItem(key);
  } catch {
    /* تخزين محجوب: لا يتعطّل شيء. */
  }
}
