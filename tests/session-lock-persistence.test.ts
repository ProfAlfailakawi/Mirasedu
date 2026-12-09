/*
 * قفل البصمة قفلٌ لا خروج — src/shared/session-persistence.ts.
 *
 * البلاغ: «كل ما اطلع من البرنامج يسوي تسجيل خروج للطالب والمعلم، وانا معلم
 * مفعل البصمة». بعد ٩٠ دقيقة يُفرغ القفلُ الجلسة من الذاكرة، وكان أثر الحفظ
 * يمحوها من localStorage تبعًا لذلك، فيصير القفل خروجًا كاملًا.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { persistSessionToStorage } from "../src/shared/session-persistence";

function makeStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

const teacher = { email: "teacher@real.example", authToken: "t", name: "مدرّب" };
const student = { id: "302103101262", authToken: "s", name: "طالب" };

test("a Face ID lock keeps the stored teacher session (the lock is not a sign-out)", () => {
  const storage = makeStorage({ miras_teacher_session: JSON.stringify(teacher) });
  persistSessionToStorage("teacher", null, { locked: true }, storage);
  assert.equal(storage.getItem("miras_teacher_session"), JSON.stringify(teacher), "محا القفلُ الجلسة المحفوظة");
});

test("a Face ID lock keeps the stored student session", () => {
  const storage = makeStorage({ miras_student_session: JSON.stringify(student) });
  persistSessionToStorage("student", null, { locked: true }, storage);
  assert.equal(storage.getItem("miras_student_session"), JSON.stringify(student));
});

test("unlocking writes the session the server issued over the locked one", () => {
  const storage = makeStorage({ miras_teacher_session: JSON.stringify(teacher) });
  const renewed = { ...teacher, authToken: "renewed" };
  persistSessionToStorage("teacher", renewed, { locked: false }, storage);
  assert.equal(storage.getItem("miras_teacher_session"), JSON.stringify(renewed));
});

test("signed out (no lock): the stored session is removed", () => {
  const storage = makeStorage({
    miras_teacher_session: JSON.stringify(teacher),
    miras_student_session: JSON.stringify(student),
  });
  persistSessionToStorage("teacher", null, { locked: false }, storage);
  persistSessionToStorage("student", null, { locked: false }, storage);
  assert.deepEqual(storage.dump(), {});
});

test("a public-device («جهاز عام») session never reaches localStorage", () => {
  const storage = makeStorage({ miras_teacher_session: JSON.stringify(teacher) });
  persistSessionToStorage("teacher", { ...teacher, publicDeviceSession: true }, { locked: false }, storage);
  assert.equal(storage.getItem("miras_teacher_session"), null, "جلسة الجهاز العام صارت دائمة");
});

test("App.tsx wires the save effects through the lock-aware helper", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(src, /persistSessionToStorage\("student", studentSession, \{\s*locked: passkeyLockedRole === "student"/);
  assert.match(src, /persistSessionToStorage\("teacher", teacherSession, \{\s*locked: passkeyLockedRole === "teacher" \|\| passkeyLockedRole === "admin"/);
  assert.doesNotMatch(src, /\} else \{\s*try \{\s*localStorage\.removeItem\("miras_teacher_session"\);\s*\} catch \{\}\s*\}\s*\}, \[teacherSession\]\);/, "عاد الأثر القديم الذي يمحو الجلسة عند القفل");
  // الخروج الصريح يمحو الجلستين بنفسه، صراحةً.
  const logout = src.slice(src.indexOf("const secureLogout = async"), src.indexOf("const requestAccountDeletion"));
  assert.match(logout, /localStorage\.removeItem\("miras_student_session"\)/);
  assert.match(logout, /localStorage\.removeItem\("miras_teacher_session"\)/);
});

test("the student «retry restore» button routes a locked session to Face ID instead of opening it", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  const start = src.indexOf('{currentView === "student_workspace" && !studentSession && (');
  assert.ok(start > 0);
  const block = src.slice(start, src.indexOf("إعادة المحاولة", start));
  const guard = block.indexOf('sessionNeedsPasskeyUnlock("student", parsed)');
  const restore = block.indexOf("setStudentSession(parsed)");
  assert.ok(guard > 0, "زر الاستعادة يفتح الجلسة المقفلة بلا بصمة");
  assert.ok(guard < restore, "فحص القفل يجب أن يسبق فتح الجلسة");
  assert.match(block.slice(guard, restore), /setPasskeyUnlockRequired\(true\)[\s\S]*setCurrentView\("signup"\)[\s\S]*return;/);
});
