/*
 * جلسةُ عرضٍ بلا صندوق — الحال التي تملأ الشاشة بـ401.
 *
 * جلسة المدرّب في `localStorage` فتبقى عبر كل تحميلٍ ونشر، ومعرّف الصندوق في
 * `sessionStorage` فيزول بإغلاق اللسان. فيجتمعان على حالٍ لا تعمل: الهوية
 * حاضرة ولا صندوق ينسبها. ويردّ الخادم كل نداء إلى `/api/teacher/*` بـ401 —
 * ولا مخرج للزائر إلا مسح التخزين بيده.
 *
 * وهذا ما وقع فعلًا: لسانٌ دخل العرض قبل نشر نقل الترويسة بقي مفتوحًا، فبقيت
 * هويته ولم يكن له معرّف قط.
 *
 * وأخطر ما في العلاج أن يتجاوز حدّه: طرحُ جلسةِ مدرّبٍ حقيقي بالخطأ يُخرج صاحبه
 * من حسابه. فأكثر هذه الفحوص عن ما **لا** يُمسّ.
 */

import assert from "node:assert/strict";
import test from "node:test";

/* تخزينٌ وهمي: الاختبار يعمل في Node بلا متصفح. */
function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _dump: () => Object.fromEntries(map),
  };
}

const DEMO_ID = `demo_${"a".repeat(64)}`;
const demoSession = JSON.stringify({ email: "demo.teacher@miras.test", authToken: "t", name: "عرض" });
const realSession = JSON.stringify({ email: "teacher@real.example", authToken: "r", name: "مدرّب" });

const demoStudent = JSON.stringify({ id: "2026100007", email: "student1@demo.miras.test", authToken: "s", name: "طالب عرض" });
const realStudent = JSON.stringify({ id: "302103101262", authToken: "rs", name: "طالب" });
const publicSession = JSON.stringify({ email: "teacher@real.example", authToken: "p", publicDeviceSession: true });

async function loadModule() {
  /* يُستورد بعد ضبط التخزين، وبمُعرّفٍ فريد حتى لا تُعاد وحدةٌ محفوظة. */
  return import(`../src/shared/demo-transport.ts?case=${Math.random()}`);
}

async function run({ local = {}, session = {} } = {}) {
  globalThis.localStorage = makeStorage(local);
  globalThis.sessionStorage = makeStorage(session);
  const mod = await loadModule();
  const discarded = mod.discardOrphanedDemoSession();
  return { discarded, local: globalThis.localStorage._dump(), session: globalThis.sessionStorage._dump() };
}

test("an orphaned demo session is discarded", async () => {
  const r = await run({ local: { miras_teacher_session: demoSession } });
  assert.equal(r.discarded, true);
  assert.equal(r.local.miras_teacher_session, undefined, "بقيت هوية العرض، فستُردّ بـ401 من جديد");
});

test("the real session saved before entering the demo comes back", async () => {
  const r = await run({
    local: { miras_teacher_session: demoSession },
    session: { miras_pre_demo_teacher_session: realSession },
  });
  assert.equal(r.discarded, true);
  assert.equal(r.local.miras_teacher_session, realSession, "لم تُعَد الجلسة الحقيقية");
  assert.equal(r.session.miras_pre_demo_teacher_session, undefined);
});

test("a real teacher's session is never touched", async () => {
  const r = await run({ local: { miras_teacher_session: realSession } });
  assert.equal(r.discarded, false);
  assert.equal(r.local.miras_teacher_session, realSession, "مُسّت جلسة مدرّبٍ حقيقي — وهذا يُخرجه من حسابه");
});

test("a live demo session, with its sandbox, is left alone", async () => {
  const r = await run({
    local: { miras_teacher_session: demoSession },
    session: { miras_demo_session: DEMO_ID },
  });
  assert.equal(r.discarded, false, "طُرحت جلسة عرضٍ قائمة، فيخرج الزائر من عرضه");
  assert.equal(r.local.miras_teacher_session, demoSession);
});

test("nothing stored means nothing to do", async () => {
  const r = await run();
  assert.equal(r.discarded, false);
});

test("unparseable stored content is left as it is", async () => {
  /* ليست جلسةً نعرفها، فلا نحكم عليها ولا نمحوها. */
  const r = await run({ local: { miras_teacher_session: "{not json" } });
  assert.equal(r.discarded, false);
  assert.equal(r.local.miras_teacher_session, "{not json");
});

/*
 * البلاغ: «كل ما اطلع من البرنامج يسوي تسجيل خروج للطالب والمعلم».
 *
 * المعلم يفتح «معاينة حساب الطالب» على iPhone، ثم يغادر التطبيق. إغلاق التطبيق
 * يمحو sessionStorage (عملية WKWebView جديدة)، فكانت الجلسة الحقيقية المخبّأة
 * هناك تضيع مع معرّف الصندوق: يخرج الطالب التجريبي ويخرج المعلم معه.
 */
test("previewing the student account, then closing the app, keeps the teacher signed in", async () => {
  globalThis.localStorage = makeStorage({ miras_teacher_session: realSession });
  globalThis.sessionStorage = makeStorage();
  const mod = await loadModule();
  /* ما يفعله enterDemo("student"). */
  mod.rememberDemoSessionId(DEMO_ID);
  mod.stashRealTeacherSession(localStorage.getItem("miras_teacher_session"));
  localStorage.removeItem("miras_teacher_session");
  localStorage.setItem("miras_student_session", demoStudent);
  /* إغلاق التطبيق وفتحه: localStorage يبقى، وsessionStorage يبدأ فارغًا. */
  globalThis.sessionStorage = makeStorage();
  const relaunched = await loadModule();
  assert.equal(relaunched.discardOrphanedDemoSession(), true);
  const local = globalThis.localStorage._dump();
  assert.equal(local.miras_teacher_session, realSession, "ضاعت جلسة المعلم الحقيقية بإغلاق التطبيق");
  assert.equal(local.miras_student_session, undefined, "بقيت هوية الطالب التجريبي بلا صندوق");
  assert.equal(local.miras_pre_demo_teacher_session, undefined, "بقيت الخبيئة بعد إعادتها");
});

test("an orphaned demo-teacher session gives back the stash kept in localStorage", async () => {
  const r = await run({
    local: { miras_teacher_session: demoSession, miras_pre_demo_teacher_session: realSession },
  });
  assert.equal(r.discarded, true);
  assert.equal(r.local.miras_teacher_session, realSession);
  assert.equal(r.local.miras_pre_demo_teacher_session, undefined);
});

test("a live demo keeps its stash for «exit demo»", async () => {
  const r = await run({
    local: { miras_student_session: demoStudent, miras_pre_demo_teacher_session: realSession },
    session: { miras_demo_session: DEMO_ID },
  });
  assert.equal(r.discarded, false);
  assert.equal(r.local.miras_pre_demo_teacher_session, realSession);
  assert.equal(r.local.miras_student_session, demoStudent);
});

test("a newer real teacher session wins over an older stash", async () => {
  const newer = JSON.stringify({ email: "teacher@real.example", authToken: "newer" });
  const r = await run({
    local: { miras_teacher_session: newer, miras_pre_demo_teacher_session: realSession },
  });
  assert.equal(r.local.miras_teacher_session, newer, "كُتبت خبيئة قديمة فوق دخولٍ أحدث");
  assert.equal(r.local.miras_pre_demo_teacher_session, undefined);
});

test("a real student signed in since is never replaced by the stash", async () => {
  const r = await run({
    local: { miras_student_session: realStudent, miras_pre_demo_teacher_session: realSession },
  });
  assert.equal(r.local.miras_student_session, realStudent);
  assert.equal(r.local.miras_teacher_session, undefined);
  assert.equal(r.local.miras_pre_demo_teacher_session, undefined);
});

test("the stash: a normal session persists, a public-device one stays per tab, a demo identity is not kept", async () => {
  globalThis.localStorage = makeStorage();
  globalThis.sessionStorage = makeStorage();
  const mod = await loadModule();

  mod.stashRealTeacherSession(realSession);
  assert.equal(localStorage.getItem("miras_pre_demo_teacher_session"), realSession);
  assert.equal(sessionStorage.getItem("miras_pre_demo_teacher_session"), null);

  mod.stashRealTeacherSession(publicSession);
  assert.equal(localStorage.getItem("miras_pre_demo_teacher_session"), null, "جلسة جهاز عام صارت دائمة");
  assert.equal(sessionStorage.getItem("miras_pre_demo_teacher_session"), publicSession);

  mod.stashRealTeacherSession(demoSession);
  assert.equal(localStorage.getItem("miras_pre_demo_teacher_session"), null);
  assert.equal(sessionStorage.getItem("miras_pre_demo_teacher_session"), null);

  mod.stashRealTeacherSession(null);
  assert.equal(localStorage.getItem("miras_pre_demo_teacher_session"), null);
});

test("an explicit sign-out forgets the stash, so it never comes back", async () => {
  const r0 = { local: { miras_pre_demo_teacher_session: realSession }, session: { miras_pre_demo_teacher_session: realSession } };
  globalThis.localStorage = makeStorage(r0.local);
  globalThis.sessionStorage = makeStorage(r0.session);
  const mod = await loadModule();
  mod.forgetStashedRealTeacherSession();
  assert.equal(mod.discardOrphanedDemoSession(), false);
  assert.equal(localStorage.getItem("miras_teacher_session"), null, "عادت جلسة بعد خروجٍ صريح");
});

test("take: reads the new place first, then the old per-tab place, and empties both", async () => {
  globalThis.localStorage = makeStorage();
  globalThis.sessionStorage = makeStorage({ miras_pre_demo_teacher_session: realSession });
  const mod = await loadModule();
  assert.equal(mod.takeStashedRealTeacherSession(), realSession);
  assert.equal(mod.takeStashedRealTeacherSession(), null);
});

test("exit demo: the stash comes back over the demo identity", async () => {
  globalThis.localStorage = makeStorage({ miras_student_session: demoStudent, miras_pre_demo_teacher_session: realSession });
  globalThis.sessionStorage = makeStorage({ miras_demo_session: DEMO_ID });
  const mod = await loadModule();
  mod.restoreRealTeacherSessionAfterDemo();
  assert.equal(localStorage.getItem("miras_teacher_session"), realSession);
  assert.equal(localStorage.getItem("miras_pre_demo_teacher_session"), null);
});

test("exit demo after a second tab already restored the real session keeps it", async () => {
  /* اللسان الثاني أخذ الخبيئة وأعاد الجلسة الحقيقية؛ خروج الأول لا يمحوها. */
  globalThis.localStorage = makeStorage({ miras_teacher_session: realSession });
  globalThis.sessionStorage = makeStorage({ miras_demo_session: DEMO_ID });
  const mod = await loadModule();
  mod.restoreRealTeacherSessionAfterDemo();
  assert.equal(localStorage.getItem("miras_teacher_session"), realSession, "محا الخروجُ من العرض جلسةً حقيقية");
});

test("exit demo with no stash removes only a demo identity", async () => {
  globalThis.localStorage = makeStorage({ miras_teacher_session: demoSession });
  globalThis.sessionStorage = makeStorage({ miras_demo_session: DEMO_ID });
  const mod = await loadModule();
  mod.restoreRealTeacherSessionAfterDemo();
  assert.equal(localStorage.getItem("miras_teacher_session"), null);
});

console.log("\n=== DEMO — جلسة بلا صندوق ===\n  كل الفحوص مرّت");
