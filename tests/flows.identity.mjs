// «حسابٌ واحد» على الخادم الحقيقي: الدخول بحساب أبل/قوقل لا يُنشئ حساباً ولا يقبل رمزاً مزوّراً،
// والربط لا يبدأ إلا من جلسة صاحب الحساب (والطالب يكتب كلمة مروره دائماً).
// يُشغَّل والخادم بـ IDENTITY_GOOGLE_CLIENT_ID تجريبي (run-flows.sh)، فلا مفاتيح ولا أسرار.
import { api, makeJar, createReporter, AA } from './lib.mjs';
const { check, done } = createReporter('FLOWS / LINKED APPLE-GOOGLE SIGN-IN');
const PW = process.env.TEST_TEACHER_PASSWORD || 'change-me-in-ci';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

let r = await api('GET', '/api/auth/identity/providers');
check('Google is on (test client ID), Apple stays off without its env var', r.ok && r.data.google === true && r.data.apple === false, JSON.stringify(r.data));

r = await api('POST', '/api/auth/identity/signin/start', { provider: 'apple' });
check('Apple start refused while unconfigured', r.status === 400 && r.data.code === 'unavailable', JSON.stringify(r.data));

r = await api('POST', '/api/auth/identity/signin/start', { provider: 'google' });
const url = r.data.url ? new URL(r.data.url) : null;
check('sign-in start returns the Google authorize URL and a tab binding', r.ok && url?.hostname === 'accounts.google.com' && /^[A-Za-z0-9_-]{43}$/.test(r.data.bind || ''), JSON.stringify(r.data));
check('return URL is the exact registered one', url?.searchParams.get('redirect_uri')?.endsWith('/api/auth/identity/google/return'), url?.toString());

// رمزٌ مزوّر يحمل بريد المدير: لا يُنشئ حساباً ولا يُدخل أحداً.
const forged = `${b64({ alg: 'RS256', kid: 'forged' })}.${b64({ iss: 'https://accounts.google.com', aud: url?.searchParams.get('client_id'), sub: 'forged-sub', email: 'ah.alfailakawi@paaet.edu.kw', email_verified: true, nonce: url?.searchParams.get('nonce'), iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600 })}.${'A'.repeat(342)}`;
r = await api('POST', '/api/auth/identity/google/complete', { state: url?.searchParams.get('state'), id_token: forged, bind: r.data.bind });
check('forged token is refused with no ticket', r.ok && r.data.redirect === '/?idp=failed&provider=google' && !r.data.ticket, JSON.stringify(r.data));

r = await api('POST', '/api/auth/identity/redeem', { ticket: 'A'.repeat(43) });
check('unknown ticket redeems nothing', r.status === 400 && !r.data.authToken, JSON.stringify(r.data));

const teacher = makeJar();
r = await api('POST', '/api/auth/login', { idNumber: AA, password: PW }, { deviceToken: 'identity-teacher', jar: teacher });
check('teacher logs in with the password', r.ok, JSON.stringify(r.data).slice(0, 200));
r = await api('POST', '/api/auth/identity/link/start', { provider: 'google' });
check('linking without a session is refused', r.status === 401 && r.data.code === 'session-ended', JSON.stringify(r.data));
r = await api('POST', '/api/auth/identity/link/start', { provider: 'google' }, { jar: teacher, deviceToken: 'identity-teacher' });
check('freshly signed-in teacher can start linking', r.ok && String(r.data.url || '').startsWith('https://accounts.google.com/'), JSON.stringify(r.data));
r = await api('GET', '/api/auth/identity/links', undefined, { jar: teacher, deviceToken: 'identity-teacher' });
check('teacher sees no linked accounts yet', r.ok && Array.isArray(r.data.links) && r.data.links.length === 0, JSON.stringify(r.data));
r = await api('DELETE', '/api/auth/identity/links/google', undefined, { jar: teacher, deviceToken: 'identity-teacher' });
check('unlinking what is not linked returns 404', r.status === 404, JSON.stringify(r.data));

const student = makeJar();
r = await api('POST', '/api/auth/login', { idNumber: '1001', password: 'pass1001' }, { deviceToken: 'tok-1001', jar: student });
check('student logs in on the registered device', r.ok, JSON.stringify(r.data).slice(0, 200));
r = await api('POST', '/api/auth/identity/link/start', { provider: 'google' }, { jar: student, deviceToken: 'tok-1001' });
check('student must confirm the password to link', r.status === 403 && r.data.code === 'password-required', JSON.stringify(r.data));
r = await api('POST', '/api/auth/identity/link/start', { provider: 'google', password: 'wrong-one' }, { jar: student, deviceToken: 'tok-1001' });
check('wrong password is refused', r.status === 403 && r.data.code === 'password-wrong', JSON.stringify(r.data));
r = await api('POST', '/api/auth/identity/link/start', { provider: 'google', password: 'pass1001' }, { jar: student, deviceToken: 'tok-1001' });
check('right password starts linking', r.ok && String(r.data.url || '').startsWith('https://accounts.google.com/'), JSON.stringify(r.data));
r = await api('POST', '/api/auth/identity/link/start', { provider: 'google', password: 'pass1001' }, { jar: student, deviceToken: 'someone-else' });
check('the student session on another device cannot link', r.status === 401, JSON.stringify(r.data));

const admin = makeJar();
r = await api('POST', '/api/auth/login', { idNumber: 'ah.alfailakawi@paaet.edu.kw', password: PW }, { deviceToken: 'identity-admin', jar: admin });
check('admin logs in', r.ok, JSON.stringify(r.data).slice(0, 200));
r = await api('POST', '/api/admin/teachers/set-password', { email: AA, newPassword: 'IdentityFlow-2026!' }, { jar: admin, deviceToken: 'identity-admin' });
check('admin password reset still works (and drops linked sign-ins)', r.ok, JSON.stringify(r.data).slice(0, 200));
r = await api('POST', '/api/auth/login', { idNumber: AA, password: 'IdentityFlow-2026!' }, { deviceToken: 'identity-teacher', jar: makeJar() });
check('teacher logs in with the new password', r.ok, JSON.stringify(r.data).slice(0, 200));
r = await api('POST', '/api/auth/login', { idNumber: AA, password: PW }, { deviceToken: 'identity-teacher', jar: makeJar() });
check('the old bootstrap password no longer works', !r.ok, JSON.stringify(r.data).slice(0, 200));

done();
