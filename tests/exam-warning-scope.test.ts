import test from "node:test";
import assert from "node:assert/strict";
import { isActiveExamWarning } from "../src/server/exam-warning-scope";
import { pushTextFor } from "../src/server/push-privacy";

test("exam warnings require the matching active server attempt", () => {
  const exam = { id: "exam-1" };
  const session = { studentId: "student-1", examId: "exam-1", sessionId: "session-1", status: "active" };
  assert.equal(isActiveExamWarning("student-1", "exam-1", "session-1", exam, session), true);
  assert.equal(isActiveExamWarning("student-1", "exam-1", "session-1", null, session), false);
  assert.equal(isActiveExamWarning("student-1", "exam-1", "", exam, session), false);
  assert.equal(isActiveExamWarning("student-2", "exam-1", "session-1", exam, session), false);
  assert.equal(isActiveExamWarning("student-1", "exam-2", "session-1", exam, session), false);
  assert.equal(isActiveExamWarning("student-1", "exam-1", "session-2", exam, session), false);
  assert.equal(isActiveExamWarning("student-1", "exam-1", "session-1", exam, { ...session, status: "finished" }), false);
});

test("join-code alerts never claim an exam exists", () => {
  const text = pushTextFor("code_integrity", "teacher");
  assert.match(text.title, /أكواد/);
  assert.doesNotMatch(text.title + text.body, /اختبار/);
  assert.match(pushTextFor("exam_warning", "teacher").body, /الاختبارات/);
});
