// بطاقة دخول الطالب إلى مساق الموسوعة. تسأل الخادم مرة واحدة: إن لم يكن أي من
// مقررات الطالب مفعَّلاً فيه المساق فلا تُرسم إطلاقاً، فلا يتغيّر شيء على غيرهم.
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { CORE_UNITS, ENCYCLOPEDIA_TITLE, unitsDone, type ReviewStore } from "./data";
import "./encyclopedia.css";

const EncyclopediaStudio = lazy(() => import("./EncyclopediaStudio"));

type Access = { enabled: boolean; progress: Record<string, any>; examDate?: string; mediaToken: string };

function currentTheme(): "light" | "dark" {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") return attr;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function EncyclopediaEntry({ studentId, headers: headersProp }: { studentId: string; headers: () => Record<string, string> }) {
  // الأب يمرّر دالة جديدة مع كل رسم؛ تثبيتها يمنع إعادة الجلب والبحث في حلقة.
  const headersRef = useRef(headersProp);
  headersRef.current = headersProp;
  const headers = useCallback(() => headersRef.current(), []);
  const [access, setAccess] = useState<Access | null>(null);
  const [open, setOpen] = useState(false);
  const [store, setStore] = useState<ReviewStore>({});
  const [theme, setTheme] = useState<"light" | "dark">(currentTheme);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!studentId) return;
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}/encyclopedia`, { headers: headers(), cache: "no-store", signal });
      if (!response.ok) return;
      const data = await response.json();
      const examDate = (Array.isArray(data?.courses) ? data.courses : []).map((course: any) => String(course?.examDate || "")).filter(Boolean).sort()[0];
      setAccess({ enabled: data?.enabled === true, progress: data?.progress || {}, examDate, mediaToken: String(data?.mediaToken || "") });
      setStore(data?.progress || {});
    } catch {
      /* بلا اتصال: البطاقة لا تظهر، وبقية مساحة الطالب تعمل كما هي. */
    }
  }, [headers, studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const update = () => setTheme(currentTheme());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    media?.addEventListener?.("change", update);
    return () => { observer.disconnect(); media?.removeEventListener?.("change", update); };
  }, []);

  if (!access?.enabled) return null;
  const done = unitsDone(store);

  return (
    <>
      <button type="button" className="ency-entry" dir="rtl" onClick={() => setOpen(true)} aria-label={`افتح ${ENCYCLOPEDIA_TITLE}`} data-miras-encyclopedia-entry="true">
        <span className="ency-entry-text">
          <b>{ENCYCLOPEDIA_TITLE}</b>
          <i>{done ? `راجعت ${done} من ${CORE_UNITS.length} محطات` : "عشر محطات: شاهد، تصفّح، جرّب، راجع"}</i>
          <span className="ency-entry-line" aria-hidden="true">
            {CORE_UNITS.map((unit, index) => (
              <span key={unit.n} style={{ display: "contents" }}>
                {index > 0 && <em />}
                <span className={store[`u${unit.n}`] ? "is-done" : ""} style={{ ["--u" as any]: unit.color }} />
              </span>
            ))}
          </span>
        </span>
        <span className="ency-entry-go" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
        </span>
      </button>
      {open && (
        <Suspense fallback={null}>
          <EncyclopediaStudio
            studentId={studentId}
            headers={headers}
            initialProgress={{ ...access.progress, ...store, m: (store as any).m ?? access.progress?.m }}
            examDate={access.examDate}
            mediaToken={access.mediaToken}
            theme={theme}
            onProgress={setStore}
            onClose={() => { setOpen(false); void load(); }}
          />
        </Suspense>
      )}
    </>
  );
}
