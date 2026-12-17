import assert from "node:assert/strict";
import test from "node:test";
import { mirasGlanceAction } from "../src/native-glance";

const base = { student: null, teacher: null, demo: false, storedSession: false };
const student = { id: "2231", authToken: "s.sig" };

test("the widgets' key follows the signed-in account", () => {
  assert.deepEqual(mirasGlanceAction({ ...base, student }), { owner: "student:2231", token: "s.sig" });
  assert.deepEqual(mirasGlanceAction({ ...base, teacher: { email: "T@x", authToken: "t.sig" } }), { owner: "teacher:t@x", token: "t.sig" });
  assert.equal(mirasGlanceAction(base), "clear");
  assert.equal(mirasGlanceAction({ ...base, storedSession: true }), "keep", "a biometric lock is not a sign-out");
  assert.equal(mirasGlanceAction({ ...base, student, demo: true }), "clear");
  assert.equal(mirasGlanceAction({ ...base, teacher: { email: "t@x", authToken: "t", publicDeviceSession: true } }), "clear");
});
