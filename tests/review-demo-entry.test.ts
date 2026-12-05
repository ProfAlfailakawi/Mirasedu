import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isReviewDemoEntryNumber,
  matchesReviewDemoCode,
  normalizeReviewDemoCandidate,
} from '../src/shared/review-demo-entry';

// A throwaway code for tests only; the real one lives in Secret Manager.
const CODE = 'k7q2xw9mtr4pbn';

test('the reviewer code is never in the repository', () => {
  const shared = fs.readFileSync('src/shared/review-demo-entry.ts', 'utf8');
  assert.doesNotMatch(shared, /REVIEW_DEMO_ACCESS_CODE\s*=/);
  assert.match(shared, /MIRAS_REVIEW_DEMO_CODE/);
  assert.doesNotMatch(fs.readFileSync('apple-release/review/review-notes.md', 'utf8'), /`[a-z2-9]{12,}`/);
});

test('with no secret configured, nothing opens the demo', () => {
  const prev = process.env.MIRAS_REVIEW_DEMO_CODE;
  delete process.env.MIRAS_REVIEW_DEMO_CODE;
  assert.equal(isReviewDemoEntryNumber(CODE), false);
  assert.equal(isReviewDemoEntryNumber(''), false);
  if (prev !== undefined) process.env.MIRAS_REVIEW_DEMO_CODE = prev;
});

test('a weak or numeric secret is refused', () => {
  assert.equal(matchesReviewDemoCode('2200123456', '2200123456'), false);
  assert.equal(matchesReviewDemoCode('abc', 'abc'), false);
});

test('only exactly the configured code opens the demo (case-insensitive, spaces ignored, Arabic digits)', () => {
  const prev = process.env.MIRAS_REVIEW_DEMO_CODE;
  process.env.MIRAS_REVIEW_DEMO_CODE = CODE;
  assert.equal(isReviewDemoEntryNumber(CODE), true);
  assert.equal(isReviewDemoEntryNumber(` ${CODE.toUpperCase()} `), true);
  assert.equal(isReviewDemoEntryNumber(CODE.slice(1)), false);
  assert.equal(isReviewDemoEntryNumber(`${CODE}0`), false);
  assert.equal(isReviewDemoEntryNumber('2200123456'), false);
  assert.equal(isReviewDemoEntryNumber(undefined), false);
  const arabic = CODE.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  assert.equal(normalizeReviewDemoCandidate(arabic), CODE);
  assert.equal(isReviewDemoEntryNumber(arabic), true);
  if (prev === undefined) delete process.env.MIRAS_REVIEW_DEMO_CODE; else process.env.MIRAS_REVIEW_DEMO_CODE = prev;
});

test('App.tsx: the client never knows the code; it opens the demo when the server says status "demo"', () => {
  const src = fs.readFileSync('App.tsx', 'utf8');
  assert.doesNotMatch(src, /isReviewDemoEntryNumber/);
  const start = src.indexOf('const handleLoginIdentify = async () => {');
  assert.ok(start > 0);
  const body = src.slice(start, start + 3500);
  const demo = body.indexOf('data.status === "demo"');
  assert.ok(demo > 0);
  assert.match(body.slice(demo, demo + 200), /enterDemo\(\)/);
  assert.doesNotMatch(src, /جرّب العرض التجريبي/);
  const input = src.indexOf('id="miras-login-identity"');
  assert.ok(input > 0);
  assert.match(src.slice(input, input + 500), /autoCapitalize="none"/);
});

test('a visible, persistent Arabic notice states that the demo saves nothing and reaches no teacher', () => {
  const src = fs.readFileSync('App.tsx', 'utf8');
  assert.match(src, /miras-demo-notice/);
  assert.match(src, /عرض تجريبي ببيانات وهمية — لا يُحفظ شيء ولا يصل لأي معلّم/);
});

test('the server answers status "demo" for the code and never registers it as a real student', () => {
  const server = fs.readFileSync('server.ts', 'utf8');
  const db = fs.readFileSync('src/server/db.ts', 'utf8');
  assert.ok((server.match(/isReviewDemoEntryNumber\(/g) || []).length >= 2);
  const idAt = server.indexOf('app.get("/api/auth/identify/:id"');
  assert.ok(idAt > 0);
  const idBody = server.slice(idAt, idAt + 1200);
  assert.ok(idBody.indexOf('isReviewDemoEntryNumber(req.params.id)') < idBody.indexOf('normalizeStudentId('));
  assert.match(idBody, /status: "demo"/);
  const add = db.indexOf('public addAllowedStudent(student: AllowedStudent)');
  assert.ok(add > 0);
  assert.match(db.slice(add, add + 500), /isReviewDemoEntryNumber\(student\.idNumber\)[\s\S]*return;/);
});
