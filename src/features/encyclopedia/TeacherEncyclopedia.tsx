// أدوات الأستاذ لمساق الموسوعة: عرض الإضافة بعد إنشاء مقرر جديد، وزر صغير على
// بطاقة المقرر يفتح الورقة نفسها للتفعيل أو الإيقاف وتحديد موعد الاختبار.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CORE_UNITS, ENCYCLOPEDIA_TITLE } from "./data";
import "./encyclopedia.css";

export type EncyclopediaSection = { code: string; courseName: string; encyclopediaEnabled?: boolean; encyclopediaExamDate?: string };

type Row = { id: string; name: string; units: number; lastExam: { s: number; t: number } | null };

export function EncyclopediaOffer({ section, mode, headers, onDone, onClose }: {
  section: EncyclopediaSection;
  /** offer: بعد إنشاء المقرر مباشرة. manage: من بطاقة مقرر قائم. */
  mode: "offer" | "manage";
  headers: () => Record<string, string>;
  onDone: () => unknown;
  onClose: () => void;
}) {
  const enabled = section.encyclopediaEnabled === true;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [examDate, setExamDate] = useState(section.encyclopediaExamDate || "");
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (mode !== "manage" || !enabled) return;
    let active = true;
    fetch(`/api/teacher/encyclopedia/${encodeURIComponent(section.code)}`, { headers: headers(), cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (active && Array.isArray(data?.students)) setRows(data.students); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [enabled, mode, section.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (next: boolean) => {
    setBusy(true); setError("");
    try {
      // مسار خاص بالموسوعة: يغيّر حقليها فقط، فلا يمسّ اسم المقرر ولا رمزه ولا فتحه.
      const response = await fetch(`/api/teacher/encyclopedia/${encodeURIComponent(section.code)}`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ enabled: next, examDate: next ? examDate : "" }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(typeof data?.error === "string" ? data.error : "");
      }
      await onDone();
      onClose();
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : "";
      setError(message || "تعذّر الحفظ الآن. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  };

  const started = rows?.filter((row) => row.units > 0 || row.lastExam).length || 0;

  return createPortal(
    <div className="ency-offer-veil" dir="rtl" lang="ar" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="ency-offer" role="dialog" aria-modal="true" aria-labelledby="ency-offer-title">
        <div className="ency-offer-dots" aria-hidden="true">
          {CORE_UNITS.map((unit, i) => <span key={unit.n} style={{ ["--u" as any]: unit.color, ["--i" as any]: i }} />)}
        </div>
        <h2 id="ency-offer-title">{mode === "offer" ? `هل تريد إضافة ${ENCYCLOPEDIA_TITLE}؟` : ENCYCLOPEDIA_TITLE}</h2>
        <p>
          {mode === "offer"
            ? `يظهر لطلبة «${section.courseName}» مساق من عشر محطات: الشروحات المرئية، الشرائح، الخرائط الذهنية، الواقع المعزز، والمراجعة مع محاكي الاختبار.`
            : enabled ? `مفعّلة لطلبة «${section.courseName}».` : `غير مفعّلة في «${section.courseName}».`}
        </p>
        {(mode === "offer" || enabled) && (
          <label className="ency-offer-date">
            <span>موعد الاختبار النهائي (اختياري) — قبله بأسبوع تتحول واجهة الطالب إلى وضع الاستعداد</span>
            <input type="date" value={examDate} onChange={(event) => setExamDate(event.target.value)} />
          </label>
        )}
        {mode === "manage" && enabled && rows && (
          <div className="ency-offer-stats">
            <div><b>بدأ المراجعة</b><span>{started} من {rows.length}</span></div>
            {rows.filter((row) => row.units > 0 || row.lastExam).sort((a, b) => b.units - a.units).slice(0, 40).map((row) => (
              <div key={row.id}><span>{row.name || row.id}</span><span>{row.units} / {CORE_UNITS.length}{row.lastExam ? ` · المحاكي ${row.lastExam.s}/${row.lastExam.t}` : ""}</span></div>
            ))}
          </div>
        )}
        {error && <p role="alert" style={{ color: "#ff8fa0", marginTop: 12 }}>{error}</p>}
        <div className="ency-offer-actions">
          {mode === "offer" || !enabled ? (
            <button type="button" className="ency-offer-yes" disabled={busy} onClick={() => void save(true)}>{busy ? "…" : "أضِفها للمقرر"}</button>
          ) : (
            <button type="button" className="ency-offer-yes" disabled={busy} onClick={() => void save(true)}>{busy ? "…" : "حفظ"}</button>
          )}
          {mode === "manage" && enabled ? (
            <button type="button" className="ency-offer-no" disabled={busy} onClick={() => void save(false)}>إيقاف الموسوعة في هذا المقرر</button>
          ) : (
            <button type="button" className="ency-offer-no" disabled={busy} onClick={onClose}>ليس الآن</button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
