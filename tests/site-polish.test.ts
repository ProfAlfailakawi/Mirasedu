// الموقع كما تراه Apple ومحركات البحث: روابط التطبيق، الملفات الحقيقية، الشروط، والرؤوس.
//
//   S1) ملف AASA في المسارين، JSON صالح: webcredentials كما هي، وapplinks للروابط التي يقرؤها
//       App.tsx فعلاً (التفعيل، استعادة كلمة المرور، موافقة الدخول)، وروابط SEB مستثناة.
//   S2) robots.txt وsitemap.xml وllms.txt ملفات حقيقية في public، لا صفحة التطبيق.
//   S3) صفحة الشروط موجودة، عربية RTL، وتربطها قائمة الحساب وصفحة الخصوصية.
//   S4) firebase.json: AASA بنوع JSON، أصول /assets ثابتة طويلة، index.html بلا كاش، ورؤوس الأمان.
//   S5) تطبيق iOS: applinks للنطاق نفسه، ويفتح الرابط بالمفاتيح نفسها.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const APP_ID = '55V8UB9X3H.com.dralfailakawi.miras';

test('S1 AASA: same file at both paths, sign-in and the real app links', () => {
  const wellKnown = read('public/.well-known/apple-app-site-association');
  assert.equal(read('public/apple-app-site-association'), wellKnown);
  const aasa = JSON.parse(wellKnown);
  assert.deepEqual(aasa.webcredentials.apps, [APP_ID]);
  const [detail] = aasa.applinks.details;
  assert.deepEqual(detail.appIDs, [APP_ID]);
  const comps: any[] = detail.components;
  // Exclusions come before any inclusion (the first match wins).
  const firstInclude = comps.findIndex((c) => !c.exclude);
  assert.ok(comps.slice(firstInclude).every((c) => !c.exclude));
  for (const key of ['seb', 'miras_seb', 'seb_token', 'seb_pass']) {
    assert.ok(comps.some((c) => c.exclude && c['?'] && key in c['?']), `SEB key ${key} excluded`);
  }
  assert.ok(comps.some((c) => c.exclude && c['/'] === '/api/*'));
  for (const key of ['miras_code', 'resetToken']) {
    assert.ok(comps.some((c) => !c.exclude && c['/'] === '/' && c['?'] && key in c['?']), `link key ${key}`);
  }
  assert.ok(comps.some((c) => !c.exclude && c['#'] === 'miras-public-login=*'));
  // The links really are built that way.
  const app = read('App.tsx');
  const server = read('server.ts');
  assert.match(app, /\?miras_code=\$\{encodeURIComponent/);
  assert.match(server, /\/\?resetToken=\$\{encodeURIComponent\(token\)\}/);
  assert.match(server, /\/#miras-public-login=\$\{encodeURIComponent/);
});

test('S2 robots, sitemap and llms are real files, not the app shell', () => {
  const robots = read('public/robots.txt');
  assert.match(robots, /^User-agent: \*/m);
  assert.match(robots, /^Disallow: \/api\//m);
  assert.match(robots, /^Sitemap: https:\/\/mirasedu\.web\.app\/sitemap\.xml$/m);
  const sitemap = read('public/sitemap.xml');
  assert.match(sitemap, /^<\?xml/);
  assert.match(sitemap, /<loc>https:\/\/mirasedu\.web\.app\/terms\.html<\/loc>/);
  const llms = read('public/llms.txt');
  assert.match(llms, /^# /);
  for (const f of [robots, sitemap, llms]) assert.doesNotMatch(f, /<!doctype html/i);
});

test('S3 terms page: Arabic RTL, no draft wording, linked from the account menu and the privacy page', () => {
  const terms = read('public/terms.html');
  assert.match(terms, /<html lang="ar" dir="rtl">/);
  assert.match(terms, /شروط الاستخدام/);
  assert.doesNotMatch(terms, /مسودة|مسوّدة/);
  assert.match(terms, /info@skygateeducation\.com/);
  assert.match(read('public/privacy-policy.html'), /href="\/terms\.html"/);
  const menu = read('src/components/AccountMenu.tsx');
  assert.match(menu, /href="\/privacy-policy\.html"/);
  assert.match(menu, /href="\/terms\.html"/);
  assert.match(read('index.html'), /<meta name="apple-itunes-app" content="app-id=6834583275" \/>/);
});

test('S4 hosting headers', () => {
  const hosting = JSON.parse(read('firebase.json')).hosting;
  const headersFor = (source: string) =>
    Object.fromEntries((hosting.headers.find((h: any) => h.source === source)?.headers || []).map((h: any) => [h.key, h.value]));
  assert.equal(headersFor('/.well-known/apple-app-site-association')['Content-Type'], 'application/json');
  assert.equal(headersFor('/apple-app-site-association')['Content-Type'], 'application/json');
  assert.match(headersFor('/assets/**')['Cache-Control'], /max-age=31536000, immutable/);
  assert.match(headersFor('/index.html')['Cache-Control'], /no-cache/);
  const all = headersFor('**');
  assert.equal(all['X-Content-Type-Options'], 'nosniff');
  assert.equal(all['X-Frame-Options'], 'SAMEORIGIN');
  assert.match(all['Content-Security-Policy'], /frame-ancestors 'self'/);
  assert.equal(all['Referrer-Policy'], 'strict-origin-when-cross-origin');
  // The proctoring camera keeps working; nothing in the app asks for location or payment.
  assert.match(all['Permissions-Policy'], /camera=\(self\)/);
  assert.match(all['Permissions-Policy'], /geolocation=\(\)/);
  assert.doesNotMatch(all['Permissions-Policy'], /fullscreen/); // embedded videos go full screen
});

test('S5 iOS app links: entitlement and the same keys as the page', () => {
  assert.match(read('apple/ios/App/App/App.entitlements'), /<string>applinks:mirasedu\.web\.app<\/string>/);
  assert.match(read('apple/ios/App/App/MirasCompanion.swift'), /NSUserActivityTypeBrowsingWeb/);
  const swift = read('apple/ios/App/App/Screens/Logic/MirasLogic.swift');
  assert.match(swift, /"miras_code", "joinCode", "miras_activation", "resetToken"/);
  assert.match(swift, /"seb", "miras_seb", "seb_token", "seb_pass"/);
});
