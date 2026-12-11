/**
 * رادار مِراس: جملة عربية قصيرة لكل نوع خطأ. النص الخام (إنجليزي، مسارات، روابط)
 * يبقى كما هو خلف «التفاصيل» وفي زر النسخ؛ هذه للعرض فقط.
 * الأنواع الأولى هي ما تكتبه مجسّات App.tsx حرفياً، والباقي أخطاء المتصفح والخادم.
 */
const KINDS: Array<[RegExp, string]> = [
  [/^الخادم ردّ (\d{3})/, "الخادم أرجع خطأً أثناء تنفيذ طلب."],
  [/^فشل شبكي|failed to fetch|load failed|networkerror|network request failed|ECONN|ETIMEDOUT|ENOTFOUND/i, "تعذّر الاتصال بالخادم."],
  [/^فشل تحميل مورد|loading (css )?chunk|dynamically imported module|importing a module script/i, "تعذّر تحميل أحد ملفات الصفحة."],
  [/^انتهاك CSP|content security policy/i, "سياسة الأمان منعت تحميل محتوى."],
  [/quota|resource[_ -]exhausted/i, "تجاوزت قاعدة البيانات حدّ الاستخدام."],
  [/permission[_ -]denied|insufficient permissions|unauthorized|forbidden/i, "رُفضت العملية لعدم وجود صلاحية."],
  [/camera|getUserMedia|NotAllowedError|NotReadableError/i, "تعذّر تشغيل الكاميرا أو لم يُسمح بها."],
  [/timeout|timed out|abort/i, "استغرقت العملية وقتاً طويلاً فانقطعت."],
  [/^console\.error/i, "سجّلت الصفحة خطأً داخلياً."],
  [/TypeError|ReferenceError|SyntaxError|RangeError|is not a function|is not defined|cannot read|undefined is not/i, "خلل برمجي أوقف جزءاً من الصفحة."],
];

export function radarSummary(message: unknown, source?: unknown): string {
  const text = String(message || "").trim();
  for (const [pattern, sentence] of KINDS) {
    if (pattern.test(text)) return sentence;
  }
  // رسالة عربية قصيرة بلا روابط تُعرض كما هي.
  if (/^[^A-Za-z/\\]{4,120}$/.test(text)) return text;
  const from = String(source || "");
  if (from === "server") return "حدث خطأ في الخادم.";
  if (from.startsWith("seb")) return "حدث خطأ داخل متصفح الاختبار الآمن.";
  return "حدث خطأ في المتصفح.";
}
