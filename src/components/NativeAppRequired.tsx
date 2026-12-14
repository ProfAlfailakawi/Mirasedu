import { useState, type FormEvent } from "react";
import {
  APP_STORE_URL,
  detectInstallPlatform,
  PLAY_STORE_URL,
} from "../shared/install-banner";

type NativeAppRequiredProps = { initialStudentName?: string };

export default function NativeAppRequired({
  initialStudentName = "",
}: NativeAppRequiredProps = {}) {
  const [studentNumber, setStudentNumber] = useState("");
  const [studentName, setStudentName] = useState(initialStudentName);
  const [requiresApp, setRequiresApp] = useState(Boolean(initialStudentName));
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const platform = detectInstallPlatform(
    navigator.userAgent,
    navigator.maxTouchPoints,
  );
  const stores =
    platform === "ios"
      ? [["تحميل من App Store", APP_STORE_URL]]
      : platform === "android"
        ? [["تحميل من Google Play", PLAY_STORE_URL]]
        : [
            ["تحميل من App Store", APP_STORE_URL],
            ["تحميل من Google Play", PLAY_STORE_URL],
          ];

  const checkStudentNumber = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (checking || studentNumber.length < 4) return;
    setChecking(true);
    setError("");
    try {
      const response = await fetch("/api/auth/identify-app-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ identity: studentNumber }),
      });
      const data = await response.json().catch(() => ({}));
      if (data.role === "teacher" || data.role === "admin") {
        setError("هذا الرقم لحساب معلم. استخدم رابط دخول المعلم من الويب.");
        return;
      }
      if (
        response.ok &&
        (data.role === "student" ||
          data.status === "account" ||
          data.status === "signup" ||
          data.status === "demo")
      ) {
        setStudentName(String(data.firstName || "").trim());
        setRequiresApp(true);
        return;
      }
      setError(
        data.error ||
          "لم نتمكن من التحقق من الرقم. تأكد منه أو تواصل مع معلمك.",
      );
    } catch {
      setError("تعذر التحقق من الرقم حالياً. حاول مرة أخرى بعد قليل.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <main className="miras-app-access-gate" dir="rtl" lang="ar">
      <section
        className="miras-app-access-card"
        aria-labelledby="miras-app-access-title"
      >
        <img src="/icon-192.png" alt="مِراس" />
        <p className="miras-app-access-brand">مِراس</p>
        <h1 id="miras-app-access-title">
          {requiresApp && studentName
            ? `مرحباً ${studentName}`
            : "للطالب: استخدم تطبيق مِراس"}
        </h1>
        <p className="miras-app-access-description">
          {requiresApp
            ? "دخول الطالب من المتصفح غير متاح. يرجى تحميل تطبيق مِراس ثم تسجيل الدخول برقمك لمتابعة مقرراتك واختباراتك."
            : "أدخل رقمك المدني أو الجامعي لنتحقق من حسابك. لا يمكن إكمال دخول الطالب من المتصفح؛ يجب استخدام تطبيق مِراس."}
        </p>
        {!requiresApp && (
          <form className="miras-app-access-form" onSubmit={checkStudentNumber}>
            <label htmlFor="miras-app-access-student-number">
              الرقم المدني أو الجامعي
            </label>
            <input
              id="miras-app-access-student-number"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              dir="ltr"
              placeholder="أدخل الرقم"
              value={studentNumber}
              onChange={(event) => {
                const digits = event.target.value
                  .replace(/[٠-٩]/g, (digit) =>
                    String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)),
                  )
                  .replace(/[۰-۹]/g, (digit) =>
                    String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)),
                  )
                  .replace(/\D/g, "");
                setStudentNumber(digits);
                setStudentName("");
                setRequiresApp(false);
                setError("");
              }}
              aria-describedby={error ? "miras-app-access-error" : undefined}
            />
            <button
              type="submit"
              disabled={checking || studentNumber.length < 4}
            >
              {checking ? "جارٍ التحقق…" : "تحقق من الرقم"}
            </button>
            {error && (
              <p
                id="miras-app-access-error"
                className="miras-app-access-error"
                role="alert"
              >
                {error}
              </p>
            )}
          </form>
        )}
        <nav className="miras-app-access-stores" aria-label="تحميل تطبيق مِراس">
          {stores.map(([label, url]) => (
            <a key={url} href={url}>
              {label}
            </a>
          ))}
        </nav>
        <a className="miras-app-access-teacher-link" href="/?miras_teacher=1">
          دخول المعلم من الويب
        </a>
        <p className="miras-app-access-footnote">
          بعد التثبيت، افتح مِراس من التطبيق.
        </p>
      </section>
    </main>
  );
}
