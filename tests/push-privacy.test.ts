import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUSH_FALLBACK,
  detailedPushText,
  buildApnsPayload,
  buildOutgoingPush,
  pushDataFor,
  pushTextFor,
  stringifyFcmData,
  shortWhenText,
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

test('push data stays an id-only whitelist: no name, title, grade, reason, phone, email, code or free text rides in data (APNs + FCM)', () => {
  for (const type of TYPES) {
    for (const role of ['student', 'teacher', 'admin']) {
      const ev = sensitiveEvent(type);
      // No original text given: the generic words are used and nothing leaks.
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
      assert.ok(out.title.length > 0 && out.body.length > 0);
    }
  }
});

test('teacher alerts show who/what/where in one short line', () => {
  const T = (type: string, title: string, body: string, extra: any = {}, original: any = {}) =>
    buildOutgoingPush({ type, courseCode: 'PHYS101', examId: 'e1', ...extra }, 'teacher', { title, body, courseName: 'فيزياء ١', ...original });
  let o = T('password_reset', 'طلب استرجاع كلمة مرور', 'سلطان المطيري طلب رابط إعادة تعيين');
  assert.equal(o.title, '🔑 طلب كلمة مرور');
  assert.equal(o.body, 'سلطان المطيري · فيزياء ١');
  o = T('code_integrity', 'مصيدة كود', 'x', { studentName: 'سلطان', code: 'LAB-AAAA' });
  assert.equal(o.title, '🚫 كود مرفوض');
  assert.equal(o.body, 'سلطان · LAB-AAAA · فيزياء ١');
  o = T('manual_password_changed', 'تغيير كلمة مرور يدوي', 'سلطان: تم تغيير كلمة المرور يدوياً من لوحة الأستاذ.');
  assert.equal(o.title, '🔑 تغيّرت كلمة مرور');
  assert.equal(o.body, 'سلطان');
  assert.ok(!/طلب جديد/.test(o.title + o.body));
  o = T('exam_cheating_attempt', 'محاولة غش', 'سلطان حاول الغش في الفيزياء (فتح نافذة) وتم رصد الدرجة صفر.');
  assert.equal(o.title, '⚠️ محاولة غش');
  assert.equal(o.body, 'سلطان · الفيزياء · فتح نافذة');
  o = T('exam_exited_before_submit', 'انسحاب', 'سلطان انسحب أو أغلق شاشة الفيزياء وتم رصد الدرجة التي وصل لها: 7 من 10');
  assert.equal(o.title, '🚪 انسحاب');
  assert.equal(o.body, 'سلطان · الفيزياء · 7 من 10');
  o = T('exam_exited_before_submit', 'x', 'سلطان خرج من اختبار "الفيزياء" قبل تسليم إجاباته.');
  assert.equal(o.title, '🚪 خرج قبل التسليم');
  o = T('exam_warning', 'تنبيه نزاهة', 'سلطان حاول فتح الفيزياء في جلسة أخرى.');
  assert.equal(o.title, '👥 جلسة ثانية');
  o = T('exam_warning', 'تصغير الشاشة', 'سلطان: غادر النافذة', {}, { examTitle: 'الفيزياء' });
  assert.equal(o.title, '👁 تنبيه نزاهة');
  assert.equal(o.body, 'سلطان · تصغير الشاشة · الفيزياء');
  o = T('exam_warning', 'تنبيه اختبار', 'سلطان أنهى اختبارًا بسرعة غير معتادة', { minutes: '0.1' });
  assert.equal(o.title, '⚡ سرعة غير معتادة');
  assert.ok(o.body.includes('0.1'));
  for (const v of [o]) {
    assert.ok(v.title.length <= 60 && v.body.length <= 140);
  }
});

test('integrity alerts of one exam stack in one thread; other threads unchanged', () => {
  const warn = buildOutgoingPush({ type: 'exam_warning', examId: 'e9', courseCode: 'C1' }, 'teacher', { title: 'x', body: 'سلطان: تصغير' });
  assert.equal(JSON.parse(buildApnsPayload(warn.title, warn.body, warn.data)).aps['thread-id'], 'exam-e9');
  const pulse = buildOutgoingPush({ type: 'exam_integrity_pulse', examId: 'e9' }, 'teacher', { title: 'x', body: 'اختبار — سلطان: وصف' });
  assert.equal(JSON.parse(buildApnsPayload(pulse.title, pulse.body, pulse.data)).aps['thread-id'], 'exam-e9');
  const grade = buildOutgoingPush({ type: 'grade_new', courseCode: 'C1', examId: 'e9' }, 'student', { title: 'x', body: 'واجب: 8 من 10' });
  assert.equal(JSON.parse(buildApnsPayload(grade.title, grade.body, grade.data)).aps['thread-id'], 'C1');
});

test('student alerts: grade only when published, no word for cheating, withdrawal never shows the grade', () => {
  const S = (type: string, body: string, extra: any = {}, original: any = {}) =>
    buildOutgoingPush({ type, courseCode: 'PHYS101', ...extra }, 'student', { title: 't', body, courseName: 'فيزياء ١', ...original });
  let o = S('grade_released', 'الاختبار الأول: 18 من 20');
  assert.equal(o.title, '📊 درجتك');
  assert.equal(o.body, 'الاختبار الأول · 18 من 20');
  o = S('grade_new', 'الاختبار الأول: 18 من 20', { gradeHidden: '1' });
  assert.equal(o.title, '📊 نتيجة جديدة');
  assert.ok(!/18/.test(o.body));
  o = S('exam_result', 'تم تسليم الاختبار الأول وحفظ درجتك.', { pushScore: '9 من 10' });
  assert.equal(o.title, '✅ تم التسليم');
  assert.equal(o.body, 'الاختبار الأول · 9 من 10');
  o = S('exam_result', 'تم تسليم الاختبار الأول وحفظ درجتك.');
  assert.equal(o.body, 'الاختبار الأول');
  o = S('exam_cheating_attempt', 'تم إيقاف الاختبار الأول بسبب محاولة غش، ورُصدت الدرجة صفر.');
  assert.equal(o.title, '⛔ أُوقف الاختبار الأول');
  assert.equal(o.body, 'سُجّلت مخالفة');
  assert.ok(!/غش|صفر/.test(o.title + o.body));
  o = S('exam_withdrawn', 'تم حفظ الاختبار الأول وإغلاق محاولتك.');
  assert.equal(o.title, '🚪 حُفظ الانسحاب');
  assert.equal(o.body, 'الاختبار الأول');
  assert.ok(!/\d/.test(o.body));
  o = S('submission_returned', 'تمت إتاحة الاختبار لك من جديد.', { activityTitle: 'الاختبار الأول', untilText: '١٩/١٢ ٥:٠٠ م' });
  assert.equal(o.title, '↩️ أُعيد لك');
  assert.equal(o.body, 'الاختبار الأول · حتى ١٩/١٢ ٥:٠٠ م');
  o = S('deadline_extension', 'مُنحت مهلة خاصة لتسليم «مشروع أ» حتى 20/12 5:00 م. سيُسجَّل متأخراً.');
  assert.equal(o.title, '⏳ تمديد');
  assert.equal(o.body, 'مشروع أ · حتى 20/12 5:00 م');
  o = S('exam_available', 'تم نشر الاختبار الأول لمقرر PHYS101');
  assert.equal(o.title, '📝 اختبار جديد');
  assert.equal(o.body, 'الاختبار الأول · فيزياء ١');
  o = S('exam_available', 'تم نشر الاختبار الأول لمقرر PHYS101', { whenText: 'الأحد ١٠:٠٠' });
  assert.equal(o.body, 'الاختبار الأول · فيزياء ١ · الأحد ١٠:٠٠');
  o = S('project_available', 'تم نشر مشروع أ لمقرر PHYS101', { whenText: 'حتى الخميس' });
  assert.equal(o.title, '📝 مشروع جديد');
  assert.equal(o.body, 'مشروع أ · فيزياء ١ · حتى الخميس');
  o = S('exercise_available', 'تم نشر تمرين ١', { whenText: 'حتى الخميس' });
  assert.equal(o.body, 'تمرين ١ · فيزياء ١ · حتى الخميس');
  assert.ok(!('whenText' in o.data));
  o = S('exam_reminder', 'الاختبار الأول: يفتح الأحد • يتطلب SEB • حسابك جاهز • جهازك مسجل');
  assert.equal(o.title, '⏰ تذكير');
  assert.equal(o.body, 'الاختبار الأول · يفتح الأحد');
  o = S('project_deleted', 'تم حذف مشروع أ من مقرر PHYS101');
  assert.equal(o.title, '🗑 حُذف مشروع');
  assert.equal(o.body, 'مشروع أ · فيزياء ١');
  o = S('course_opened', 'x');
  assert.equal(o.title, '📚 فُتح فيزياء ١');
  o = S('password_changed', 'x');
  assert.equal(o.title, '🔐 تغيّرت كلمة مرورك');
});

test('course notices the teacher typed show the teacher text under the course name', () => {
  const o = buildOutgoingPush({ type: 'course', teacherNotice: '1', courseCode: 'C1' }, 'student', { title: 'تأجيل', body: 'المحاضرة غداً الساعة ١٠', courseName: 'فيزياء ١' });
  assert.equal(o.title, '📢 فيزياء ١');
  assert.match(o.body, /المحاضرة غداً/);
  assert.ok(!('teacherNotice' in o.data));
});

test('missing data falls back to the old generic words, never to an empty or broken line', () => {
  assert.equal(detailedPushText({ type: 'password_reset' }, 'teacher', { body: 'نص غير متوقع' }), null);
  assert.deepEqual(buildOutgoingPush({ type: 'password_reset' }, 'teacher', { body: 'نص غير متوقع' }).title, 'طلب جديد');
  assert.deepEqual(buildOutgoingPush({ type: 'grade_new' }, 'student', { body: 'بلا نقطتين' }).title, 'درجة جديدة');
  assert.deepEqual(buildOutgoingPush({ type: 'totally_unknown_type' }, 'student', { body: 'x' }).title, PUSH_FALLBACK.title);
  assert.equal(detailedPushText({ type: 'exam_submission' }, 'teacher', { body: 'x' }), null);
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

test('free text inside event data (not the bell text) never reaches the push', () => {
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
  const pushPos = src.indexOf('buildOutgoingPush(eventData, target.role,');
  assert.ok(idPos > 0 && pushPos > idPos);
  assert.ok(!/sendApnsToToken\(target\.token, safeTitle/.test(src));
  assert.ok(!/sendFcmToToken\(target\.token, safeTitle/.test(src));
});

test('student withdrawal bell text only carries the score when grades are visible', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(src, /gradeVisible\s*\n\s*\? `تم حفظ \$\{officialExam\.title\} ورصد الدرجة/);
  assert.match(src, /وإغلاق محاولتك/);
});

test('shortWhenText: future open shows weekday+time, else «حتى» close day, else empty', () => {
  const now = Date.parse('2026-12-19T09:00:00Z');
  assert.equal(shortWhenText('2026-12-20T07:00:00Z', '', now), 'الأحد ١٠:٠٠');
  assert.equal(shortWhenText('2026-12-18T07:00:00Z', '2026-12-24', now), 'حتى الخميس');
  assert.equal(shortWhenText('', '', now), '');
  assert.equal(shortWhenText('x', 'y', now), '');
});
