import {
  APP_STORE_URL,
  detectInstallPlatform,
  PLAY_STORE_URL,
} from "../shared/install-banner";

export default function NativeAppRequired() {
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

  return (
    <main className="miras-app-access-gate" dir="rtl" lang="ar">
      <section
        className="miras-app-access-card"
        aria-labelledby="miras-app-access-title"
      >
        <img src="/icon-192.png" alt="مِراس" />
        <p className="miras-app-access-brand">مِراس</p>
        <h1 id="miras-app-access-title">للطالب: استخدم تطبيق مِراس</h1>
        <p className="miras-app-access-description">
          دخول الطالب من المتصفح غير متاح. حمّل التطبيق لمتابعة مقرراتك واختباراتك.
        </p>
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
