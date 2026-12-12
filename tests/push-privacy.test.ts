import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUSH_FALLBACK,
  buildApnsPayload,
  buildOutgoingPush,
  pushDataFor,
  pushTextFor,
  stringifyFcmData,
} from '../src/server/push-privacy';

// Sensitive inputs that must never reach a lock screen.
const SECRETS = {
  studentName: 'سلطان المطيري',
  studentEmailLike: 'sultan.secret@example.com',
  examTitle: 'اختبار الفيزياء النهائي السري',
  projectTitle: 'مشروع التخرج الخاص',
  grade: '18.5 من 20',
  reason: 'فتح نافذة أخرى وتصوير الشاشة',
  phone: '+96599887766',
  activationCode: 'LAB-ABCD-EFGH-JKLM',
  teacherText: 'ملاحظة خاصة كتبها الأستاذ',
};
const SECRET_VALUES = Object.values(SECRETS);

const TYPES = [
  'grade_new', 'grade_updated', 'grade_released',
  'exam_cheating_attempt', 'exam_warning', 'exam_exited_before_submit', 'exam_integrity_pulse',
  'exam_withdrawn', 'seb_exit_before_submit', 'code_integrity',
  'exam_available', 'exam_reminder', 'exercise_available',
  'project_available', 'project_deleted', 'deadline_extension', 'submission_returned',
  'password_reset', 'password_reset_ready', 'manual_password_changed',
  'login_blocked', 'access_blocked', 'access_restored', 'access_reset',
  'course_student_suspended', 'course_student_reactivated', 'course_activation_required',
  'assigned_code_deleted', 'course_enrolled', 'course_opened', 'course_closed',
  'student_registered', 'course_activated', 'push', 'course', 'totally_unknown_type',
];

function sensitiveEvent(type: string) {
  return {
    type,
    notificationId: 'miras-abc123',
    sentAt: '2026-12-12T10:00:00.000Z',
    link: '/',
    courseCode: 'PHYS101',
    activityId: 'act-1',
    examId: 'exam-1',
    studentId: '2024001',
    userId: '2024001',
    targetRole: 'student',
    // everything below used to ride along inside the push data
    studentName: SECRETS.studentName,
    studentEmail: SECRETS.studentEmailLike,
    examTitle: SECRETS.examTitle,
    projectTitle: SECRETS.projectTitle,
    grade: SECRETS.grade,
    reason: SECRETS.reason,
    phone: SECRETS.phone,
    code: SECRETS.activationCode,
    note: SECRETS.teacherText,
    title: `${SECRETS.studentName} ${SECRETS.examTitle}`,
    body: `${SECRETS.grade} ${SECRETS.reason}`,
  };
}

test('no push kind leaks a name, title, grade, reason, phone, email, code or free text (APNs + FCM, student + teacher)', () => {
  for (const type of TYPES) {
    for (const role of ['student', 'teacher', 'admin']) {
      const ev = sensitiveEvent(type);
      const out = buildOutgoingPush(ev, role);
      const apns = buildApnsPayload(out.title, out.body, out.data);
      const fcm = JSON.stringify(stringifyFcmData(out.data, out.title, out.body));
      for (const secret of SECRET_VALUES) {
        assert.ok(!apns.includes(secret), `${type}/${role}: APNs leaks ${secret}`);
        assert.ok(!fcm.includes(secret), `${type}/${role}: FCM leaks ${secret}`);
      }
      for (const key of ['studentName', 'studentEmail', 'examTitle', 'projectTitle', 'grade', 'reason', 'phone', 'code', 'note']) {
        assert.ok(!(key in out.data), `${type}/${role}: data key ${key} not stripped`);
      }
      // digits from grades/phones never appear in visible text
      assert.ok(!/\d/.test(out.title + out.body), `${type}/${role}: digits in push text`);
      assert.ok(out.title.length > 0 && out.body.length > 0);
    }
  }
});

test('ids, routes, notificationId and thread-id are unchanged', () => {
  const ev = sensitiveEvent('grade_new');
  const out = buildOutgoingPush(ev, 'student');
  for (const k of ['type', 'notificationId', 'sentAt', 'link', 'courseCode', 'activityId', 'examId', 'studentId', 'userId', 'targetRole']) {
    assert.equal(out.data[k], (ev as any)[k], k);
  }
  const apns = JSON.parse(buildApnsPayload(out.title, out.body, out.data));
  assert.equal(apns.aps['thread-id'], 'PHYS101');
  assert.equal(apns.aps.category, 'MIRAS_ALERT');
  assert.equal(apns.aps.sound, 'default');
  assert.equal(apns.aps.alert.title, out.title);
  assert.equal(apns.aps.alert.body, out.body);
  // thread-id falls back to type, then to "miras", exactly as before
  assert.equal(JSON.parse(buildApnsPayload('t', 'b', { type: 'exam_available' })).aps['thread-id'], 'exam_available');
  assert.equal(JSON.parse(buildApnsPayload('t', 'b', {})).aps['thread-id'], 'miras');
});

test('old consumers keep working: title/body present in aps and data, link defaults to "/", targeting keys survive', () => {
  const out = buildOutgoingPush({ type: 'exam_warning', teacherEmail: 'prof@example.com', userId: 'prof@example.com', targetRole: 'teacher', courseCode: 'C1' }, 'teacher');
  const fcm = stringifyFcmData(out.data, out.title, out.body);
  assert.equal(fcm.title, out.title);
  assert.equal(fcm.body, out.body);
  assert.equal(fcm.link, '/');
  assert.equal(fcm.teacherEmail, 'prof@example.com');
  assert.equal(fcm.targetRole, 'teacher');
  assert.equal(fcm.pushPrivacy, '1');
});

test('audience wording: student vs teacher, and a generic fallback for unknown types', () => {
  assert.notDeepEqual(pushTextFor('exam_cheating_attempt', 'student'), pushTextFor('exam_cheating_attempt', 'teacher'));
  assert.match(pushTextFor('exam_cheating_attempt', 'teacher').title, /نزاهة/);
  assert.match(pushTextFor('grade_released', 'student').title, /درجة/);
  assert.deepEqual(pushTextFor('totally_unknown_type', 'student'), PUSH_FALLBACK);
  assert.deepEqual(pushTextFor(undefined, 'teacher'), PUSH_FALLBACK);
});

test('a teacher-typed type string cannot carry free text into push data', () => {
  const d = pushDataFor({ type: `إعلان ${SECRETS.teacherText}`, courseCode: 'C1' });
  assert.equal(d.type, 'course');
  assert.ok(!JSON.stringify(d).includes(SECRETS.teacherText));
  const ok = pushDataFor({ type: 'exam_available' });
  assert.equal(ok.type, 'exam_available');
});

test('free-text announcement (type from teacher route) shows generic text only', () => {
  const out = buildOutgoingPush({ type: 'course', courseCode: 'C1', link: '/', title: SECRETS.teacherText, body: SECRETS.teacherText }, 'student');
  assert.ok(!(out.title + out.body + JSON.stringify(out.data)).includes(SECRETS.teacherText));
});

test('choke point: every APNs/FCM send goes through buildOutgoingPush, after notificationId is computed from the original text', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  const sends = [...src.matchAll(/sendApnsToToken\(|sendFcmToToken\(/g)].length;
  // 2 definitions + 2 calls inside notifyUsers
  assert.equal(sends, 4, 'a new direct push sender appeared: route it through notifyUsers/buildOutgoingPush');
  const idPos = src.indexOf('notificationId: notificationEventId(safeTitle, safeBody, data)');
  const pushPos = src.indexOf('buildOutgoingPush(eventData, target.role)');
  assert.ok(idPos > 0 && pushPos > idPos);
  assert.ok(!/sendApnsToToken\(target\.token, safeTitle/.test(src));
  assert.ok(!/sendFcmToToken\(target\.token, safeTitle/.test(src));
});
