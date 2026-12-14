import {
  APP_STORE_URL,
  detectInstallPlatform,
  PLAY_STORE_URL,
} from "../shared/install-banner";

type NativeAppRequiredProps = { initialStudentName?: string };

export default function NativeAppRequired({
  initialStudentName = "",
}: NativeAppRequiredProps = {}) {
  const studentName = String(initialStudentName || "").trim();
  const platform = detectInstallPlatform(
    navigator.userAgent,
    navigator.maxTouchPoints,
  );
  const stores =
    platform === "ios"
      ? [["تحميل تطبيق مِراس من App Store", APP_STORE_URL]]
      : platform === "android"
        ? [["تحميل تطبيق مِراس من Google Play", PLAY_STORE_URL]]
        : [
            ["تحميل تطبيق مِراس من App Store", APP_STORE_URL],
            ["تحميل تطبيق مِراس من Google Play", PLAY_STORE_URL],
          ];

  return (
    <main className="miras-app-access-gate" dir="rtl" lang="ar">
      <section
        className="miras-app-access-card"
        aria-labelledby="miras-app-access-title"
      >
        <img src="/icon-192.png" alt="مِراس" />
        <p className="miras-app-access-brand">مِراس</p>
        <h1 id="miras-app-access-title">
          {studentName ? `مرحباً ${studentName}` : "استخدم تطبيق مِراس للمتابعة"}
        </h1>
        <p className="miras-app-access-description">
          دخول الطالب من المتصفح غير متاح. حمّل تطبيق مِراس وسجّل الدخول برقمك
          لمتابعة مقرراتك واختباراتك.
        </p>
        <nav className="miras-app-access-stores" aria-label="تحميل تطبيق مِراس">
          {stores.map(([label, url]) => (
            <a key={url} href={url}>
              {label}
            </a>
          ))}
        </nav>
        <p className="miras-app-access-footnote">
          بعد التثبيت، افتح مِراس من التطبيق.
        </p>
      </section>
    </main>
  );
}
