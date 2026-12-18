// الطالب يدخل مِراس من التطبيق فقط (قرار المالك 2026-12-18: التطبيق إلزامي على كل الطلبة).
// التطبيق يحمّل الموقع داخل WebView، وتوقيعه يختلف عن المتصفح:
// - Apple (iPhone/iPad/Mac): WKWebView يرسل AppleWebKit بلا «Safari/».
// - Google: Android WebView يرسل «; wv)».
// سفاري وكروم وفايرفوكس وإيدج (على iPhone أو الحاسوب) كلها ترسل «Safari/» أو لا ترسل AppleWebKit.

export const STUDENT_APP_REQUIRED_ERROR =
  "الدخول للطلبة صار من تطبيق مِراس فقط. حمّل تطبيق «مِراس» من App Store أو Google Play، وسجّل دخولك منه بنفس رقمك وكلمة المرور.";

export function isMirasAppUserAgent(userAgent: unknown): boolean {
  const ua = String(userAgent || "");
  if (/Android/i.test(ua) && /;\s*wv\)/.test(ua)) return true;
  return (
    /AppleWebKit\//.test(ua) &&
    /(iPhone|iPad|iPod|Macintosh)/.test(ua) &&
    !/Safari\//.test(ua) &&
    !/(CriOS|FxiOS|EdgiOS|OPiOS)\//.test(ua)
  );
}
