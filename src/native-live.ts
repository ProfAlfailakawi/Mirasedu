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

type LivePlugin = { sync?: (o: { items: unknown[]; locale: string }) => Promise<{ shown?: boolean }> | unknown; getFcmToken?: () => Promise<{ token?: string; canPost?: boolean }>; clear?: () => unknown };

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
    const studentId = String(state?.student?.id || "").trim();
    const items = buildMirasLiveItems(state, Date.now());
    const normalizedLocale = locale === "en" ? "en" : "ar";
    Promise.resolve(p.sync({ items, locale: normalizedLocale })).then(() => {
      if (studentId && p.getFcmToken) void registerMirasAndroidFcm(p, items, normalizedLocale, studentId);
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

let androidFcmRegistration = "";
let androidFcmRegistrationInFlight: Promise<void> | null = null;
let androidFcmGeneration = 0;
let androidFcmNextAttemptAt = 0;
async function registerMirasAndroidFcm(p: LivePlugin, items: MirasLiveItem[], locale: string, studentId: string) {
  if (androidFcmRegistrationInFlight) return androidFcmRegistrationInFlight;
  if (Date.now() < androidFcmNextAttemptAt) return;
  androidFcmNextAttemptAt = Date.now() + 60_000;
  const generation = androidFcmGeneration;
  androidFcmRegistrationInFlight = registerMirasAndroidFcmOnce(p, items, locale, studentId, generation).finally(() => {
    androidFcmRegistrationInFlight = null;
  });
  return androidFcmRegistrationInFlight;
}

async function registerMirasAndroidFcmOnce(p: LivePlugin, items: MirasLiveItem[], locale: string, studentId: string, generation: number) {
  try {
    const result = await p.getFcmToken?.();
    const token = String(result?.token || "");
    if (generation !== androidFcmGeneration) return;
    if (result?.canPost !== true) return;
    if (token.length < 80 || token.length > 4096 || !/^[A-Za-z0-9_:-]+$/.test(token)) return;
    const signature = `${studentId}:${token}:${locale}`;
    if (androidFcmRegistration === signature) return;
    const storage = window.localStorage;
    let deviceId = storage.getItem("miras.live.android.device");
    if (!deviceId) {
      deviceId = `android-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 18)}`;
      storage.setItem("miras.live.android.device", deviceId);
    }
    const now = Date.now();
    const active = items.filter((item) => {
      if (item.endMs <= now) return false;
      const showFrom = item.kind === "exam"
        ? Math.max(item.startsMs ? item.startsMs - EXAM_LEAD_MS : Number.NEGATIVE_INFINITY, item.endMs - WINDOW_MAX_MS)
        : item.endMs - PROJECT_WINDOW_MS;
      return showFrom <= now;
    }).sort((a, b) => a.endMs - b.endMs)[0];
    const response = await fetch("/api/miras-live/start-token", {
      method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ fcmToken: token, deviceId, arabic: locale !== "en", follows: active?.key || "" }),
    });
    if (response.ok && generation === androidFcmGeneration) androidFcmRegistration = signature;
  } catch {
    /* FCM registration is optional; the local card still works. */
  }
}

/** Signed out or another account: nothing of the last person stays in the notification shade. */
export function clearMirasAndroidLive() {
  androidFcmGeneration += 1;
  androidFcmRegistration = "";
  androidFcmNextAttemptAt = 0;
  const p = plugin();
  if (p?.clear) quiet(() => p.clear!());
  let deviceId: string | null = null;
  try { deviceId = typeof window !== "undefined" ? window.localStorage.getItem("miras.live.android.device") : null; } catch {}
  if (deviceId && p?.getFcmToken) {
    void p.getFcmToken().then(({ token }) => {
      if (token) return fetch("/api/miras-live/start-token/remove", {
        method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId, fcmToken: token }),
      });
    }).catch(() => {});
  }
}


/** Report only measured bytes from the active upload. File names and account data stay on the page. */
export function createMirasUploadLive(size: number) {
  const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "";
  let lastAt = 0;
  let lastPercent = -1;
  let ended = false;
  function send(phase: "uploading" | "securing" | "done" | "failed", loaded: number) {
    if (!id || !Number.isFinite(size) || size < 1024 * 1024 || ended || typeof window === "undefined" || !Number.isFinite(loaded)) return;
    const percent = Math.max(0, Math.min(100, Math.floor(loaded / size * 100)));
    const now = Date.now();
    if (phase === "uploading" && (percent === lastPercent || now - lastAt < 3000)) return;
    lastAt = now;
    lastPercent = percent;
    if (phase === "done" || phase === "failed") ended = true;
    const message = { kind: "upload-progress", id, phase, percent, locale: navigator.language.startsWith("en") ? "en" : "ar" };
    try {
      const shell = (window as any).webkit?.messageHandlers?.nativeShell;
      if (shell) shell.postMessage(message);
      else {
        const cap = (window as any).Capacitor;
        if (cap?.getPlatform?.() === "android") quiet(() => cap.Plugins?.MirasLive?.upload?.(message));
      }
    } catch { /* Native activity is optional. */ }
  }
  return {
    progress(loaded: number) { send(loaded >= size ? "securing" : "uploading", loaded); },
    finish(ok: boolean) { send(ok ? "done" : "failed", ok ? size : 0); },
  };
}
