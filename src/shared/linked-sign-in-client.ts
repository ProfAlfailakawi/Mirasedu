/**
 * «حسابٌ واحد» في المتصفح والتطبيق: نداءات الخادم وجسر ورقة الدخول في تطبيق iPhone.
 *
 * - في المتصفح: الخادم يعيد رابط المزوّد و`bind` (سرٌّ لهذا التبويب). نحفظ `bind` في
 *   sessionStorage ثم ننتقل؛ صفحة العودة تقرؤه وتمحوه، فعودةٌ مزروعة في متصفحٍ آخر لا تكتمل.
 * - في تطبيق iPhone (iOS 17.4+): الصفحة تولّد verifier وتسجّل challenge = SHA-256(verifier)
 *   عند الخادم، ثم تطلب من التطبيق فتح ورقة ASWebAuthenticationSession. الورقة تعيد كوداً
 *   لمرة واحدة لا يُصرف إلا مع الـverifier الذي بقي في هذه الصفحة.
 * - Android وتطبيق Mac ونسخ iPhone الأقدم: لا أزرار (لا ورقة آمنة لها هنا بعد).
 */
import {
  IDENTITY_TICKET_STORAGE_KEY,
  IDENTITY_TOKEN_PATTERN,
  IDENTITY_BIND_STORAGE_KEY,
  isIdentityOutcome,
  isIdentityProvider,
  type IdentityOutcome,
  type IdentityProvider,
} from "./linked-sign-in";

export type IdentitySurface = "web" | "ios-sheet" | "none";

export type IdentityEnv = {
  userAgent: string;
  capacitorNative: boolean;
  iosSheetBridge: boolean;
};

/** أين تظهر الأزرار. دالة نقية تُختبر بلا متصفح. */
export function identitySurface(env: IdentityEnv): IdentitySurface {
  if (/MirasMac\//.test(env.userAgent)) return "none";
  if (env.iosSheetBridge) return "ios-sheet";
  if (env.capacitorNative) return "none";
  /* متصفح الاختبار الآمن لا يفتح نوافذ ولا يغادر الصفحة. */
  if (/SafeExamBrowser|SEB\//i.test(env.userAgent)) return "none";
  return "web";
}

type WebkitWindow = Window & {
  webkit?: { messageHandlers?: { mirasIdentity?: { postMessage: (body: unknown) => void } } };
  Capacitor?: { isNativePlatform?: () => boolean };
};

export function currentIdentityEnv(): IdentityEnv {
  if (typeof window === "undefined") return { userAgent: "", capacitorNative: false, iosSheetBridge: false };
  const w = window as WebkitWindow;
  return {
    userAgent: navigator.userAgent || "",
    capacitorNative: !!w.Capacitor?.isNativePlatform?.(),
    iosSheetBridge: !!w.webkit?.messageHandlers?.mirasIdentity,
  };
}

/** ما يحمله العنوان بعد العودة من المزوّد: `/?idp=<outcome>&provider=<p>[&kind=link]`. */
export type IdentityReturn = { outcome: IdentityOutcome; provider: IdentityProvider | null; kind: "signin" | "link" };

export function parseIdentityReturn(search: string): IdentityReturn | null {
  const params = new URLSearchParams(search);
  const outcome = params.get("idp");
  if (!isIdentityOutcome(outcome)) return null;
  const provider = params.get("provider");
  return {
    outcome,
    provider: isIdentityProvider(provider) ? provider : null,
    kind: params.get("kind") === "link" ? "link" : "signin",
  };
}

/** يُزيل معاملات العودة من العنوان دون إعادة تحميل، فلا تُعاد عند التحديث ولا تبقى في السجل. */
export function stripIdentityReturn(location: Location, history: History) {
  const url = new URL(location.href);
  for (const key of ["idp", "provider", "kind"]) url.searchParams.delete(key);
  history.replaceState(history.state, "", url.pathname + (url.search ? url.search : "") + url.hash);
}

export type StoredTicket = { ticket: string; kind: "signin" | "link"; provider: IdentityProvider };

/** تذكرة صفحة العودة: تُقرأ مرة واحدة وتُمحى فوراً. */
export function takeStoredTicket(storage: Storage | null): StoredTicket | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(IDENTITY_TICKET_STORAGE_KEY);
    storage.removeItem(IDENTITY_TICKET_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!IDENTITY_TOKEN_PATTERN.test(String(parsed?.ticket || ""))) return null;
    if (!isIdentityProvider(parsed?.provider)) return null;
    return { ticket: parsed.ticket, kind: parsed.kind === "link" ? "link" : "signin", provider: parsed.provider };
  } catch {
    return null;
  }
}

const base64url = (bytes: Uint8Array) => {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = base64url(bytes);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

export type IdentityHeaders = () => Record<string, string>;

export type IdentityApiResult = { ok: boolean; status: number; data: any; retryAfter?: number };

async function call(method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<IdentityApiResult> {
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { ...headers, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data: any = {};
    try {
      data = await res.json();
    } catch {}
    const retryAfter = Number(res.headers.get("retry-after") || 0);
    return { ok: res.ok, status: res.status, data, ...(retryAfter > 0 ? { retryAfter } : {}) };
  } catch {
    return { ok: false, status: 0, data: { code: "failed" } };
  }
}

export const fetchIdentityProviders = (headers: Record<string, string>) =>
  call("GET", "/api/auth/identity/providers", headers);
export const fetchIdentityLinks = (headers: Record<string, string>) => call("GET", "/api/auth/identity/links", headers);
export const unlinkIdentity = (provider: IdentityProvider, headers: Record<string, string>) =>
  call("DELETE", `/api/auth/identity/links/${provider}`, headers);
export const redeemIdentityTicket = (ticket: string, headers: Record<string, string>, verifier?: string) =>
  call("POST", "/api/auth/identity/redeem", headers, verifier ? { ticket, verifier } : { ticket });
export const confirmIdentityLink = (ticket: string, headers: Record<string, string>, verifier?: string) =>
  call("POST", "/api/auth/identity/link/confirm", headers, verifier ? { ticket, verifier } : { ticket });

/** رمز النتيجة من ردّ الخادم (للرسالة العربية الموحّدة). */
export function outcomeOf(result: IdentityApiResult): IdentityOutcome {
  const code = result.data?.outcome || result.data?.code;
  if (isIdentityOutcome(code)) return code;
  if (result.status === 429) return "too-many";
  return "failed";
}

/** ما ينتهي إليه بدء التدفّق: انتقالٌ تمّ، أو نتيجةٌ نعرضها، أو تذكرة من ورقة التطبيق. */
export type IdentityStartResult =
  | { kind: "navigating" }
  | { kind: "outcome"; outcome: IdentityOutcome; message?: string }
  | { kind: "native-ticket"; ticket: string; verifier: string };

const NATIVE_EVENT = "miras-identity";
const NATIVE_WAIT_MS = 10 * 60 * 1000;

/** يفتح ورقة الدخول في تطبيق iPhone وينتظر الكود أو الخطأ منها. */
function openIosSheet(challenge: string): Promise<{ code?: string; error?: string }> {
  return new Promise((resolve) => {
    const w = window as WebkitWindow;
    const handler = w.webkit?.messageHandlers?.mirasIdentity;
    if (!handler) return resolve({ error: "unavailable" });
    let settled = false;
    const finish = (value: { code?: string; error?: string }) => {
      if (settled) return;
      settled = true;
      window.removeEventListener(NATIVE_EVENT, listener as EventListener);
      clearTimeout(timer);
      resolve(value);
    };
    const listener = (event: CustomEvent) => {
      const detail = event.detail || {};
      if (detail.challenge !== challenge) return;
      const code = String(detail.code || "");
      if (IDENTITY_TOKEN_PATTERN.test(code)) finish({ code });
      else finish({ error: isIdentityOutcome(detail.error) ? detail.error : "failed" });
    };
    const timer = setTimeout(() => finish({ error: "expired" }), NATIVE_WAIT_MS);
    window.addEventListener(NATIVE_EVENT, listener as EventListener);
    try {
      handler.postMessage({ challenge });
    } catch {
      finish({ error: "unavailable" });
    }
  });
}

export async function startIdentityFlow(
  kind: "signin" | "link",
  provider: IdentityProvider,
  headers: Record<string, string>,
  options: { password?: string; surface: IdentitySurface },
): Promise<IdentityStartResult> {
  if (options.surface === "none") return { kind: "outcome", outcome: "unavailable" };
  const body: Record<string, unknown> = { provider };
  if (options.password) body.password = options.password;
  let pkce: { verifier: string; challenge: string } | null = null;
  if (options.surface === "ios-sheet") {
    pkce = await createPkcePair();
    body.native = { challenge: pkce.challenge };
  }
  const started = await call("POST", `/api/auth/identity/${kind}/start`, headers, body);
  if (!started.ok) return { kind: "outcome", outcome: outcomeOf(started), message: started.data?.error };
  if (pkce) {
    if (!started.data?.native) return { kind: "outcome", outcome: "failed" };
    const back = await openIosSheet(pkce.challenge);
    if (!back.code) return { kind: "outcome", outcome: isIdentityOutcome(back.error) ? back.error : "failed" };
    return { kind: "native-ticket", ticket: back.code, verifier: pkce.verifier };
  }
  const url = String(started.data?.url || "");
  const bind = String(started.data?.bind || "");
  if (!/^https:\/\/(accounts\.google\.com|appleid\.apple\.com)\//.test(url) || !IDENTITY_TOKEN_PATTERN.test(bind))
    return { kind: "outcome", outcome: "failed" };
  try {
    sessionStorage.setItem(IDENTITY_BIND_STORAGE_KEY, bind);
  } catch {
    return { kind: "outcome", outcome: "failed" };
  }
  window.location.assign(url);
  return { kind: "navigating" };
}
