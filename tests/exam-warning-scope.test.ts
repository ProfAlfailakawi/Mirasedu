import test from "node:test";
import assert from "node:assert/strict";
import { isActiveExamWarning } from "../src/server/exam-warning-scope";
import { buildOutgoingPush, pushTextFor } from "../src/server/push-privacy";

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
  // detailed text: a rejected code names the code, never an exam
  const text = buildOutgoingPush(
    { type: "code_integrity", studentName: "سلطان", code: "LAB-AAAA-BBBB-CCCC" },
    "teacher",
    { title: "مصيدة كود", body: "x", courseName: "فيزياء ١" },
  );
  assert.match(text.title, /كود/);
  assert.match(text.body, /LAB-AAAA/);
  assert.doesNotMatch(text.title + text.body, /اختبار/);
  // generic fallback (no detail data) keeps the old words
  const generic = pushTextFor("code_integrity", "teacher");
  assert.match(generic.title, /أكواد/);
  assert.doesNotMatch(generic.title + generic.body, /اختبار/);
  assert.match(pushTextFor("exam_warning", "teacher").body, /الاختبارات/);
});
