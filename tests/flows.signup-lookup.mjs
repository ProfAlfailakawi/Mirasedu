// Sign-up autofill: the signed-out page gets the first name and the course only,
// a whole class can use it from one network, and activation still stores the
// full roster name even though the page never saw it.
import { randomUUID } from 'node:crypto';
import { api, makeJar, createReporter, S_A1 } from './lib.mjs';
const { check, done } = createReporter('FLOWS / SIGNUP LOOKUP');
const lookup = (id, forwardedFor) => api('GET', `/api/auth/lookup-student/${id}`, null, forwardedFor ? { headers: { 'x-forwarded-for': forwardedFor } } : {});

let r = await lookup('1002');
const shown = r.data.student || {};
check('a rostered student is found', r.ok && r.data.success === true, `${r.status} ${JSON.stringify(r.data)}`);
check('only the first name is returned', shown.name === 'طالب', JSON.stringify(shown));
check('the course is named without its owner email', !!shown.sectionCode && !!shown.courseName && !JSON.stringify(shown).includes('@'), JSON.stringify(shown));
check('nothing beyond number, name and course is returned', Object.keys(shown).sort().join() === 'courseName,idNumber,name,sectionCode', Object.keys(shown).join());
r = await lookup('9999');
check('a number on no roster is still told to contact the teacher', r.status === 404 && /أستاذ المادة/.test(r.data.error || ''), `${r.status} ${JSON.stringify(r.data)}`);

// The page sends back exactly what it was given; the stored account keeps the full name.
const teacher = { jar: makeJar(), deviceToken: 'lookup-teacher' };
await api('POST', '/api/auth/login', { idNumber: 'aa@test.kw', password: process.env.TEST_TEACHER_PASSWORD || 'change-me-in-ci' }, teacher);
r = await api('POST', '/api/teacher/join-codes/create', { sectionCode: S_A1, count: 1 }, teacher);
const code = r.data.created?.[0]?.code;
const password = `N${randomUUID().replace(/-/g, '')}`;
r = await api('POST', '/api/auth/verify-otp', { idNumber: '1002', name: shown.name, sectionCode: shown.sectionCode, otp: code, password, deviceToken: 'tok-1002' }, { deviceToken: 'tok-1002' });
check('first-time activation works with the short lookup answer', r.ok && r.data.success, `${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
check('the new account keeps the full roster name', r.data.student?.name === 'طالب ثاني', JSON.stringify(r.data.student?.name));

// 60 students x 10 lookups from one visitor address, through changing proxy hops.
const visitor = (i) => `203.0.113.7, 198.51.100.${i % 250}`;
const rush = [];
for (let i = 0; i < 600; i += 60) {
  rush.push(...await Promise.all(Array.from({ length: 60 }, (_, n) => lookup('1001', visitor(i + n)))));
}
check('a class of 60 looking up ten times each is never refused', rush.every((x) => x.ok), `${rush.filter((x) => !x.ok).length} refused`);
r = await lookup('1001', visitor(601));
check('the same address is paused after that', r.status === 429 && /طلبات كثيرة/.test(r.data.error || ''), `${r.status}`);
r = await lookup('1001', '203.0.113.8, 198.51.100.1');
check('another network is not affected', r.ok, `${r.status}`);
done();
