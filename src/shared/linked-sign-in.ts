/**
 * «حسابٌ واحد» — الدخول بحساب أبل أو قوقل المربوط بحساب مِراس.
 *
 * أسماء المزوّدَين ونتائج الربط والدخول ورسائلها، يقرؤها الخادم
 * (src/server/identityLinks.ts) والواجهة (src/components/LinkedSignIn.tsx) معاً،
 * فلا تختلف رسالةٌ عن سببها. النتيجة كلمةٌ قصيرة لا تحمل شيئاً عن الحساب.
 *
 * القاعدة: الحساب تُنشئه الإدارة (أو يفعّله الطالب بكود أستاذه) كما هو اليوم.
 * حساب أبل أو قوقل لا يُنشئ حساباً أبداً: يُربط بحسابٍ قائم بيد صاحبه وهو داخل،
 * ثم يصير باباً آخر إلى الحساب نفسه.
 */
export type IdentityProvider = "google" | "apple";
export const IDENTITY_PROVIDERS: IdentityProvider[] = ["apple", "google"];
export const PROVIDER_NAME: Record<IdentityProvider, string> = { apple: "أبل", google: "قوقل" };
export const isIdentityProvider = (value: unknown): value is IdentityProvider =>
  value === "google" || value === "apple";

export type IdentityOutcome =
  | "continue"
  | "signed-in"
  | "linked"
  | "unlinked"
  | "already-linked"
  | "not-linked"
  | "linked-elsewhere"
  | "provider-taken"
  | "inactive"
  | "password-required"
  | "password-wrong"
  | "session-ended"
  | "public-device"
  | "cancelled"
  | "expired"
  | "failed"
  | "unavailable"
  | "demo"
  | "admin-excluded"
  | "too-many";

export const IDENTITY_OUTCOMES: IdentityOutcome[] = [
  "continue",
  "signed-in",
  "linked",
  "unlinked",
  "already-linked",
  "not-linked",
  "linked-elsewhere",
  "provider-taken",
  "inactive",
  "password-required",
  "password-wrong",
  "session-ended",
  "public-device",
  "cancelled",
  "expired",
  "failed",
  "unavailable",
  "demo",
  "admin-excluded",
  "too-many",
];
export const isIdentityOutcome = (value: unknown): value is IdentityOutcome =>
  IDENTITY_OUTCOMES.includes(value as IdentityOutcome);

/** نتائج تُقرأ نجاحاً، وما عداها تنبيه. */
export const IDENTITY_SUCCESS: IdentityOutcome[] = ["signed-in", "linked", "unlinked", "already-linked"];

/** الرسالة التي يقرؤها صاحب الحساب. لا تقول إن كان حسابٌ آخر موجوداً ولا لمن هو. */
export function identityMessage(outcome: IdentityOutcome, provider?: IdentityProvider | null): string {
  const name = provider ? PROVIDER_NAME[provider] : "أبل أو قوقل";
  switch (outcome) {
    case "continue":
      return "جارٍ إكمال الدخول…";
    case "signed-in":
      return `دخلتَ بحساب ${name}.`;
    case "linked":
      return `رُبط حساب ${name} بحسابك. صار بإمكانك الدخول به من شاشة الدخول.`;
    case "unlinked":
      return `أُلغي ربط حساب ${name}. لن يُدخَل به إلى حسابك بعد الآن.`;
    case "already-linked":
      return `حساب ${name} هذا مربوطٌ بحسابك من قبل.`;
    case "not-linked":
      return `حساب ${name} هذا غير مربوط بأي حساب في مِراس. ادخل برقمك أو بريدك وكلمة المرور، ثم اربطه من قائمة حسابك.`;
    case "linked-elsewhere":
      return `حساب ${name} هذا مربوطٌ بحسابٍ آخر في مِراس، فلا يُربط بحسابين. ألغِ ربطه من ذلك الحساب أولاً.`;
    case "provider-taken":
      return `في حسابك حسابُ ${name} آخرُ مربوطٌ من قبل. ألغِ ربطه أولاً لتربط غيره.`;
    case "inactive":
      return "هذا الحساب موقوف. راجع أستاذ المقرر أو إدارة مِراس.";
    case "password-required":
      return `أكّد كلمة المرور لتربط حساب ${name}.`;
    case "password-wrong":
      return "كلمة المرور غير صحيحة.";
    case "session-ended":
      return "انتهت جلستك قبل إتمام الربط. ادخل من جديد ثم أعد الربط.";
    case "public-device":
      return "لا يُربط حساب أبل أو قوقل من جلسة الكمبيوتر العام. اربطه من جهازك الشخصي.";
    case "cancelled":
      return `أُلغي الدخول إلى ${name} قبل إتمامه. لم يتغيّر شيء.`;
    case "expired":
      return "انتهت مهلة الطلب. أعد المحاولة.";
    case "unavailable":
      return `الدخول بحساب ${name} غير متاح هنا الآن.`;
    case "demo":
      return "ربط حساب أبل أو قوقل غير متاح في البيئة التجريبية.";
    case "admin-excluded":
      return "حساب الإدارة محميّ: يدخل بكلمة المرور أو البصمة فقط، ولا يُربط بحساب أبل أو قوقل.";
    case "too-many":
      return "محاولات كثيرة جداً. حاول بعد دقيقة.";
    case "failed":
    default:
      return `تعذّر التحقق من حسابك لدى ${name}. أعد المحاولة، أو ادخل بكلمة المرور.`;
  }
}

/** تحدّي PKCE الذي يحمله التطبيق الرسمي، ورمز الإكمال لمرةٍ واحدة: 43 حرفاً base64url. */
export const IDENTITY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const IDENTITY_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

/** مفاتيح sessionStorage التي تنقل الربط بين الصفحة وصفحة الرجوع في التبويب نفسه. */
export const IDENTITY_BIND_STORAGE_KEY = "miras_idp_bind";
export const IDENTITY_TICKET_STORAGE_KEY = "miras_idp_ticket";

/** المسار الذي تنتهي عليه ورقة التطبيق (ASWebAuthenticationSession ‎.https‎، iOS 17.4+). */
export const IDENTITY_APP_DONE_PATH = "/app-handoff/done";
