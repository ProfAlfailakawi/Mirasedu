/**
 * جسر الغلاف الأصلي لتطبيق Apple (apple/ios/App/App/NativeShell.swift) لحساب الطالب.
 *
 * المعلم ينشر وجهاته بأزرار الشريط السفلي في الصفحة (button.miras-dock-item[data-dock-id]).
 * واجهة الطالب بلا شريط سفلي (تنقّلها بطاقات وأزرار داخل الصفحة)، فتنشر الصفحة وجهاتها هنا
 * بالعقد نفسه الذي تقرؤه القشرة: قائمة وجهات + الوجهة النشطة + شارات. القشرة لا تقرّر ما
 * يحق لأحد فتحه: تعرض ما أعلنته الصفحة، وعند الاختيار تستدعي `go(id)` فتنفّذ الصفحة
 * الدالة نفسها التي ينفّذها زرّها. الأدوار والمسارات والصلاحيات تبقى في الصفحة والخادم.
 *
 * في المتصفح لا أثر لشيء من هذا: لا أحد يقرأ هذه الخانات.
 */
export type NativeNavItem = {
  id: string;
  label: string;
  /** شارة التنبيهات غير المقروءة؛ 0 = بلا شارة. */
  badge?: number;
  /** يظهر في شريط تبويبات iPhone (أربعة على الأكثر)؛ الباقي تحت «المزيد». */
  tab?: boolean;
};

export type NativeNavState = {
  role: "student";
  /** عنوان قسم الشريط الجانبي (iPad والماك). */
  section: string;
  items: NativeNavItem[];
  active: string | null;
  /** يعرض البحث السريع (⌘K) في الشريط الجانبي وقائمة «المزيد». */
  search: boolean;
  /**
   * شاشة اختبار مراقب (كاميرا / SEB): تنشر الصفحة قائمة فارغة فتخفي القشرة نفسها كلها
   * ويعود الاختبار إلى ما كان عليه قبل القشرة تماماً: صفحة بكامل الشاشة بلا تبويبات.
   */
  locked: boolean;
};

export type NativeNavActions = { go: (id: string) => void; search?: () => void };

export type StudentNavInput = {
  /** داخل مساحة الطالب (جلسة طالب + عرض مساحة العمل). */
  inWorkspace: boolean;
  /**
   * قرأت الصفحة بيانات الطالب من الخادم. قبلها لا تُنشر قائمة: التطبيق المثبّت يفتح الاختصار
   * (من أيقونة الشاشة الرئيسية وغيرها) بعد ‎0.6‎ ثانية من أول قائمة، فيجب أن تكون كاملة.
   */
  dataReady: boolean;
  /** اختبار مراقب مفتوح أو جلسة SEB: لا قشرة أصلية. */
  examLock: boolean;
  examCards: number;
  projectCards: number;
  timelineCount: number;
  unreadAlerts: number;
  alertsOpen: boolean;
  timelineOpen: boolean;
  studentTab: "overview" | "practice" | "project";
  practiceSubTab: "quizzes" | "exercises";
};

/** null = لا شيء ينشره الطالب (زائر، دخول، تفعيل، دفع، قفل جهاز، أستاذ). */
export function buildStudentNativeNav(i: StudentNavInput): NativeNavState | null {
  if (!i.inWorkspace) return null;
  const base = { role: "student" as const, section: "دراستي", search: false };
  if (i.examLock) return { ...base, items: [], active: null, locked: true };
  if (!i.dataReady) return null;
  const items: NativeNavItem[] = [{ id: "overview", label: "نظرة عامة", tab: true }];
  if (i.examCards > 0) items.push({ id: "quizzes", label: "الاختبارات", tab: true });
  if (i.projectCards > 0) items.push({ id: "projects", label: "المشاريع", tab: true });
  items.push({ id: "alerts", label: "التنبيهات", badge: Math.max(0, i.unreadAlerts | 0), tab: true });
  if (i.timelineCount > 0) items.push({ id: "timeline", label: "السجل الزمني" });
  let active: string;
  if (i.alertsOpen) active = "alerts";
  else if (i.timelineOpen && i.timelineCount > 0) active = "timeline";
  else if (i.studentTab === "project") active = "projects";
  else if (i.studentTab === "practice") active = i.practiceSubTab === "exercises" ? "projects" : "quizzes";
  else active = "overview";
  if (!items.some((it) => it.id === active)) active = "overview";
  return { ...base, search: true, items, active, locked: false };
}

/** ينشر الحالة للقشرة ويطلب منها إعادة القراءة فوراً. `null` يمسح ما نُشر. */
export function publishNativeNav(state: NativeNavState | null, actions?: NativeNavActions) {
  if (typeof window === "undefined") return;
  const w = window as any;
  w.__mirasNativeNav = state;
  w.__mirasNativeNavActions = state ? actions || null : null;
  try {
    w.__nativeShell?.refresh?.();
  } catch {
    /* القشرة غير موجودة (المتصفح) */
  }
}
