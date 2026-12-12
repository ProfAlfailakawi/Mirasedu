/**
 * بطاقة الاختبار/المشروع على أندرويد: الصفحة تمرّر إلى إضافة Capacitor «MirasLive» (google/android) مواعيد الطالب فقط
 * (النوع، المفتاح، وقت الفتح والنهاية). لا عنوان ولا مقرر ولا اسم ولا درجة تغادر الصفحة.
 * القواعد نفسها في الخادم (src/server/live/miras-live.ts) وفي iPhone: الإضافة تطبّق نافذة العرض.
 * الاختبار: يظهر من max(الفتح - ساعة، النهاية - 7 ساعات) إلى النهاية. المشروع: من النهاية - 6 ساعات.
 */
import { readDemoSessionId } from "./shared/demo-transport";
import { isReturnedSubmission as isReturned, latestSubmission as latest, liveEndMs, liveStartMs, parseLiveMs as parse, SAFE_ID } from "./shared/miras-live-rules";

export { liveEndMs, liveStartMs };

export type MirasLiveItem = { kind: "exam" | "project"; key: string; startsMs: number | null; endMs: number };

export const EXAM_LEAD_MS = 3600_000;
export const WINDOW_MAX_MS = 7 * 3600_000;
export const PROJECT_WINDOW_MS = 6 * 3600_000;

/** Every exam/project moment that can still say something, soonest end first. Moments past their end are dropped. */
export function buildMirasLiveItems(state: any, nowMs: number): MirasLiveItem[] {
  const subs: any[] = Array.isArray(state?.submissions) ? state.submissions : [];
  const out: MirasLiveItem[] = [];
  for (const e of (Array.isArray(state?.exams) ? state.exams : []).slice(0, 200)) {
    const id = String(e?.id ?? "");
    if (!SAFE_ID.test(id)) continue;
    const endMs = liveEndMs(e?.close);
    if (!endMs || endMs <= nowMs) continue;
    const sub = latest(subs, "exam", id);
    if (sub && !isReturned(sub)) continue;
    out.push({ kind: "exam", key: `exam:${id}`, startsMs: liveStartMs(e?.open) || null, endMs });
  }
  for (const p of (Array.isArray(state?.projects) ? state.projects : []).slice(0, 200)) {
    const id = String(p?.id ?? "");
    if (!SAFE_ID.test(id)) continue;
    const sub = latest(subs, "project", id);
    const returned = !!sub && isReturned(sub);
    if (sub && !returned) continue;
    const close = liveEndMs(p?.closeDate || p?.dueDate);
    const ext = parse(p?.myExtensionUntil);
    let endMs = ext > close && ext > nowMs ? ext : close;
    if (returned) {
      endMs = liveEndMs(p?.dueDate || p?.closeDate);
      // The teacher's resubmission window after a return: the card follows it while it is still running.
      const until = parse((sub as any)?.returnExceptionUntil);
      if (until > nowMs && until > endMs) endMs = until;
    }
    if (!endMs || endMs <= nowMs) continue;
    out.push({ kind: "project", key: `project:${id}`, startsMs: null, endMs });
  }
  return out.sort((a, b) => a.endMs - b.endMs).slice(0, 20);
}

type LivePlugin = { sync?: (o: { items: unknown[]; locale: string }) => unknown; clear?: () => unknown };

function plugin(): LivePlugin | null {
  try {
    if (typeof window === "undefined") return null;
    const cap = (window as any).Capacitor;
    if (!cap?.isNativePlatform?.() || cap.getPlatform?.() !== "android") return null;
    return (cap.Plugins?.MirasLive as LivePlugin) ?? null;
  } catch {
    return null;
  }
}

function quiet(call: () => unknown) {
  try {
    const r = call() as { catch?: (fn: () => void) => unknown } | undefined;
    if (r && typeof r.catch === "function") r.catch(() => {});
  } catch {
    /* the card is an extra: it never fails the page */
  }
}

/** Students only, never in the demo sandbox. Never throws. */
export function syncMirasAndroidLive(state: any, locale = "ar") {
  try {
    const p = plugin();
    if (!p?.sync || readDemoSessionId()) return;
    const items = buildMirasLiveItems(state, Date.now());
    quiet(() => p.sync!({ items, locale: locale === "en" ? "en" : "ar" }));
  } catch {
    /* ignore */
  }
}

/** Signed out or another account: nothing of the last person stays in the notification shade. */
export function clearMirasAndroidLive() {
  const p = plugin();
  if (p?.clear) quiet(() => p.clear!());
}
