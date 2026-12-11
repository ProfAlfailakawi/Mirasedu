import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** «وضع الوقفة» — iPhone Duo half open, fold horizontal. The shell sets html[data-duo-stand] and the
 *  fold's edges; the exam pulse is then read from a distance above the fold and filtered below it.
 *  A layer over the page: leaving the posture removes it and the page is exactly as it was. */
const ATTENTION = ["محاولة غش", "خروج قبل التسليم", ""];

function useDuoStand() {
  const [on, setOn] = useState(() => document.documentElement.hasAttribute("data-duo-stand"));
  useEffect(() => {
    const read = () => setOn(document.documentElement.hasAttribute("data-duo-stand"));
    window.addEventListener("duo-stand", read);
    read();
    return () => window.removeEventListener("duo-stand", read);
  }, []);
  return on;
}

export default function DuoStandPulse({ title, rows }: { title: string; rows: any[] }) {
  const on = useDuoStand();
  const [onlyAttention, setOnlyAttention] = useState(true);
  if (!on) return null;
  const count = (text: string) => rows.filter((row) => String(row?.statusText || "") === text).length;
  const attention = rows.filter((row) => ATTENTION.includes(String(row?.statusText || "")));
  const shown = onlyAttention ? attention : rows;
  const figures = [
    { label: "يحلّ الآن", value: count("يحلّ بنشاط الآن") },
    { label: "سلّم", value: count("تسليم آمن مكتمل") },
    { label: "يحتاج متابعة", value: attention.length, alert: attention.length > 0 },
  ];
  return createPortal(
    <div className="miras-stand" dir="rtl">
      <section className="miras-stand-show" aria-live="polite" aria-label="نبض الاختبار">
        <h2>{title}</h2>
        <dl>
          {figures.map((f) => (
            <div key={f.label} data-alert={f.alert ? "" : undefined}>
              <dd><bdi dir="ltr">{f.value}</bdi></dd>
              <dt>{f.label}</dt>
            </div>
          ))}
        </dl>
        <p><bdi dir="ltr">{rows.length}</bdi> طالب في النبض · مباشر</p>
      </section>
      <section className="miras-stand-control" aria-label="طلبة الاختبار">
        <div role="group" aria-label="تصفية الطلبة">
          <button type="button" aria-pressed={onlyAttention} onClick={() => setOnlyAttention(true)}>يحتاج متابعة</button>
          <button type="button" aria-pressed={!onlyAttention} onClick={() => setOnlyAttention(false)}>الكل</button>
        </div>
        <ul>
          {shown.map((row) => (
            <li key={row.studentIdStr || row.st?.id}>
              <i className={row.statusColor} aria-hidden="true" />
              <strong>{row.st?.name || row.studentIdStr}</strong>
              <span>{row.statusText || "متابعة"}</span>
            </li>
          ))}
          {shown.length === 0 && <li className="miras-stand-none">لا أحد يحتاج متابعة الآن.</li>}
        </ul>
      </section>
    </div>,
    document.body,
  );
}
