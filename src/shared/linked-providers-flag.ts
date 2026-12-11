/**
 * علامة «هذا الجهاز عليه حسابٌ مربوط بأبل/قوقل».
 *
 * أزرار «الدخول بأبل/قوقل» في شاشة الدخول لا تظهر إلا لمزوّدٍ في هذه العلامة (ومفعّلٍ في الخادم).
 * تُحفظ في localStorage مصفوفةً من أسماء المزوّدين فقط: ["apple"] أو ["google"] أو كلاهما.
 * لا معرّف ولا بريد ولا sub ولا تذكرة ولا رمز: لا تكشف شيئاً عن صاحب الحساب.
 *
 * تُحدَّث بعد: ربطٍ ناجح، دخولٍ بحسابٍ مربوط، كل تحميلٍ لقائمة الحسابات المربوطة، ودخولٍ
 * بكلمة المرور أو البصمة (بقراءةٍ خفيفة للقائمة). تُنقص بعد إلغاء الربط، وتُمحى حين تفرغ
 * القائمة وعند طلب حذف الحساب. الخروج لا يمسّها: هي ما يُبقي الأزرار لصاحب الجهاز بعد خروجه.
 */
import { IDENTITY_PROVIDERS, isIdentityProvider, type IdentityProvider } from "./linked-sign-in";

export const LINKED_PROVIDERS_STORAGE_KEY = "miras.linkedProviders";
/** يُبثّ في النافذة كلما تغيّرت العلامة، لتتبعها الأزرار المرسومة دون إعادة تحميل. */
export const LINKED_PROVIDERS_EVENT = "miras:linked-providers";

type FlagStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** ما تحتاجه الحارسة: متصفح الجهاز وتخزين الجلسة (لعلامتَي SEB والجهاز العام). */
export type FlagWriteEnv = { userAgent: string; session: Pick<Storage, "getItem"> | null };

/** مفتاحا App.tsx: جلسة SEB (mirasSebSession) وجلسة الجهاز العام للمعلّم. */
const SEB_SESSION_MARKER = "mirasSebSession";
const PUBLIC_TEACHER_SESSION_KEY = "miras_public_teacher_session_v1";

export function currentFlagWriteEnv(): FlagWriteEnv {
  let session: Pick<Storage, "getItem"> | null = null;
  try {
    session = typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {}
  return { userAgent: typeof navigator !== "undefined" ? String(navigator.userAgent || "") : "", session };
}

/**
 * لا تُكتب العلامة في متصفح الاختبار الآمن (SEB) ولا في جلسة جهازٍ عام: ذاك جهازٌ ليس لصاحب
 * الحساب، فلا يُترك عليه أثرٌ لحسابه. الحارسة هنا لا عند كل نداء، فلا يفلت منها مُستدعٍ.
 * (نفس فحص isSafeExamBrowserSession في App.tsx، بلا آثاره الجانبية.)
 */
export function flagWritesAllowed(env: FlagWriteEnv = currentFlagWriteEnv()): boolean {
  if (/SafeExamBrowser|SEB/i.test(env.userAgent || "")) return false;
  try {
    if (env.session?.getItem(SEB_SESSION_MARKER) === "1") return false;
    if (env.session?.getItem(PUBLIC_TEACHER_SESSION_KEY)) return false;
  } catch {}
  return true;
}

function defaultStorage(): FlagStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

const normalize = (values: unknown[]): IdentityProvider[] =>
  IDENTITY_PROVIDERS.filter((provider) => values.some((value) => value === provider && isIdentityProvider(value)));

/** المزوّدون المحفوظون لهذا الجهاز (قيمة تالفة أو غريبة = لا شيء). */
export function readLinkedProviders(storage: FlagStorage | null = defaultStorage()): IdentityProvider[] {
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(LINKED_PROVIDERS_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? normalize(parsed) : [];
  } catch {
    return [];
  }
}

function announce() {
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(LINKED_PROVIDERS_EVENT));
  } catch {}
}

/** يكتب القائمة كما هي (أسماء فقط)، ويمحو المفتاح حين تفرغ. في SEB أو جهازٍ عام: لا كتابة. */
export function writeLinkedProviders(
  values: unknown[],
  storage: FlagStorage | null = defaultStorage(),
  env: FlagWriteEnv = currentFlagWriteEnv(),
): IdentityProvider[] {
  if (!flagWritesAllowed(env)) return readLinkedProviders(storage);
  const next = normalize(Array.isArray(values) ? values : []);
  if (!storage) return next;
  try {
    if (next.length) storage.setItem(LINKED_PROVIDERS_STORAGE_KEY, JSON.stringify(next));
    else storage.removeItem(LINKED_PROVIDERS_STORAGE_KEY);
  } catch {}
  announce();
  return next;
}

export const addLinkedProvider = (
  provider: IdentityProvider,
  storage: FlagStorage | null = defaultStorage(),
  env: FlagWriteEnv = currentFlagWriteEnv(),
) => writeLinkedProviders([...readLinkedProviders(storage), provider], storage, env);

export const removeLinkedProvider = (
  provider: IdentityProvider,
  storage: FlagStorage | null = defaultStorage(),
  env: FlagWriteEnv = currentFlagWriteEnv(),
) => writeLinkedProviders(readLinkedProviders(storage).filter((value) => value !== provider), storage, env);

export const clearLinkedProviders = (storage: FlagStorage | null = defaultStorage(), env: FlagWriteEnv = currentFlagWriteEnv()) =>
  writeLinkedProviders([], storage, env);

/**
 * يطابق العلامة مع ردّ `GET /api/auth/identity/links`. ردٌّ فاشل، أو ردٌّ لا يعرف شيئاً عن
 * الحساب (جهاز عام أو حساب العرض)، لا يغيّرها. تعيد العلامة بعد التحديث، أو null إن لم تتغير.
 */
export function syncLinkedProvidersFromLinks(
  result: { ok: boolean; data?: any },
  storage: FlagStorage | null = defaultStorage(),
  env: FlagWriteEnv = currentFlagWriteEnv(),
): IdentityProvider[] | null {
  if (!flagWritesAllowed(env)) return null;
  if (!result?.ok || !Array.isArray(result.data?.links)) return null;
  const reason = result.data?.available === false ? result.data?.reason : "";
  if (reason === "public-device" || reason === "demo") return null;
  return writeLinkedProviders(
    result.data.links.map((row: any) => row?.provider),
    storage,
    env,
  );
}

/**
 * هوية أبل/قوقل لم تعد مربوطة («not-linked»: ربطٌ ميت بعد تغيير كلمة المرور، أو أُلغي من جهازٍ
 * آخر): زرّها لا يبقى على هذا الجهاز. تعيد true إن أُزيل.
 */
export function forgetIfNotLinked(
  outcome: string,
  provider: IdentityProvider | null | undefined,
  storage: FlagStorage | null = defaultStorage(),
  env: FlagWriteEnv = currentFlagWriteEnv(),
): boolean {
  if (outcome !== "not-linked" || !provider || !isIdentityProvider(provider)) return false;
  removeLinkedProvider(provider, storage, env);
  return true;
}

/** ما يظهر في شاشة الدخول: مفعّلٌ في الخادم وموجودٌ في علامة هذا الجهاز. */
export function visibleSignInProviders(
  switches: Record<IdentityProvider, boolean>,
  linked: readonly IdentityProvider[],
): IdentityProvider[] {
  return IDENTITY_PROVIDERS.filter((provider) => switches[provider] === true && linked.includes(provider));
}

/**
 * حسابٌ لا يُربط بأبل/قوقل: الإدارة. يطابق قاعدة الخادم (linkable=false لمن دوره admin)،
 * فيُخفى مدخل «حساب أبل أو قوقل» من قائمته بدل أزرار ربطٍ لا تعمل. الخادم يبقى الحَكَم.
 */
export const isLinkExcludedSession = (session: { role?: unknown } | null | undefined) =>
  String(session?.role || "").trim().toLowerCase() === "admin";
