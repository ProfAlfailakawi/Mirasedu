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

/** يكتب القائمة كما هي (أسماء فقط)، ويمحو المفتاح حين تفرغ. */
export function writeLinkedProviders(values: unknown[], storage: FlagStorage | null = defaultStorage()): IdentityProvider[] {
  const next = normalize(Array.isArray(values) ? values : []);
  if (!storage) return next;
  try {
    if (next.length) storage.setItem(LINKED_PROVIDERS_STORAGE_KEY, JSON.stringify(next));
    else storage.removeItem(LINKED_PROVIDERS_STORAGE_KEY);
  } catch {}
  announce();
  return next;
}

export const addLinkedProvider = (provider: IdentityProvider, storage: FlagStorage | null = defaultStorage()) =>
  writeLinkedProviders([...readLinkedProviders(storage), provider], storage);

export const removeLinkedProvider = (provider: IdentityProvider, storage: FlagStorage | null = defaultStorage()) =>
  writeLinkedProviders(readLinkedProviders(storage).filter((value) => value !== provider), storage);

export const clearLinkedProviders = (storage: FlagStorage | null = defaultStorage()) => writeLinkedProviders([], storage);

/**
 * يطابق العلامة مع ردّ `GET /api/auth/identity/links`. ردٌّ فاشل، أو ردٌّ لا يعرف شيئاً عن
 * الحساب (جهاز عام أو حساب العرض)، لا يغيّرها. تعيد العلامة بعد التحديث، أو null إن لم تتغير.
 */
export function syncLinkedProvidersFromLinks(
  result: { ok: boolean; data?: any },
  storage: FlagStorage | null = defaultStorage(),
): IdentityProvider[] | null {
  if (!result?.ok || !Array.isArray(result.data?.links)) return null;
  const reason = result.data?.available === false ? result.data?.reason : "";
  if (reason === "public-device" || reason === "demo") return null;
  return writeLinkedProviders(
    result.data.links.map((row: any) => row?.provider),
    storage,
  );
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
