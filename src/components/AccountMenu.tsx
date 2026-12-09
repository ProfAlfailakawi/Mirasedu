/*
 * قائمة الحساب — زرٌّ واحد في الترويسة يجمع ما لا يُستعمل كل يوم.
 *
 * كانت الترويسة تصفّ سبعة أزرار متساوية (السمة، التطبيق، البصمة، حذف الحساب،
 * الخروج…) فتأكل ربع الشاشة الأولى، ويقف «طلب حذف الحساب» بجوار الجرس كأنه
 * فعلٌ يومي. هنا تبقى الأفعال اليومية في الترويسة (الرئيسية والتنبيهات)،
 * وينتقل الباقي إلى ورقة واحدة: اسم الحساب، واختيار السمة، ثم الأفعال، ثم
 * الخروج في آخرها. لا يُحذف فعلٌ ولا يتغيّر سلوكه: كل بند ينادي الدالة نفسها.
 *
 * الورقة تُرسم في body (بوابة) حتى لا ترثها قواعد الترويسة القديمة، وتُغلق
 * بالنقر خارجها وبـEscape، وتعيد التركيز إلى زرّها عند الإغلاق.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Moon, Sun, SunMoon, ChevronLeft } from "lucide-react";

export type MirasThemePref = "light" | "dark" | "auto";

export const MIRAS_THEME_KEY = "miras_theme";

/**
 * اختيار المظهر المحفوظ. «تلقائي» هو الافتراضي (يتبع إعداد الجهاز)، ولا يتغيّر إلا
 * باختيار المستخدم نفسه: نهاري أو ليلي. أي قيمة قديمة غير معروفة (أو غيابها)
 * تُرحَّل إلى «تلقائي» وتُكتب صريحةً، لأن قشرة Apple الأصلية (NativeShell.swift)
 * تقرأ miras_theme مباشرة وتعدّ غيابه «فاتحاً». السكربت المضمّن في index.html
 * يطبّق القاعدة نفسها قبل أول رسم.
 */
export function readMirasThemePref(): MirasThemePref {
  try {
    const value = localStorage.getItem(MIRAS_THEME_KEY);
    if (value === "light" || value === "dark" || value === "auto") return value;
    localStorage.setItem(MIRAS_THEME_KEY, "auto");
  } catch {}
  return "auto";
}

export const MIRAS_THEME_PREF_LABEL: Record<MirasThemePref, string> = {
  auto: "تلقائي",
  light: "نهاري",
  dark: "ليلي",
};

export const MIRAS_THEME_PREF_ORDER: MirasThemePref[] = ["auto", "light", "dark"];

export const MIRAS_THEME_PREF_ICON: Record<MirasThemePref, ReactNode> = {
  auto: <SunMoon aria-hidden="true" />,
  light: <Sun aria-hidden="true" />,
  dark: <Moon aria-hidden="true" />,
};

export type AccountMenuItem = {
  key: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  onSelect: () => void;
  tone?: "default" | "danger" | "brand";
  busy?: boolean;
  disabled?: boolean;
};

type Props = {
  name: string;
  roleLabel: string;
  themePref: MirasThemePref;
  onThemePref: (pref: MirasThemePref) => void;
  items: AccountMenuItem[];
  logout?: AccountMenuItem;
  buttonClassName?: string;
};

function initialOf(name: string) {
  const clean = String(name || "")
    .replace(/^(د\.|أ\.|م\.)\s*/u, "")
    .replace(/\(.*?\)/g, "")
    .trim();
  return clean ? Array.from(clean)[0] : "م";
}

export default function AccountMenu({
  name,
  roleLabel,
  themePref,
  onThemePref,
  items,
  logout,
  buttonClassName = "",
}: Props) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  const place = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return setAnchor(null);
    const width = 320;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12);
    setAnchor({ top: rect.bottom + 10, left });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onResize = () => place();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    requestAnimationFrame(() => {
      sheetRef.current?.querySelector<HTMLElement>("[data-acct-focus]")?.focus();
    });
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) requestAnimationFrame(() => buttonRef.current?.focus());
  };

  const run = (item: AccountMenuItem) => {
    if (item.disabled || item.busy) return;
    close(false);
    // بعد إغلاق الورقة: بعض الأفعال تفتح نافذة أخرى أو تطلب البصمة من النظام.
    window.setTimeout(() => item.onSelect(), 0);
  };

  const renderItem = (item: AccountMenuItem) => (
    <button
      key={item.key}
      type="button"
      className={`miras-acct-item miras-acct-item--${item.tone || "default"}`}
      onClick={() => run(item)}
      disabled={item.disabled || item.busy}
      aria-busy={item.busy || undefined}
    >
      <span className="miras-acct-item-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span className="miras-acct-item-text">
        <span className="miras-acct-item-label">{item.label}</span>
        {item.hint && <span className="miras-acct-item-hint">{item.hint}</span>}
      </span>
      {item.tone !== "danger" && <ChevronLeft className="miras-acct-item-chev" aria-hidden="true" />}
    </button>
  );

  const prefs: Array<{ key: MirasThemePref; icon: ReactNode }> = MIRAS_THEME_PREF_ORDER.map((key) => ({
    key,
    icon: MIRAS_THEME_PREF_ICON[key],
  }));

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`miras-acct-button ${buttonClassName}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`الحساب والإعدادات: ${name}`}
        title="الحساب والإعدادات"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span className="miras-acct-avatar" aria-hidden="true">
          {initialOf(name)}
        </span>
      </button>
      {open &&
        createPortal(
          <div
            className="miras-acct-layer"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            <div
              ref={sheetRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="miras-acct-sheet"
              dir="rtl"
              style={anchor ? ({ "--acct-top": `${anchor.top}px`, "--acct-left": `${anchor.left}px` } as any) : undefined}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="miras-acct-grabber" aria-hidden="true" />
              <div className="miras-acct-head">
                <span className="miras-acct-avatar miras-acct-avatar--lg" aria-hidden="true">
                  {initialOf(name)}
                </span>
                <span className="miras-acct-who">
                  <span id={titleId} className="miras-acct-name">
                    {name}
                  </span>
                  <span className="miras-acct-role">{roleLabel}</span>
                </span>
              </div>

              <div className="miras-acct-section">
                <span className="miras-acct-section-title" id={`${titleId}-theme`}>
                  المظهر
                </span>
                <div className="miras-acct-seg" role="radiogroup" aria-labelledby={`${titleId}-theme`}>
                  {prefs.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      role="radio"
                      aria-checked={themePref === p.key}
                      data-acct-focus={themePref === p.key ? "" : undefined}
                      className="miras-acct-seg-btn"
                      onClick={() => onThemePref(p.key)}
                    >
                      {p.icon}
                      <span>{MIRAS_THEME_PREF_LABEL[p.key]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {items.length > 0 && <div className="miras-acct-list">{items.map(renderItem)}</div>}

              {logout && <div className="miras-acct-list miras-acct-list--end">{renderItem({ ...logout, tone: "danger" })}</div>}

              <nav className="miras-acct-legal" aria-label="الصفحات القانونية">
                <a href="/privacy-policy.html" target="_blank" rel="noopener">
                  سياسة الخصوصية
                </a>
                <span aria-hidden="true">·</span>
                <a href="/terms.html" target="_blank" rel="noopener">
                  شروط الاستخدام
                </a>
              </nav>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
