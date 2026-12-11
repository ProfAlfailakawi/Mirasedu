import test from "node:test";
import assert from "node:assert/strict";
import { radarSummary } from "../src/shared/radar-summary";

test("كل نوع خطأ يعطي جملة عربية بلا إنجليزية أو روابط", () => {
  const raw = [
    "الخادم ردّ 500 على /api/teacher/submissions",
    "فشل شبكي على /api/firebase-public/students",
    "console.error: Warning: something https://example.com/a/very/long/url",
    "فشل تحميل مورد: https://mirasedu.web.app/assets/index-abc.js",
    "انتهاك CSP: script-src ← https://evil.example",
    "TypeError: Cannot read properties of undefined",
    "8 RESOURCE_EXHAUSTED: Quota exceeded.",
    "Something nobody expected https://x.y/z",
  ];
  for (const message of raw) {
    const out = radarSummary(message, "server");
    assert.doesNotMatch(out, /https?:|[A-Za-z]{3}/, message);
  }
});

test("رسالة عربية قصيرة تبقى كما هي", () => {
  assert.equal(radarSummary("تعذر حفظ الدرجة", "client"), "تعذر حفظ الدرجة");
});
