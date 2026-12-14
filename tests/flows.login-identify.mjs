// ID-first login and the web app gate: identity lookup returns a role and first
// name, while the browser gate never authenticates students or exposes IDs in URLs.
import { api, createReporter } from './lib.mjs';
const { check, done } = createReporter('FLOWS / LOGIN IDENTIFY');
const id = (v) => api('GET', `/api/auth/identify/${encodeURIComponent(v)}`);
const webAccess = (identity) => api('POST', '/api/auth/identify-app-access', { identity });

const existing = await id('1001');
check('a student with an account goes to the password step', existing.ok && existing.data.status === 'account' && existing.data.role === 'student', JSON.stringify(existing.data));
check('the greeting uses the first name only', existing.data.firstName === 'طالب', JSON.stringify(existing.data.firstName));

const webStudent = await webAccess('1001');
check('the web gate identifies students without authenticating them', webStudent.ok && webStudent.data.status === 'account' && webStudent.data.role === 'student' && webStudent.data.firstName === 'طالب' && !webStudent.data.authToken, JSON.stringify(webStudent.data));

const civilId = await webAccess('281012345678');
check('the web gate can greet a student by civil ID', civilId.ok && civilId.data.status === 'account' && civilId.data.role === 'student' && civilId.data.firstName === 'طالب', JSON.stringify(civilId.data));

const rosterOnly = await id('1002');
check('a rostered student without an account goes to sign-up', rosterOnly.ok && rosterOnly.data.status === 'signup' && rosterOnly.data.role === 'student', JSON.stringify(rosterOnly.data));

const missing = await id('9999');
check('a number on no roster is told to contact the teacher', missing.status === 404 && missing.data.status === 'missing' && /أستاذ المادة/.test(missing.data.error || ''), `${missing.status} ${JSON.stringify(missing.data)}`);

const tooShort = await id('12');
check('a number that is too short is rejected', tooShort.status === 400, `${tooShort.status}`);

const teacherPhone = await id('96550001234');
check('a teacher signing in by phone goes to the password step, not "missing"', teacherPhone.ok && teacherPhone.data.status === 'account' && teacherPhone.data.role === 'teacher' && teacherPhone.data.firstName === '', JSON.stringify(teacherPhone.data));

const webTeacherPhone = await webAccess('96550001234');
check('the web gate directs teacher numbers to teacher sign-in', webTeacherPhone.ok && webTeacherPhone.data.status === 'account' && webTeacherPhone.data.role === 'teacher', JSON.stringify(webTeacherPhone.data));

// The account status matches what login itself accepts: the same number logs in.
const login = await api('POST', '/api/auth/login', { idNumber: '1001', password: 'pass1001', deviceToken: 'tok-1001' }, { deviceToken: 'tok-1001' });
check('the number identify calls "account" logs in with its password', login.ok && login.data.success === true, `${login.status}`);
done();
