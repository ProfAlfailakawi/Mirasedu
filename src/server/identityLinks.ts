/**
 * ── «حسابٌ واحد»: ربط حساب أبل أو قوقل بحساب مِراس القائم، والدخول به ─────────────
 *
 * حساب مِراس تُنشئه الإدارة (والطالب يفعّل حسابه بكود أستاذه) كما هو اليوم، ولا يتغيّر.
 * حساب أبل أو قوقل **يُربط** بحسابٍ موجود بيد صاحبه وهو داخل، ثم يصير باباً آخر إلى
 * الحساب نفسه: الدور والصلاحيات تُقرأ من حساب مِراس لا من أبل أو قوقل، وقفل جهاز الطالب
 * وإيقاف الحساب يسريان كما يسريان على كلمة المرور والبصمة. هويةٌ غير مربوطة تُرفض برسالة
 * «غير مربوط» ولا تُنشئ حساباً أبداً.
 *
 *   ما يُعرض في شاشة الدخول:    GET    /api/auth/identity/providers
 *   الدخول (بلا جلسة):          POST   /api/auth/identity/signin/start      {provider, native?}
 *   الربط (بجلسة):              POST   /api/auth/identity/link/start        {provider, password?, native?}
 *   ورقة التطبيق (آيفون):       GET    /api/auth/identity/app/start?challenge=…  (صفحة تحفظ الربط ثم تذهب إلى المزوّد)
 *   العودة من أبل أو قوقل:      GET    /api/auth/identity/:provider/return   (صفحة تقرأ رمز الهوية من «#» ثم ترسله)
 *                                POST   /api/auth/identity/:provider/complete {state, id_token, bind}
 *   إكمال الدخول:               POST   /api/auth/identity/redeem            {ticket, verifier?}
 *   إكمال الربط (بجلسة):        POST   /api/auth/identity/link/confirm      {ticket, verifier?}
 *   حساباتي المربوطة:           GET    /api/auth/identity/links
 *   إلغاء الربط:                DELETE /api/auth/identity/links/:provider
 *   نهاية ورقة التطبيق:         GET    /app-handoff/done   (صفحة صامتة؛ الورقة تلتقط العنوان قبل تحميله)
 *
 * القرارات:
 *  - OpenID Connect بلا سرّ عميل: رمز الهوية (ID token) يعود في «#» العنوان (قوقل response_type=id_token،
 *    وأبل «code id_token» بلا نطاقات مع response_mode=fragment)، فلا سرّ عميلٍ ولا مفتاح يُحفظ، ولا رمز
 *    وصولٍ أو تجديد يُطلب. الـcode الذي ترسله أبل لا يُبدَّل أبداً.
 *  - رمز الهوية يُفحص توقيعه بمفاتيح المزوّد المعلنة (RS256 وحده)، والمُصدِر، والمستلم (معرّف عميلنا)، وazp،
 *    والصلاحية (15 دقيقة على الأكثر)، والـnonce بمقارنة ثابتة الزمن، ثم يُرمى: لا يُحفظ أي رمز ولا يُسجَّل.
 *  - الهوية تُعرف بمعرّفها الثابت (sub) مجزّأً sha256(provider|sub)، **لا بالبريد أبداً**: لا يُطابَق بريد
 *    أبل أو قوقل مع بريد أي حساب، فبريدٌ يطابق بريد المشرف لا يفتح شيئاً (المشرف يُعرف ببريد حسابه في مِراس).
 *  - Firebase Hosting يحذف كل الكعكات إلا `__session` قبل Cloud Run، فلا يُعتمد على كعكة: الحالة (state)
 *    والـnonce عشوائيان لمرةٍ واحدة وعشر دقائق، ومربوطان بسرٍّ (bind) يحفظه التبويب الذي بدأ في sessionStorage؛
 *    صفحة الرجوع في التبويب نفسه وحدها تملكه. رابط رجوعٍ مدسوسٌ في متصفحٍ آخر لا يُكمل شيئاً.
 *  - نتيجة الإكمال «تذكرة» لمرةٍ واحدة ودقيقتين: الدخول يُصرف من الصفحة (فيمرّ بحرّاس الدخول نفسها: قفل الجهاز
 *    والإيقاف)، والربط يُؤكَّد من الصفحة بجلسة الحساب نفسه. في التطبيق تُربط التذكرة بتحدّي PKCE لا يملك verifier
 *    له إلا التطبيق الذي بدأ، وتعود في «#» عنوان https لنطاقنا لا يلتقطه إلا تطبيقنا (webcredentials).
 *  - الربط يطلب كلمة المرور، إلا لأستاذٍ دخل قبل أقل من عشر دقائق (جلسة الطالب تتجدّد بصمت كل يوم، فلا تُعدّ
 *    «طازجة» أبداً). عدّاد الكلمة الخاطئة يُفحص ويُحجز في خطوةٍ متزامنة واحدة قبل التحقق (5 في الدقيقة لكل حساب).
 *    جلسة الكمبيوتر العام لا تربط.
 *  - هويةٌ واحدة لحسابٍ واحد، وهويةٌ واحدة لكل مزوّد في الحساب. الكتابة متزامنة بلا await بين الفحص والكتابة،
 *    والخادم نسخةٌ واحدة (‎--max-instances=1‎ إلزامي، docs/deploy-miras-api.md) فالفحص والكتابة ذرّيان.
 *  - تغيير كلمة المرور أو إعادة تعيينها وحذف الحساب تُسقط كل ربطٍ للحساب (علامة إسقاطٍ تُكتب أولاً، ثم تُحذف
 *    الروابط)، وربطٌ أقدم من آخر تغييرٍ لكلمة مرور الأستاذ ساقطٌ ولو بقي سجلّه.
 *  - كل ربطٍ وإلغاءٍ ودخولٍ ومحاولةٍ مرفوضة سطرٌ في سجل النشاط، بلا معرّفٍ ولا رمز.
 *  - لا تعمل الميزة في البيئة التجريبية، ولا على عنوانٍ خارج القائمة، ولا لمزوّدٍ لم يُضبط في الخادم
 *    (IDENTITY_GOOGLE_CLIENT_ID / IDENTITY_APPLE_SERVICES_ID): بلا ضبطٍ لا زرّ ولا مسار يعمل.
 */
import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import {
  IDENTITY_APP_DONE_PATH,
  IDENTITY_BIND_STORAGE_KEY,
  IDENTITY_PROVIDERS,
  IDENTITY_TICKET_STORAGE_KEY,
  IDENTITY_TOKEN_PATTERN,
  IDENTITY_VERIFIER_PATTERN,
  PROVIDER_NAME,
  identityMessage,
  isIdentityProvider,
  type IdentityOutcome,
  type IdentityProvider,
} from "../shared/linked-sign-in";

export const IDENTITY_FLOW_TTL_MS = 10 * 60 * 1000;
export const IDENTITY_TICKET_TTL_MS = 2 * 60 * 1000;
/** أستاذٌ دخل قبل أقل من هذا يربط بلا كلمة المرور. */
export const IDENTITY_FRESH_LOGIN_MS = 10 * 60 * 1000;
export const WRONG_PASSWORD_TRIES = 5;
export const WRONG_PASSWORD_WINDOW_MS = 60_000;
/** سقف ما يُحفظ في الذاكرة من التدفقات والتذاكر: يمنع إغراق الذاكرة مهما تعدّدت العناوين. */
const MAX_TRANSIENT = 5000;

const TOKEN = IDENTITY_TOKEN_PATTERN;
const VERIFIER = IDENTITY_VERIFIER_PATTERN;
const ID_TOKEN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const SUBJECT = /^[\x21-\x7e]{1,255}$/;

/* ── المزوّدان ───────────────────────────────────────────────────────────────── */
export type ProviderConfig = {
  id: IdentityProvider;
  clientId: string;
  authorizeUrl: string;
  jwksUrl: string;
  /** القيم المقبولة لـiss حرفياً (قوقل تُصدر بالبادئة وبدونها). */
  issuers: string[];
  responseType: string;
  scope: string;
  extraParams: Record<string, string>;
  /** للاختبار وحده: مفاتيح محلية بدل مفاتيح المزوّد المعلنة. */
  keys?: JWTVerifyGetKey;
};
export type ProviderSet = Partial<Record<IdentityProvider, ProviderConfig>>;

const GOOGLE_CLIENT_ID = /^[0-9]{6,}-[a-z0-9]+\.apps\.googleusercontent\.com$/;
const APPLE_SERVICES_ID = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const warned = new Set<string>();
const warnOnce = (key: string, text: string) => {
  if (!warned.has(key)) {
    warned.add(key);
    console.warn(`[identity] ${text}`);
  }
};

/** المزوّدان من متغيّرات الخادم. ناقصٌ أو مشوّهٌ لا يُشغَّل (ويُنبَّه مرةً في السجل، بلا قيمة). */
export function providersFromEnv(env: Record<string, string | undefined> = process.env): ProviderSet {
  const set: ProviderSet = {};
  const googleId = String(env.IDENTITY_GOOGLE_CLIENT_ID || "").trim();
  if (googleId) {
    if (GOOGLE_CLIENT_ID.test(googleId)) {
      set.google = {
        id: "google",
        clientId: googleId,
        authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
        jwksUrl: "https://www.googleapis.com/oauth2/v3/certs",
        issuers: ["https://accounts.google.com", "accounts.google.com"],
        responseType: "id_token",
        scope: "openid email",
        extraParams: { response_mode: "fragment", prompt: "select_account" },
      };
    } else warnOnce("google", "IDENTITY_GOOGLE_CLIENT_ID is not a web client ID: Google sign-in stays off.");
  }
  const servicesId = String(env.IDENTITY_APPLE_SERVICES_ID || "").trim();
  if (servicesId) {
    if (APPLE_SERVICES_ID.test(servicesId)) {
      set.apple = {
        id: "apple",
        clientId: servicesId,
        authorizeUrl: "https://appleid.apple.com/auth/authorize",
        jwksUrl: "https://appleid.apple.com/auth/keys",
        issuers: ["https://appleid.apple.com"],
        /* بلا نطاقات (لا اسم ولا بريد) تسمح أبل بـ«#»؛ والـcode المرافق لا يُبدَّل أبداً فيموت بعد دقائق. */
        responseType: "code id_token",
        scope: "",
        extraParams: { response_mode: "fragment" },
      };
    } else warnOnce("apple", "IDENTITY_APPLE_SERVICES_ID is not a Services ID: Apple sign-in stays off.");
  }
  return set;
}

/* ── العنوان الذي يُقبل عليه الرجوع ────────────────────────────────────────────── */
/** النطاق الرسمي. أصلٌ آخر (مثل ‎*.firebaseapp.com‎) يُضاف بـIDENTITY_EXTRA_ORIGINS ويُسجَّل عند أبل وقوقل. */
export const IDENTITY_OFFICIAL_ORIGINS = ["https://mirasedu.web.app"];

/** المضيف كما رآه المتصفح: Firebase Hosting يمرّره في X-Forwarded-Host، والتشغيل المحلي في Host. */
export function requestHost(req: Request): string {
  const forwarded = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
  return (forwarded || String(req.get("host") || "")).trim().toLowerCase();
}

/** أصل العنوان المسجَّل عند أبل وقوقل لهذا الطلب، أو null. رابط الرجوع يُبنى منه حرفياً. */
export function identityOriginFor(
  hostHeader: string,
  options: { production: boolean; env?: Record<string, string | undefined> },
): string | null {
  const host = String(hostHeader || "").trim().toLowerCase();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/.test(host)) return null;
  const hostname = host.replace(/:\d{1,5}$/, "");
  const env = options.env || process.env;
  const candidate = `https://${host}`;
  if (IDENTITY_OFFICIAL_ORIGINS.includes(candidate)) return candidate;
  const extra = String(env.IDENTITY_EXTRA_ORIGINS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase().replace(/\/$/, ""))
    .filter((item) => /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(item));
  if (extra.includes(candidate)) return candidate;
  /* التطوير المحلي وحده: لا يُقبل localhost على خادمٍ يعمل بوضع الإنتاج. */
  if (!options.production && (hostname === "localhost" || hostname === "127.0.0.1")) return `http://${host}`;
  return null;
}
export const identityReturnUrl = (origin: string, provider: IdentityProvider) =>
  `${origin}/api/auth/identity/${provider}/return`;

/* ── الحساب والمخزن (يحقنهما server.ts) ──────────────────────────────────────── */
export type IdentityAccountRole = "teacher" | "student";
/** حساب مِراس: الأستاذ ببريده (صغيراً)، والطالب برقمه الجامعي (أرقاماً). */
export type IdentityAccountRef = { role: IdentityAccountRole; userId: string };
export const accountKey = (ref: IdentityAccountRef) => `${ref.role}:${ref.userId}`;
const sameRef = (a?: IdentityAccountRef | null, b?: IdentityAccountRef | null) =>
  Boolean(a && b && a.role === b.role && a.userId === b.userId);

export type IdentityAccount = IdentityAccountRef & {
  name: string;
  /** false: موقوف (أستاذ معطّل أو طالب موقوف). */
  active: boolean;
  /** آخر تغييرٍ لكلمة المرور تعرفه قاعدة البيانات (ms)، أو 0. */
  credentialsChangedAtMs: number;
  /**
   * false: حسابٌ لا يُربط أبداً (حسابات الإدارة: كلمة المرور والبصمة وحدهما). لا يبدأ له ربط،
   * وأي ربطٍ قديمٍ له ساقطٌ عند الدخول. الغياب = true.
   */
  linkable?: boolean;
};

export type IdentityLinkRecord = {
  /** `<provider>.<sha256(provider|sub)>`: لا معرّف خام ولا بريد. */
  id: string;
  provider: IdentityProvider;
  subHash: string;
  role: IdentityAccountRole;
  userId: string;
  label: string;
  linkedAt: string;
  linkedAtMs: number;
  lastUsedAt?: string;
};

/** مخزنٌ متزامن (قاعدة مِراس في الذاكرة، تُحفظ في Firestore). لا await بين قراءةٍ وكتابة. */
export type IdentityStore = {
  getLink(id: string): IdentityLinkRecord | undefined;
  linksFor(ref: IdentityAccountRef): IdentityLinkRecord[];
  putLink(record: IdentityLinkRecord): void;
  deleteLink(id: string): boolean;
  revokedAt(ref: IdentityAccountRef): number;
  markRevoked(ref: IdentityAccountRef, atMs: number): void;
};

export type SessionInfo = {
  ref: IdentityAccountRef;
  issuedAt: number;
  publicDeviceSession: boolean;
  /** جلسة طالبٍ مربوطة بجهاز، والطلب من جهازٍ آخر. */
  deviceMismatch: boolean;
};

export type AuditEntry = {
  ref?: IdentityAccountRef | null;
  name?: string;
  provider: IdentityProvider;
  action: string;
  details: string;
};

export type GateRefusal = { statusCode: number; message: string };

export type IdentityDeps = {
  store: IdentityStore;
  production: boolean;
  /** جلسة مِراس الموثّقة في الطلب، أو null. */
  sessionOf(req: Request): SessionInfo | null;
  findAccount(ref: IdentityAccountRef): IdentityAccount | null;
  verifyPassword(ref: IdentityAccountRef, password: string): boolean;
  /**
   * الدخول نفسه الذي يعطيه الدخول بالبصمة (قفل الجهاز، الإيقاف، SEB، الجلسة)، ويرجع ردّه.
   * يرمي GateRefusal إن رفضته الحرّاس.
   */
  signIn(req: Request, res: Response, ref: IdentityAccountRef, provider: IdentityProvider): any;
  isDemoRequest(): boolean;
  audit(req: Request, entry: AuditEntry): void;
  /** للاختبار وحده. */
  providers?: ProviderSet;
  env?: Record<string, string | undefined>;
  now?: () => number;
  /** حدود الطلبات لكل مسار (في الدقيقة لكل IP). للاختبار؛ الافتراضيات في IDENTITY_RATE_LIMITS. */
  limits?: Partial<IdentityRateLimits>;
};

/**
 * حدود لكل مسارٍ على حدة، في الدقيقة لكل IP. سخيّةٌ عمداً: شعبةٌ من 30–40 طالباً خلف NAT
 * الكلية الواحد تبدو IP واحداً، فلا يصل أحدهم إلى 429 في الاستعمال العادي. الصرف (redeem)
 * يعدّ الإخفاقات وحدها كما يفعل loginIpRateLimit. السكربتان وصفحة نهاية الورقة بلا حدّ
 * (ثابتة لا تكلّف شيئاً). الحماية من التخمين في مكانٍ آخر: الرموز 256 بت ولمرة واحدة،
 * وكلمة المرور 5 محاولات للحساب في الدقيقة.
 */
export type IdentityRateLimits = {
  providers: number;
  signinStart: number;
  linkStart: number;
  appStart: number;
  returnPage: number;
  complete: number;
  redeemFailures: number;
  linkConfirm: number;
  links: number;
  unlink: number;
};
export const IDENTITY_RATE_LIMITS: IdentityRateLimits = {
  providers: 600,
  signinStart: 240,
  linkStart: 120,
  appStart: 240,
  returnPage: 300,
  complete: 300,
  redeemFailures: 60,
  linkConfirm: 120,
  links: 600,
  unlink: 120,
};

/* ── أدوات ────────────────────────────────────────────────────────────────────── */
const sha256hex = (text: string) => createHash("sha256").update(text).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
export const pkceChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
const sameText = (a: string, b: string) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};
export const subjectHash = (provider: IdentityProvider, sub: string) => sha256hex(`${provider}|${sub}`);
export const linkId = (provider: IdentityProvider, subHash: string) => `${provider}.${subHash}`;
const noStore = (res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
};

/** ربطٌ قائم: الحساب موجود، والربط أحدث من علامة الإسقاط ومن آخر تغييرٍ لكلمة المرور. */
function linkIsLive(deps: IdentityDeps, link: IdentityLinkRecord | undefined): IdentityAccount | null {
  if (!link) return null;
  const ref = { role: link.role, userId: link.userId };
  const account = deps.findAccount(ref);
  if (!account || account.linkable === false) return null;
  const linkedAt = Number(link.linkedAtMs || 0);
  if (linkedAt <= Number(deps.store.revokedAt(ref) || 0)) return null;
  if (linkedAt <= Number(account.credentialsChangedAtMs || 0)) return null;
  return account;
}

/* ── التحقق من رمز الهوية ──────────────────────────────────────────────────────── */
class IdentityFailure extends Error {}
const jwksCache = new Map<string, JWTVerifyGetKey>();
const keysFor = (provider: ProviderConfig): JWTVerifyGetKey => {
  if (provider.keys) return provider.keys;
  let set = jwksCache.get(provider.jwksUrl);
  if (!set) {
    set = createRemoteJWKSet(new URL(provider.jwksUrl), {
      timeoutDuration: 5000,
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60_000,
    });
    jwksCache.set(provider.jwksUrl, set);
  }
  return set;
};

/** يفحص رمز الهوية: التوقيع (RS256 وحده)، والمُصدِر، والمستلم، وazp، والصلاحية، والـnonce. يرجع sub والبريد (إن وُثّق، للعرض وحده). */
export async function verifyIdentityToken(
  provider: ProviderConfig,
  idToken: string,
  nonce: string,
): Promise<{ sub: string; email?: string }> {
  const { payload } = await jwtVerify(idToken, keysFor(provider), {
    issuer: provider.issuers,
    audience: provider.clientId,
    algorithms: ["RS256"],
    clockTolerance: 60,
    maxTokenAge: "15m",
    requiredClaims: ["sub", "iat", "exp", "nonce"],
  });
  if (typeof payload.nonce !== "string" || !sameText(payload.nonce, nonce)) throw new IdentityFailure("nonce");
  /* رمزٌ لعدّة مستلمين يجب أن يسمّي عميلنا طرفاً مخوَّلاً؛ وazp إن وُجد هو عميلنا. */
  if (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== provider.clientId)
    throw new IdentityFailure("azp");
  if (payload.azp !== undefined && payload.azp !== provider.clientId) throw new IdentityFailure("azp");
  if (typeof payload.sub !== "string" || !SUBJECT.test(payload.sub)) throw new IdentityFailure("sub");
  const verified = payload.email_verified === true || payload.email_verified === "true";
  return { sub: payload.sub, ...(typeof payload.email === "string" && verified ? { email: payload.email } : {}) };
}

/** اسمٌ يميّز الحساب المربوط لصاحبه: بريد قوقل مختصراً، أو «حساب أبل». */
export function labelFor(provider: IdentityProvider, email?: string): string {
  if (provider === "google" && email) {
    const at = email.lastIndexOf("@");
    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    if (at > 0 && domain)
      return `${local.slice(0, 2)}•••@${domain}`.replace(/[\u0000-\u001f\u007f<>"'&]/g, "").slice(0, 80);
  }
  return `حساب ${PROVIDER_NAME[provider]}`;
}

/* ── الحالة العابرة (في الذاكرة، لمرةٍ واحدة) ──────────────────────────────────── */
type Flow = {
  kind: "signin" | "link";
  provider: IdentityProvider;
  nonce: string;
  bindHash: string;
  origin: string;
  ref?: IdentityAccountRef;
  native?: { challenge: string };
  startedAtMs: number;
  expiresAt: number;
};
type Intent = {
  kind: "signin" | "link";
  provider: IdentityProvider;
  ref?: IdentityAccountRef;
  expiresAt: number;
};
type Ticket = {
  kind: "signin" | "link";
  provider: IdentityProvider;
  subHash: string;
  label: string;
  ref: IdentityAccountRef;
  linkId?: string;
  challenge?: string;
  flowStartedAtMs: number;
  expiresAt: number;
};

class OnceMap<T extends { expiresAt: number }> {
  private map = new Map<string, T>();
  constructor(private now: () => number) {}
  put(key: string, value: T): boolean {
    this.sweep();
    if (this.map.size >= MAX_TRANSIENT) return false;
    this.map.set(key, value);
    return true;
  }
  /** يأخذ القيمة ويمحوها في الخطوة نفسها: لمرةٍ واحدة، ضمن مهلتها. */
  take(key: string): T | null {
    const value = this.map.get(key);
    if (!value) return null;
    this.map.delete(key);
    return value.expiresAt > this.now() ? value : null;
  }
  sweep() {
    const now = this.now();
    for (const [key, value] of this.map) if (value.expiresAt <= now) this.map.delete(key);
  }
  get size() {
    return this.map.size;
  }
}

/* ── صفحات صغيرة (سكربتٌ من الموقع نفسه، بلا سكربتٍ مضمَّن) ───────────────────── */
const PAGE_HEAD = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="referrer" content="no-referrer"><title>مِراس</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px system-ui,sans-serif;text-align:center;padding:24px}</style></head>`;
const RETURN_PAGE = `${PAGE_HEAD}<body><p>جارٍ إكمال الدخول…</p><script src="/api/auth/identity/return.js"></script></body></html>`;
const DONE_PAGE = `${PAGE_HEAD}<body><p>انتهت هذه الخطوة. ارجع إلى تطبيق مِراس على جهازك وأعد المحاولة منه إن لزم.</p></body></html>`;
const escapeAttr = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const startPage = (bind: string, url: string) =>
  `${PAGE_HEAD}<body><p id="idp" data-bind="${escapeAttr(bind)}" data-url="${escapeAttr(url)}">جارٍ فتح صفحة الدخول…</p><script src="/api/auth/identity/start.js"></script></body></html>`;
const PAGE_CSP =
  "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** صفحة البدء في ورقة التطبيق: تحفظ سرّ الربط في التبويب ثم تذهب إلى المزوّد. */
const START_SCRIPT = `(function(){var e=document.getElementById("idp");var b=e&&e.getAttribute("data-bind")||"";var u=e&&e.getAttribute("data-url")||"";if(!/^[A-Za-z0-9_-]{43}$/.test(b)||!/^https:\\/\\/(accounts\\.google\\.com|appleid\\.apple\\.com)\\//.test(u)){location.replace("/?idp=failed");return}try{sessionStorage.setItem(${JSON.stringify(IDENTITY_BIND_STORAGE_KEY)},b)}catch(x){}location.replace(u)})();`;

/** صفحة الرجوع: تقرأ «#» وتمحوه من العنوان، ترسل الرمز مع سرّ الربط، وتحفظ التذكرة في التبويب لا في العنوان. */
const RETURN_SCRIPT = `(function(){var h=location.hash.slice(1);history.replaceState(null,"",location.pathname);var p=new URLSearchParams(h);var m=/^\\/api\\/auth\\/identity\\/(google|apple)\\/return$/.exec(location.pathname);if(!m){location.replace("/?idp=failed");return}var b="";try{b=sessionStorage.getItem(${JSON.stringify(IDENTITY_BIND_STORAGE_KEY)})||"";sessionStorage.removeItem(${JSON.stringify(IDENTITY_BIND_STORAGE_KEY)})}catch(x){}var body={state:p.get("state")||"",id_token:p.get("id_token")||"",error:p.get("error")||"",bind:b};fetch("/api/auth/identity/"+m[1]+"/complete",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(body)}).then(function(r){return r.json()}).then(function(j){if(j&&j.ticket){try{sessionStorage.setItem(${JSON.stringify(IDENTITY_TICKET_STORAGE_KEY)},JSON.stringify({ticket:j.ticket,kind:j.kind,provider:m[1]}))}catch(x){}}location.replace(j&&typeof j.redirect==="string"?j.redirect:"/?idp=failed&provider="+m[1])}).catch(function(){location.replace("/?idp=failed&provider="+m[1])})})();`;

/* ── المسارات ──────────────────────────────────────────────────────────────────── */
/** القائمة الحرفية للمسارات (طريقةً ومساراً). اختبار tests/identity-links.test.ts يقارنها بما سُجّل فعلاً. */
export const IDENTITY_ROUTES: ReadonlyArray<readonly [string, string]> = [
  ["GET", "/api/auth/identity/providers"],
  ["POST", "/api/auth/identity/signin/start"],
  ["POST", "/api/auth/identity/link/start"],
  ["GET", "/api/auth/identity/app/start"],
  ["GET", "/api/auth/identity/start.js"],
  ["GET", "/api/auth/identity/return.js"],
  ["GET", "/api/auth/identity/:provider/return"],
  ["POST", "/api/auth/identity/:provider/complete"],
  ["POST", "/api/auth/identity/redeem"],
  ["POST", "/api/auth/identity/link/confirm"],
  ["GET", "/api/auth/identity/links"],
  ["DELETE", "/api/auth/identity/links/:provider"],
  ["GET", IDENTITY_APP_DONE_PATH],
];

export type IdentityRuntime = {
  providers: ProviderSet;
  /** للاختبار والتشخيص: عدد ما في الذاكرة الآن. */
  transientCounts(): { flows: number; intents: number; tickets: number };
};

export function registerIdentityLinkRoutes(app: Express, deps: IdentityDeps): IdentityRuntime {
  const providers = deps.providers ?? providersFromEnv(deps.env);
  const now = deps.now ?? (() => Date.now());
  const flows = new OnceMap<Flow>(now);
  const intents = new OnceMap<Intent>(now);
  const tickets = new OnceMap<Ticket>(now);
  const wrongPassword = new Map<string, { count: number; at: number }>();

  /* محدِّدٌ مستقل لكل مسار (مخزنٌ مستقل): ازدحام مسارٍ لا يحجب غيره. */
  const limits: IdentityRateLimits = { ...IDENTITY_RATE_LIMITS, ...(deps.limits || {}) };
  const limiter = (key: keyof IdentityRateLimits, options: { failuresOnly?: boolean } = {}): RequestHandler =>
    rateLimit({
      windowMs: 60_000,
      limit: limits[key],
      standardHeaders: true,
      legacyHeaders: false,
      skipSuccessfulRequests: options.failuresOnly === true,
      message: { error: identityMessage("too-many"), code: "too-many" },
    });

  const originOf = (req: Request) =>
    identityOriginFor(requestHost(req), { production: deps.production, env: deps.env });
  /**
   * طلبات POST/DELETE من الصفحة نفسها فقط. المتصفح يرسل Sec-Fetch-Site وOrigin: يُقبل
   * same-origin، أو أصلٌ في قائمة الأصول المسموحة (الرسمي وIDENTITY_EXTRA_ORIGINS، وlocalhost
   * خارج الإنتاج). ما سواه (موقعٌ آخر يدفع المتصفح إلى الطلب) يُرفض قبل أي عمل.
   * عميلٌ ليس متصفحاً لا يرسلهما فلا يُرفض بسببهما؛ ذاك لا يحمل كعكة أحدٍ ولا جلسته.
   */
  const sameOriginOnly: RequestHandler = (req, res, next) => {
    const site = String(req.headers["sec-fetch-site"] || "").toLowerCase();
    const origin = String(req.headers.origin || "").trim().toLowerCase().replace(/\/$/, "");
    const allowedOrigin = (value: string) => {
      const match = /^(https?):\/\/([a-z0-9.-]+(?::\d{1,5})?)$/.exec(value);
      if (!match) return false;
      return identityOriginFor(match[2], { production: deps.production, env: deps.env }) === value;
    };
    const originOk = origin && origin !== "null" ? allowedOrigin(origin) : false;
    if (origin && !originOk) return refuse(res, 403, "failed");
    if (site && site !== "same-origin" && site !== "none" && !originOk) return refuse(res, 403, "failed");
    next();
  };
  const enabled = (req: Request): Record<IdentityProvider, boolean> => {
    const on = !deps.isDemoRequest() && Boolean(originOf(req));
    return { apple: on && Boolean(providers.apple), google: on && Boolean(providers.google) };
  };
  const refuse = (res: Response, status: number, outcome: IdentityOutcome, provider?: IdentityProvider | null) => {
    res.status(status).json({ error: identityMessage(outcome, provider), code: outcome });
  };
  const nameFor = (ref?: IdentityAccountRef | null) => (ref ? deps.findAccount(ref)?.name || "" : "");
  const audit = (req: Request, entry: AuditEntry) => {
    try {
      deps.audit(req, entry);
    } catch (error) {
      console.error("[identity] audit write failed");
    }
  };
  /** المزوّد المطلوب وأصل العنوان، أو يردّ بالرفض ويرجع null. */
  const context = (req: Request, res: Response): { origin: string; provider: ProviderConfig } | null => {
    if (deps.isDemoRequest()) {
      refuse(res, 403, "demo");
      return null;
    }
    const requested = req.body?.provider;
    const provider = isIdentityProvider(requested) ? providers[requested] : undefined;
    const origin = originOf(req);
    if (!provider || !origin) {
      refuse(res, 400, "unavailable", isIdentityProvider(requested) ? requested : null);
      return null;
    }
    return { origin, provider };
  };
  /** تحدّي التطبيق الرسمي (sha256 لـverifier عنده)، أو "" للمتصفح، أو null لتحدٍّ مشوّه. */
  const nativeChallenge = (body: any): string | null => {
    if (body?.native === undefined) return "";
    const challenge = String(body?.native?.challenge || "");
    return TOKEN.test(challenge) ? challenge : null;
  };
  /** جلسة صاحب الحساب نفسه، صالحةً للربط الآن، أو يردّ بالرفض. */
  const linkingSession = (req: Request, res: Response, provider?: IdentityProvider | null): { session: SessionInfo; account: IdentityAccount } | null => {
    const session = deps.sessionOf(req);
    if (!session) {
      refuse(res, 401, "session-ended", provider);
      return null;
    }
    if (session.publicDeviceSession) {
      refuse(res, 403, "public-device", provider);
      return null;
    }
    if (session.deviceMismatch) {
      refuse(res, 401, "session-ended", provider);
      return null;
    }
    const account = deps.findAccount(session.ref);
    if (!account) {
      refuse(res, 401, "session-ended", provider);
      return null;
    }
    if (!account.active) {
      refuse(res, 403, "inactive", provider);
      return null;
    }
    if (account.linkable === false) {
      refuse(res, 403, "admin-excluded", provider);
      return null;
    }
    return { session, account };
  };

  /** يبدأ تدفّقاً: حالةٌ ونونس وسرّ ربطٍ لمرةٍ واحدة، ورابط المزوّد. */
  const startFlow = (
    provider: ProviderConfig,
    origin: string,
    fields: Pick<Flow, "kind" | "ref" | "native">,
  ): { url: string; bind: string } | null => {
    const state = newToken();
    const nonce = newToken();
    const bind = newToken();
    const startedAtMs = now();
    const flow: Flow = {
      ...fields,
      provider: provider.id,
      nonce,
      bindHash: sha256hex(bind),
      origin,
      startedAtMs,
      expiresAt: startedAtMs + IDENTITY_FLOW_TTL_MS,
    };
    if (!flows.put(sha256hex(state), flow)) return null;
    const url = new URL(provider.authorizeUrl);
    const params: Record<string, string> = {
      client_id: provider.clientId,
      redirect_uri: identityReturnUrl(origin, provider.id),
      response_type: provider.responseType,
      state,
      nonce,
      ...(provider.scope ? { scope: provider.scope } : {}),
      ...provider.extraParams,
    };
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    return { url: url.toString(), bind };
  };

  const webTarget = (outcome: IdentityOutcome, provider: string, kind?: "signin" | "link") =>
    `/?${new URLSearchParams({
      idp: outcome,
      ...(isIdentityProvider(provider) ? { provider } : {}),
      ...(kind === "link" ? { kind } : {}),
    }).toString()}`;
  /* النتيجة في «#» لا في الاستعلام: رمز الإكمال لا يصل خادماً ولا سجلّ وصول (الورقة تقرأ الـfragment). */
  const appTarget = (origin: string, result: string) => `${origin}${IDENTITY_APP_DONE_PATH}#${result}`;

  /** يُكمل تدفّقاً برمز الهوية الذي أرسلته صفحة الرجوع. */
  const complete = async (req: Request): Promise<{ redirect: string; ticket?: string; kind?: "signin" | "link" }> => {
    const providerId = String(req.params.provider || "");
    const provider = isIdentityProvider(providerId) ? providers[providerId] : undefined;
    const state = String(req.body?.state || "");
    const bind = String(req.body?.bind || "");
    if (deps.isDemoRequest() || !provider || !TOKEN.test(state)) return { redirect: webTarget("expired", providerId) };
    const flow = flows.take(sha256hex(state));
    if (!flow || flow.provider !== provider.id) return { redirect: webTarget("expired", providerId) };
    const finish = (outcome: IdentityOutcome) =>
      flow.native
        ? { redirect: appTarget(flow.origin, `error=${outcome}`) }
        : { redirect: webTarget(outcome, provider.id, flow.kind) };
    /* التبويب الذي بدأ وحده يُكمل: رابط رجوعٍ مسروقٌ أو مدسوسٌ في متصفحٍ آخر لا يربط ولا يُدخل. */
    if (!TOKEN.test(bind) || !sameText(sha256hex(bind), flow.bindHash)) {
      console.warn("[identity] return without the browser binding of its flow; refused.");
      return finish("expired");
    }
    if (req.body?.error) return finish("cancelled");
    const idToken = String(req.body?.id_token || "");
    if (idToken.length > 8192 || !ID_TOKEN.test(idToken)) return finish("failed");
    let sub: string;
    let email: string | undefined;
    try {
      ({ sub, email } = await verifyIdentityToken(provider, idToken, flow.nonce));
    } catch (error) {
      const reason = error instanceof IdentityFailure ? error.message : String((error as any)?.code || "verification failed");
      console.warn(`[identity] ${provider.id} token refused: ${reason}`);
      audit(req, {
        ref: flow.ref,
        name: nameFor(flow.ref) || "مجهول",
        provider: provider.id,
        action: flow.kind === "link" ? "ربط حساب — مرفوض" : "محاولة دخول مرفوضة",
        details: `حساب ${PROVIDER_NAME[provider.id]}: تعذّر التحقق من الرمز`,
      });
      return finish("failed");
    }
    const subHash = subjectHash(provider.id, sub);
    const label = labelFor(provider.id, email);
    const ticketCode = newToken();

    if (flow.kind === "signin") {
      const id = linkId(provider.id, subHash);
      const link = deps.store.getLink(id);
      const account = linkIsLive(deps, link);
      if (!link || !account) {
        audit(req, {
          name: "مجهول",
          provider: provider.id,
          action: "محاولة دخول مرفوضة",
          details: `الدخول بحساب ${PROVIDER_NAME[provider.id]}: غير مربوط بأي حساب`,
        });
        return finish("not-linked");
      }
      const ref = { role: link.role, userId: link.userId };
      if (!account.active) {
        audit(req, { ref, name: account.name, provider: provider.id, action: "محاولة دخول مرفوضة", details: `الدخول بحساب ${PROVIDER_NAME[provider.id]}: الحساب موقوف` });
        return finish("inactive");
      }
      const ticket: Ticket = {
        kind: "signin",
        provider: provider.id,
        subHash,
        label,
        ref,
        linkId: id,
        ...(flow.native ? { challenge: flow.native.challenge } : {}),
        flowStartedAtMs: flow.startedAtMs,
        expiresAt: now() + IDENTITY_TICKET_TTL_MS,
      };
      if (!tickets.put(sha256hex(ticketCode), ticket)) return finish("too-many");
      return flow.native
        ? { redirect: appTarget(flow.origin, `code=${ticketCode}`) }
        : { redirect: webTarget("continue", provider.id), ticket: ticketCode, kind: "signin" };
    }

    /* الربط: لا يُكتب هنا. تؤكّده الصفحة بجلسة الحساب نفسه (وفي التطبيق بالـverifier أيضاً). */
    if (!flow.ref) return finish("session-ended");
    const ticket: Ticket = {
      kind: "link",
      provider: provider.id,
      subHash,
      label,
      ref: flow.ref,
      ...(flow.native ? { challenge: flow.native.challenge } : {}),
      flowStartedAtMs: flow.startedAtMs,
      expiresAt: now() + IDENTITY_TICKET_TTL_MS,
    };
    if (!tickets.put(sha256hex(ticketCode), ticket)) return finish("too-many");
    return flow.native
      ? { redirect: appTarget(flow.origin, `code=${ticketCode}`) }
      : { redirect: webTarget("continue", provider.id, "link"), ticket: ticketCode, kind: "link" };
  };

  /** يأخذ تذكرةً لمرةٍ واحدة، من النوع المطلوب، وبالـverifier إن صدرت لورقة التطبيق. */
  const takeTicket = (body: any, kind: Ticket["kind"]): Ticket | null => {
    const code = String(body?.ticket || "");
    const verifier = body?.verifier === undefined ? "" : String(body.verifier);
    if (!TOKEN.test(code) || (verifier && !VERIFIER.test(verifier))) return null;
    const ticket = tickets.take(sha256hex(code));
    if (!ticket || ticket.kind !== kind) return null;
    if (ticket.challenge) {
      if (!verifier || !sameText(ticket.challenge, pkceChallenge(verifier))) return null;
    } else if (verifier) return null;
    return ticket;
  };

  /**
   * يربط الهوية بالحساب. كل الفحوص والكتابة في خطوةٍ متزامنة واحدة: هويةٌ مربوطةٌ بحسابٍ قائم لا تُربط بآخر،
   * وللحساب هويةٌ واحدة لكل مزوّد. هويةٌ بقي سجلّها لحسابٍ أسقط ربطه لا تحجز شيئاً.
   */
  const commitLink = (ticket: Ticket): IdentityOutcome => {
    const ref = ticket.ref;
    const id = linkId(ticket.provider, ticket.subHash);
    /* ربطٌ بدأ قبل إسقاطٍ أو تغيير كلمة مرور وقع أثناءه لا يُحيا بعده. */
    const account = deps.findAccount(ref);
    if (!account) return "session-ended";
    if (ticket.flowStartedAtMs <= Number(deps.store.revokedAt(ref) || 0)) return "session-ended";
    if (ticket.flowStartedAtMs <= Number(account.credentialsChangedAtMs || 0)) return "session-ended";
    const existing = deps.store.getLink(id);
    const existingLive = linkIsLive(deps, existing);
    if (existing && existingLive) {
      if (existing.role === ref.role && existing.userId === ref.userId) return "already-linked";
      return "linked-elsewhere";
    }
    const other = deps.store
      .linksFor(ref)
      .find((row) => row.provider === ticket.provider && row.id !== id && linkIsLive(deps, row));
    if (other) return "provider-taken";
    /* سجلّات ساقطة لهذا المزوّد في الحساب نفسه تُنظَّف. */
    for (const row of deps.store.linksFor(ref)) if (row.provider === ticket.provider && row.id !== id) deps.store.deleteLink(row.id);
    const linkedAtMs = Math.max(now(), Number(deps.store.revokedAt(ref) || 0) + 1, Number(account.credentialsChangedAtMs || 0) + 1);
    deps.store.putLink({
      id,
      provider: ticket.provider,
      subHash: ticket.subHash,
      role: ref.role,
      userId: ref.userId,
      label: ticket.label,
      linkedAt: new Date(linkedAtMs).toISOString(),
      linkedAtMs,
    });
    return "linked";
  };

  const auditLink = (req: Request, ref: IdentityAccountRef, provider: IdentityProvider, outcome: IdentityOutcome) => {
    const name = PROVIDER_NAME[provider];
    const base = { ref, name: nameFor(ref), provider };
    if (outcome === "linked") audit(req, { ...base, action: "ربط حساب", details: `ربط حساب ${name}` });
    else if (outcome === "linked-elsewhere")
      audit(req, { ...base, action: "ربط حساب — مرفوض (تعارض)", details: `حساب ${name} مربوط بحساب آخر` });
    else if (outcome === "provider-taken")
      audit(req, { ...base, action: "ربط حساب — مرفوض (تعارض)", details: `في الحساب حساب ${name} آخر مربوط` });
  };

  /* ── التسجيل ── */
  app.get("/api/auth/identity/providers", limiter("providers"), (req: Request, res: Response) => {
    noStore(res);
    res.json(enabled(req));
  });

  app.post("/api/auth/identity/signin/start", sameOriginOnly, limiter("signinStart"), (req: Request, res: Response) => {
    noStore(res);
    const ctx = context(req, res);
    if (!ctx) return;
    const challenge = nativeChallenge(req.body);
    if (challenge === null) return refuse(res, 400, "expired");
    if (challenge) {
      if (!intents.put(challenge, { kind: "signin", provider: ctx.provider.id, expiresAt: now() + IDENTITY_TICKET_TTL_MS }))
        return refuse(res, 429, "too-many");
      return res.json({ native: true });
    }
    const started = startFlow(ctx.provider, ctx.origin, { kind: "signin" });
    if (!started) return refuse(res, 429, "too-many");
    res.json(started);
  });

  app.post("/api/auth/identity/link/start", sameOriginOnly, limiter("linkStart"), (req: Request, res: Response) => {
    noStore(res);
    const ctx = context(req, res);
    if (!ctx) return;
    const owner = linkingSession(req, res, ctx.provider.id);
    if (!owner) return;
    const { session, account } = owner;
    const ref = session.ref;
    /* جلسةٌ مسروقة لا تزرع باباً دائماً: من لم يدخل للتوّ يكتب كلمة مروره. جلسة الطالب تتجدّد بصمت، فتُطلب دائماً. */
    const fresh = ref.role === "teacher" && now() - Number(session.issuedAt || 0) < IDENTITY_FRESH_LOGIN_MS;
    if (!fresh) {
      const password = String(req.body?.password ?? "").trim();
      if (!password) return refuse(res, 403, "password-required", ctx.provider.id);
      /* الفحص والحجز في خطوةٍ متزامنة واحدة قبل التحقق: المحاولات المتوازية لا تتجاوز الحدّ. */
      const key = accountKey(ref);
      const at = now();
      const last = wrongPassword.get(key);
      const live = last && at - last.at < WRONG_PASSWORD_WINDOW_MS ? last.count : 0;
      if (live >= WRONG_PASSWORD_TRIES) return refuse(res, 429, "too-many");
      wrongPassword.set(key, { count: live + 1, at });
      if (wrongPassword.size > MAX_TRANSIENT) {
        for (const [k, v] of wrongPassword) if (at - v.at >= WRONG_PASSWORD_WINDOW_MS) wrongPassword.delete(k);
      }
      if (!deps.verifyPassword(ref, password)) {
        audit(req, { ref, name: account.name, provider: ctx.provider.id, action: "ربط حساب — مرفوض", details: `كلمة مرور خاطئة عند ربط حساب ${PROVIDER_NAME[ctx.provider.id]}` });
        return refuse(res, 403, "password-wrong");
      }
      wrongPassword.delete(key);
    }
    const challenge = nativeChallenge(req.body);
    if (challenge === null) return refuse(res, 400, "expired");
    if (challenge) {
      if (!intents.put(challenge, { kind: "link", provider: ctx.provider.id, ref, expiresAt: now() + IDENTITY_TICKET_TTL_MS }))
        return refuse(res, 429, "too-many");
      return res.json({ native: true });
    }
    const started = startFlow(ctx.provider, ctx.origin, { kind: "link", ref });
    if (!started) return refuse(res, 429, "too-many");
    res.json(started);
  });

  /* ورقة التطبيق: تبدأ تدفّق المزوّد لنيّةٍ سجّلها التطبيق للتوّ لهذا التحدّي. */
  app.get("/api/auth/identity/app/start", limiter("appStart"), (req: Request, res: Response) => {
    noStore(res);
    const origin = originOf(req);
    const challenge = String(req.query.challenge || "");
    const bounce = (outcome: IdentityOutcome) => res.redirect(302, appTarget(origin || IDENTITY_OFFICIAL_ORIGINS[0], `error=${outcome}`));
    if (deps.isDemoRequest() || !origin) return bounce("unavailable");
    if (!TOKEN.test(challenge)) return bounce("expired");
    const intent = intents.take(challenge);
    if (!intent) return bounce("expired");
    const provider = providers[intent.provider];
    if (!provider) return bounce("unavailable");
    const started = startFlow(provider, origin, { kind: intent.kind, ref: intent.ref, native: { challenge } });
    if (!started) return bounce("too-many");
    res.setHeader("Content-Security-Policy", PAGE_CSP);
    res.type("html").send(startPage(started.bind, started.url));
  });

  app.get("/api/auth/identity/start.js", (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-cache");
    res.type("application/javascript").send(START_SCRIPT);
  });
  app.get("/api/auth/identity/return.js", (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-cache");
    res.type("application/javascript").send(RETURN_SCRIPT);
  });

  app.get("/api/auth/identity/:provider/return", limiter("returnPage"), (req: Request, res: Response) => {
    noStore(res);
    if (!isIdentityProvider(String(req.params.provider || ""))) return res.status(404).end();
    res.setHeader("Content-Security-Policy", PAGE_CSP);
    res.type("html").send(RETURN_PAGE);
  });

  app.post("/api/auth/identity/:provider/complete", sameOriginOnly, limiter("complete"), async (req: Request, res: Response, next: NextFunction) => {
    noStore(res);
    if (!isIdentityProvider(String(req.params.provider || ""))) return res.status(404).end();
    try {
      res.json(await complete(req));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/identity/redeem", sameOriginOnly, limiter("redeemFailures", { failuresOnly: true }), (req: Request, res: Response) => {
    noStore(res);
    if (deps.isDemoRequest()) return refuse(res, 403, "demo");
    const ticket = takeTicket(req.body, "signin");
    if (!ticket || !ticket.linkId) return refuse(res, 400, "expired");
    /* الربط ما زال قائماً وللحساب نفسه منذ صدرت التذكرة. */
    const link = deps.store.getLink(ticket.linkId);
    const account = linkIsLive(deps, link);
    if (!link || !account || !sameRef({ role: link.role, userId: link.userId }, ticket.ref))
      return refuse(res, 401, "not-linked", ticket.provider);
    if (!account.active) return refuse(res, 403, "inactive", ticket.provider);
    let payload: any;
    try {
      payload = deps.signIn(req, res, ticket.ref, ticket.provider);
    } catch (error: any) {
      const status = Number(error?.statusCode || 403);
      const message = String(error?.message || identityMessage("failed", ticket.provider));
      audit(req, { ref: ticket.ref, name: account.name, provider: ticket.provider, action: "محاولة دخول مرفوضة", details: `الدخول بحساب ${PROVIDER_NAME[ticket.provider]}: ${message}` });
      return res.status(status >= 400 && status < 600 ? status : 403).json({ error: message, code: "refused" });
    }
    deps.store.putLink({ ...link, lastUsedAt: new Date(now()).toISOString() });
    audit(req, { ref: ticket.ref, name: account.name, provider: ticket.provider, action: "تسجيل دخول", details: `الدخول بحساب ${PROVIDER_NAME[ticket.provider]}` });
    res.json(payload);
  });

  app.post("/api/auth/identity/link/confirm", sameOriginOnly, limiter("linkConfirm"), (req: Request, res: Response) => {
    noStore(res);
    if (deps.isDemoRequest()) return refuse(res, 403, "demo");
    const ticket = takeTicket(req.body, "link");
    if (!ticket) return refuse(res, 400, "expired");
    const owner = linkingSession(req, res, ticket.provider);
    if (!owner) return;
    /* الجلسة لصاحب الحساب الذي بدأ الربط، لا لغيره: لا يربط أحدٌ هوية غيره بحسابه. */
    if (!sameRef(owner.session.ref, ticket.ref)) return refuse(res, 401, "session-ended", ticket.provider);
    const outcome = commitLink(ticket);
    auditLink(req, ticket.ref, ticket.provider, outcome);
    const ok = outcome === "linked" || outcome === "already-linked";
    res.status(ok ? 200 : outcome === "session-ended" ? 401 : 409).json({
      outcome,
      code: outcome,
      provider: ticket.provider,
      message: identityMessage(outcome, ticket.provider),
      ...(ok ? {} : { error: identityMessage(outcome, ticket.provider) }),
    });
  });

  app.get("/api/auth/identity/links", limiter("links"), (req: Request, res: Response) => {
    noStore(res);
    const providerSwitches = enabled(req);
    if (deps.isDemoRequest()) return res.json({ available: false, reason: "demo", providers: providerSwitches, links: [] });
    const session = deps.sessionOf(req);
    if (!session || session.deviceMismatch) return refuse(res, 401, "session-ended");
    if (session.publicDeviceSession)
      return res.json({ available: false, reason: "public-device", providers: providerSwitches, links: [] });
    if (deps.findAccount(session.ref)?.linkable === false)
      return res.json({ available: false, reason: "admin-excluded", providers: providerSwitches, links: [] });
    const links = deps.store
      .linksFor(session.ref)
      .filter((row) => linkIsLive(deps, row))
      .sort((a, b) => IDENTITY_PROVIDERS.indexOf(a.provider) - IDENTITY_PROVIDERS.indexOf(b.provider))
      .map((row) => ({ provider: row.provider, label: row.label, linkedAt: row.linkedAt, lastUsedAt: row.lastUsedAt || null }));
    res.json({ available: Boolean(originOf(req)), providers: providerSwitches, links });
  });

  app.delete("/api/auth/identity/links/:provider", sameOriginOnly, limiter("unlink"), (req: Request, res: Response) => {
    noStore(res);
    const provider = String(req.params.provider || "");
    if (!isIdentityProvider(provider)) return res.status(404).json({ error: "مزوّدٌ غير معروف." });
    if (deps.isDemoRequest()) return refuse(res, 403, "demo");
    const session = deps.sessionOf(req);
    if (!session || session.deviceMismatch) return refuse(res, 401, "session-ended", provider);
    if (session.publicDeviceSession) return refuse(res, 403, "public-device", provider);
    const rows = deps.store.linksFor(session.ref).filter((row) => row.provider === provider);
    const live = rows.some((row) => linkIsLive(deps, row));
    for (const row of rows) deps.store.deleteLink(row.id);
    if (!live)
      return res.status(404).json({ error: `لا يوجد حساب ${PROVIDER_NAME[provider]} مربوط بحسابك.`, code: "not-linked" });
    audit(req, { ref: session.ref, name: nameFor(session.ref), provider, action: "إلغاء ربط حساب", details: `إلغاء ربط حساب ${PROVIDER_NAME[provider]}` });
    res.json({ outcome: "unlinked", provider, message: identityMessage("unlinked", provider) });
  });

  /* نهاية ورقة التطبيق: الورقة تلتقط العنوان قبل أن يُحمَّل. إن فُتح في متصفحٍ عادي فصفحةٌ صامتة لا تعرض الرمز ولا تحمّل شيئاً. */
  app.get(IDENTITY_APP_DONE_PATH, (_req: Request, res: Response) => {
    noStore(res);
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    res.type("html").send(DONE_PAGE);
  });

  return {
    providers,
    transientCounts: () => ({ flows: flows.size, intents: intents.size, tickets: tickets.size }),
  };
}

/**
 * يُسقط كل ربطٍ لحساب (تغيير كلمة المرور أو إعادة تعيينها، حذف الحساب).
 * علامة الإسقاط تُكتب أولاً وتُفحص عند كل دخول، ثم تُحذف السجلات. يرجع عدد ما حُذف.
 */
export function revokeIdentityLinks(store: IdentityStore, ref: IdentityAccountRef, atMs: number = Date.now()): number {
  if (!ref.userId) return 0;
  store.markRevoked(ref, Math.max(atMs, Number(store.revokedAt(ref) || 0) + 1));
  const rows = store.linksFor(ref);
  let removed = 0;
  for (const row of rows) if (store.deleteLink(row.id)) removed += 1;
  return removed;
}
