/*
 * «حسابٌ واحد»: الدخول بحساب أبل أو قوقل المربوط، وورقة ربطه من قائمة الحساب.
 *
 * لا يُنشئ هذا حساباً أبداً: الحساب ينشئه المعلّم/المدير (أو يفعّله الطالب بكود المقرر)،
 * ثم يربط صاحبه حساب أبل أو قوقل من قائمة حسابه، فيدخل به بعدها بلمسة. هوية غير مربوطة
 * تُرفض برسالة «غير مربوط». الخادم: src/server/identityLinks.ts.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { KeyRound, Link2, Unlink, X } from "lucide-react";
import {
  IDENTITY_PROVIDERS,
  PROVIDER_NAME,
  identityMessage,
  type IdentityOutcome,
  type IdentityProvider,
} from "../shared/linked-sign-in";
import {
  confirmIdentityLink,
  currentIdentityEnv,
  fetchIdentityLinks,
  fetchIdentityProviders,
  identitySurface,
  outcomeOf,
  parseIdentityReturn,
  redeemIdentityTicket,
  startIdentityFlow,
  stripIdentityReturn,
  takeStoredTicket,
  unlinkIdentity,
  type IdentitySurface,
} from "../shared/linked-sign-in-client";
import {
  LINKED_PROVIDERS_EVENT,
  LINKED_PROVIDERS_STORAGE_KEY,
  addLinkedProvider,
  readLinkedProviders,
  removeLinkedProvider,
  flagWritesAllowed,
  forgetIfNotLinked,
  syncLinkedProvidersFromLinks,
  visibleSignInProviders,
} from "../shared/linked-providers-flag";

/**
 * قراءةٌ خفيفة لقائمة الحسابات المربوطة بعد الدخول بكلمة المرور أو البصمة، لتحديث علامة الجهاز.
 * فشلها صامت ولا يغيّر العلامة.
 */
export async function refreshLinkedProvidersFlag(headers: Record<string, string>) {
  /* SEB أو جهازٌ عام: لا كتابة، فلا داعي للنداء أصلاً. */
  if (!flagWritesAllowed()) return;
  syncLinkedProvidersFromLinks(await fetchIdentityLinks(headers));
}

/** علامة هذا الجهاز، وتتبع تغيّرها (في هذا التبويب أو غيره). */
function useLinkedProviders(): IdentityProvider[] {
  const [linked, setLinked] = useState<IdentityProvider[]>(() => readLinkedProviders());
  useEffect(() => {
    const refresh = () => setLinked(readLinkedProviders());
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === LINKED_PROVIDERS_STORAGE_KEY) refresh();
    };
    window.addEventListener(LINKED_PROVIDERS_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(LINKED_PROVIDERS_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return linked;
}

/** علامتا أبل وقوقل (شكلاهما وألوانهما كما تشترطه إرشادات كلٍّ منهما؛ لا تُلوَّنان بألوان مِراس). */
export function AppleMark() {
  return (
    <svg className="miras-idp-mark miras-idp-mark--apple" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M16.37 12.75c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.48.83-.72 0-1.82-.81-3-.79-1.54.02-2.96.9-3.76 2.28-1.6 2.78-.41 6.9 1.15 9.16.77 1.1 1.68 2.34 2.87 2.3 1.15-.05 1.59-.74 2.98-.74 1.39 0 1.78.74 3 .72 1.24-.02 2.02-1.12 2.78-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.43-3.69zM14.1 5.98c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28z"
      />
    </svg>
  );
}

export function GoogleMark() {
  return (
    <svg className="miras-idp-mark miras-idp-mark--google" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

const MARK: Record<IdentityProvider, () => ReactElement> = { apple: AppleMark, google: GoogleMark };

type Switches = Record<IdentityProvider, boolean>;
const OFF: Switches = { apple: false, google: false };

function useSurface(): IdentitySurface {
  const [surface] = useState<IdentitySurface>(() => identitySurface(currentIdentityEnv()));
  return surface;
}

/* ── أزرار شاشة الدخول ── */
export function LinkedSignInButtons({
  headers,
  onSignedIn,
  onError,
  disabled,
}: {
  headers: () => Record<string, string>;
  onSignedIn: (data: any) => void | Promise<void>;
  onError: (message: string) => void;
  disabled?: boolean;
}) {
  const surface = useSurface();
  const linked = useLinkedProviders();
  const anyLinked = linked.length > 0;
  const [switches, setSwitches] = useState<Switches>(OFF);
  const [busy, setBusy] = useState<IdentityProvider | null>(null);

  useEffect(() => {
    /* جهازٌ بلا حسابٍ مربوط: لا أزرار، فلا داعي لسؤال الخادم عن المزوّدين. */
    if (surface === "none" || !anyLinked) return;
    let alive = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) =>
      void fetchIdentityProviders(headers()).then((result) => {
        if (!alive) return;
        if (result.ok) setSwitches({ apple: result.data?.apple === true, google: result.data?.google === true });
        /* زحامٌ عابر (429 أو انقطاع): محاولةٌ ثانية واحدة بعد مهلة، بدل إخفاء الأزرار بصمت. */
        else if (attempt === 0 && (result.status === 429 || result.status === 0)) {
          const wait = Number(result.retryAfter || 0) * 1000;
          retry = setTimeout(() => load(1), Math.min(Math.max(wait, 1500), 10_000));
        }
      });
    load(0);
    return () => {
      alive = false;
      if (retry) clearTimeout(retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface, anyLinked]);

  const start = async (provider: IdentityProvider) => {
    if (busy) return;
    setBusy(provider);
    try {
      const result = await startIdentityFlow("signin", provider, headers(), { surface });
      if (result.kind === "navigating") return;
      if (result.kind === "outcome") {
        forgetIfNotLinked(result.outcome, provider);
        if (result.outcome !== "cancelled") onError(identityMessage(result.outcome, provider));
        return;
      }
      const redeemed = await redeemIdentityTicket(result.ticket, headers(), result.verifier);
      if (redeemed.ok) {
        addLinkedProvider(provider);
        await onSignedIn(redeemed.data);
        return;
      }
      forgetIfNotLinked(outcomeOf(redeemed), provider);
      onError(redeemed.data?.code === "refused" ? redeemed.data.error : identityMessage(outcomeOf(redeemed), provider));
    } finally {
      setBusy(null);
    }
  };

  const visible = visibleSignInProviders(switches, linked);
  if (surface === "none" || !visible.length) return null;
  return (
    <div className="miras-idp-signin" role="group" aria-label="الدخول بحسابٍ مربوط">
      {visible.map((provider) => {
        const Mark = MARK[provider];
        return (
          <button
            key={provider}
            type="button"
            className={`miras-idp-button miras-idp-button--${provider}`}
            disabled={disabled || !!busy}
            aria-busy={busy === provider}
            aria-label={`الدخول بحساب ${PROVIDER_NAME[provider]}`}
            onClick={() => void start(provider)}
          >
            <Mark />
            <span>بحساب {PROVIDER_NAME[provider]}</span>
          </button>
        );
      })}
      <p className="miras-idp-signin-hint">لمن ربط حسابه من قائمة حسابه بعد الدخول بكلمة المرور.</p>
    </div>
  );
}

/* ── العودة من المزوّد (المتصفح) ── */
/**
 * تُقرأ معاملات العودة مرةً عند أول رسم وتُمحى من العنوان. أمّا تذكرة الربط في sessionStorage
 * فلا تُستهلك حتى تكون الجلسة جاهزة (`ready`): الأستاذ الذي يفتح جلسته بالبصمة أولاً لا يفقدها.
 */
export function useIdentityReturn({
  headers,
  hasSession,
  ready,
  onSignedIn,
  onError,
  onLinkResult,
}: {
  headers: () => Record<string, string>;
  hasSession: boolean;
  /** الجلسة المحفوظة جاهزة للاستعمال (لا قفل بصمة ينتظر). */
  ready: boolean;
  onSignedIn: (data: any) => void | Promise<void>;
  onError: (message: string) => void;
  onLinkResult: (message: string, ok: boolean) => void;
}) {
  const pending = useRef<ReturnType<typeof parseIdentityReturn> | undefined>(undefined);
  const done = useRef(false);
  if (pending.current === undefined && typeof window !== "undefined") {
    pending.current = parseIdentityReturn(window.location.search);
    if (pending.current) stripIdentityReturn(window.location, window.history);
  }
  useEffect(() => {
    const back = pending.current;
    if (done.current || !back || typeof window === "undefined") return;
    /* ربطٌ ينتظر جلسةً محفوظة لم تُفتح بعد (قفل البصمة): لا نلمس التذكرة. */
    if (back.outcome === "continue" && back.kind === "link" && hasSession && !ready) return;
    done.current = true;
    let storage: Storage | null = null;
    try {
      storage = window.sessionStorage;
    } catch {}
    const stored = back.outcome === "continue" ? takeStoredTicket(storage) : null;
    const provider = stored?.provider ?? back.provider;
    void (async () => {
      if (back.outcome !== "continue") {
        if (back.kind === "signin") forgetIfNotLinked(back.outcome, provider);
        if (back.outcome === "cancelled") return;
        if (back.kind === "link") onLinkResult(identityMessage(back.outcome, provider), false);
        else onError(identityMessage(back.outcome, provider));
        return;
      }
      if (!stored) {
        (back.kind === "link" ? (m: string) => onLinkResult(m, false) : onError)(identityMessage("expired", provider));
        return;
      }
      if (stored.kind === "link") {
        if (!hasSession) return onError(identityMessage("session-ended", provider));
        const confirmed = await confirmIdentityLink(stored.ticket, headers());
        if (confirmed.ok) addLinkedProvider(stored.provider);
        onLinkResult(identityMessage(outcomeOf(confirmed), provider), confirmed.ok);
        return;
      }
      const redeemed = await redeemIdentityTicket(stored.ticket, headers());
      if (redeemed.ok) {
        addLinkedProvider(stored.provider);
        await onSignedIn(redeemed.data);
        return;
      }
      forgetIfNotLinked(outcomeOf(redeemed), stored.provider);
      onError(redeemed.data?.code === "refused" ? redeemed.data.error : identityMessage(outcomeOf(redeemed), provider));
    })();
    // يُعاد الفحص حين تجهز الجلسة (فتحها بالبصمة) فقط.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hasSession]);
}

/* ── ورقة «حساب أبل أو قوقل» في قائمة الحساب ── */
type LinkRow = { provider: IdentityProvider; label: string; linkedAt: string; lastUsedAt: string | null };

const formatDate = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("ar-KW", { dateStyle: "medium" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

export function LinkedAccountsSheet({
  open,
  onClose,
  headers,
  role,
  notice,
}: {
  open: boolean;
  onClose: () => void;
  headers: () => Record<string, string>;
  role: "teacher" | "student";
  notice?: { message: string; ok: boolean } | null;
}) {
  const surface = useSurface();
  const titleId = useId();
  const passwordId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [switches, setSwitches] = useState<Switches>(OFF);
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [unavailable, setUnavailable] = useState<string>("");
  /* حسابٌ لا يُربط (الإدارة، linkable=false في الخادم): جملةٌ واحدة بدل صفوف المزوّدين وأزرارها. */
  const [excluded, setExcluded] = useState(false);
  const [busy, setBusy] = useState<IdentityProvider | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [password, setPassword] = useState("");
  /* الطالب يؤكّد كلمة مروره دائماً (جلسته تتجدّد بصمت)، والمعلّم إن لم يدخل للتوّ. */
  const [needPassword, setNeedPassword] = useState(role === "student");

  const headersRef = useRef(headers);
  headersRef.current = headers;
  const load = useCallback(async () => {
    setLoading(true);
    const result = await fetchIdentityLinks(headersRef.current());
    setLoading(false);
    if (!result.ok) {
      setUnavailable(identityMessage(outcomeOf(result)));
      return;
    }
    setExcluded(result.data?.available === false && result.data?.reason === "admin-excluded");
    syncLinkedProvidersFromLinks(result);
    setSwitches({ apple: result.data?.providers?.apple === true, google: result.data?.providers?.google === true });
    setLinks(Array.isArray(result.data?.links) ? result.data.links : []);
    if (result.data?.available === false) {
      const reason = result.data?.reason as IdentityOutcome | undefined;
      setUnavailable(
        identityMessage(reason === "public-device" || reason === "demo" || reason === "admin-excluded" ? reason : "unavailable"),
      );
    } else setUnavailable("");
  }, []);

  useEffect(() => {
    if (!open) return;
    setMessage(notice ? { text: notice.message, ok: notice.ok } : null);
    setPassword("");
    setNeedPassword(role === "student");
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    sheetRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open]);

  const link = async (provider: IdentityProvider) => {
    if (busy) return;
    if (needPassword && !password.trim()) {
      setMessage({ text: identityMessage("password-required", provider), ok: false });
      return;
    }
    setBusy(provider);
    setMessage(null);
    try {
      const result = await startIdentityFlow("link", provider, headers(), {
        surface,
        password: needPassword ? password.trim() : undefined,
      });
      if (result.kind === "navigating") return;
      if (result.kind === "outcome") {
        if (result.outcome === "password-required") setNeedPassword(true);
        if (result.outcome !== "cancelled")
          setMessage({ text: result.message || identityMessage(result.outcome, provider), ok: false });
        return;
      }
      const confirmed = await confirmIdentityLink(result.ticket, headers(), result.verifier);
      if (confirmed.ok) addLinkedProvider(provider);
      setMessage({ text: identityMessage(outcomeOf(confirmed), provider), ok: confirmed.ok });
      setPassword("");
      await load();
    } finally {
      setBusy(null);
    }
  };

  const unlink = async (provider: IdentityProvider) => {
    if (busy) return;
    setBusy(provider);
    setMessage(null);
    try {
      const result = await unlinkIdentity(provider, headers());
      /* أُلغي، أو لم يكن مربوطاً أصلاً (404): في الحالتين لا يبقى زرّه على هذا الجهاز. */
      if (result.ok || result.status === 404) removeLinkedProvider(provider);
      setMessage({ text: result.ok ? identityMessage("unlinked", provider) : identityMessage(outcomeOf(result), provider), ok: result.ok });
      await load();
    } finally {
      setBusy(null);
    }
  };

  if (!open || typeof document === "undefined") return null;
  const linkedBy = new Map<IdentityProvider, LinkRow>(links.map((row) => [row.provider, row]));
  const offered = IDENTITY_PROVIDERS.filter((provider) => switches[provider] || linkedBy.has(provider));
  const canLink = surface !== "none" && !unavailable;

  return createPortal(
    <div className="miras-idp-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={sheetRef}
        className="miras-idp-sheet miras-shadow-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        dir="rtl"
      >
        <header className="miras-idp-sheet-head">
          <h2 id={titleId}>حساب أبل أو قوقل</h2>
          <button type="button" className="miras-idp-close" aria-label="إغلاق" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </header>
        <p className="miras-idp-lead">
          اربط حساب أبل أو قوقل بحسابك في مِراس لتدخل به بلمسة. لا يُنشئ حساباً جديداً، ويُلغى الربط تلقائياً إذا تغيّرت كلمة المرور.
        </p>

        {message && (
          <p role={message.ok ? "status" : "alert"} className={`miras-idp-message ${message.ok ? "is-ok" : "is-error"}`}>
            {message.text}
          </p>
        )}

        {loading ? (
          <p className="miras-idp-muted" role="status">
            جارٍ التحميل…
          </p>
        ) : excluded ? (
          <p className="miras-idp-muted">{identityMessage("admin-excluded")}</p>
        ) : !offered.length ? (
          <p className="miras-idp-muted">{unavailable || identityMessage("unavailable")}</p>
        ) : (
          <>
            {unavailable && <p className="miras-idp-muted">{unavailable}</p>}
            <ul className="miras-idp-list">
              {offered.map((provider) => {
                const Mark = MARK[provider];
                const row = linkedBy.get(provider);
                return (
                  <li key={provider} className="miras-idp-row">
                    <span className={`miras-idp-row-mark miras-idp-row-mark--${provider}`}>
                      <Mark />
                    </span>
                    <span className="miras-idp-row-text">
                      <strong>حساب {PROVIDER_NAME[provider]}</strong>
                      <small>
                        {row
                          ? `${row.label || "مربوط"} · رُبط ${formatDate(row.linkedAt)}${row.lastUsedAt ? ` · آخر دخول ${formatDate(row.lastUsedAt)}` : ""}`
                          : "غير مربوط"}
                      </small>
                    </span>
                    {row ? (
                      <button
                        type="button"
                        className="miras-idp-action is-danger"
                        disabled={!!busy}
                        aria-busy={busy === provider}
                        onClick={() => void unlink(provider)}
                      >
                        <Unlink aria-hidden="true" />
                        <span>إلغاء الربط</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="miras-idp-action is-brand"
                        disabled={!!busy || !canLink || !switches[provider]}
                        aria-busy={busy === provider}
                        onClick={() => void link(provider)}
                      >
                        <Link2 aria-hidden="true" />
                        <span>ربط</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {canLink && needPassword && offered.some((provider) => !linkedBy.has(provider) && switches[provider]) && (
              <div className="miras-idp-password">
                <label htmlFor={passwordId}>
                  <KeyRound aria-hidden="true" />
                  <span>أكّد كلمة مرور مِراس للربط</span>
                </label>
                <input
                  id={passwordId}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  dir="ltr"
                />
              </div>
            )}
            {surface === "none" && (
              <p className="miras-idp-muted">الربط متاح من المتصفح ومن تطبيق iPhone المحدَّث. الحسابات المربوطة تعمل هناك.</p>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
