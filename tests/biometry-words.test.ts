import test from 'node:test';
import assert from 'node:assert/strict';
import { biometryWords, normalizeBiometryKind, readBiometryKind } from '../src/shared/biometry-words';

test('Face ID devices read «افتح بوجهك» and a face mismatch, never «البصمة»', () => {
  const w = biometryWords('face');
  assert.equal(w.unlock, 'افتح بوجهك');
  assert.match(w.mismatch, /^الوجه غير مطابق/);
  for (const text of Object.values(w)) assert.doesNotMatch(text, /بصم/);
});

test('Touch ID devices keep the fingerprint wording', () => {
  assert.equal(biometryWords('touch').unlock, 'افتح ببصمتك');
  assert.match(biometryWords('touch').mismatch, /البصمة/);
});

test('an unknown device (a browser) gets neutral wording with no face or finger', () => {
  const w = biometryWords('none');
  assert.equal(w.unlock, 'افتح بقفل جهازك');
  for (const text of Object.values(w)) assert.doesNotMatch(text, /بصم|وجه/);
});

test('only known kinds are accepted from the native hint', () => {
  assert.equal(normalizeBiometryKind('face'), 'face');
  assert.equal(normalizeBiometryKind('FACE'), 'none');
  assert.equal(normalizeBiometryKind(undefined), 'none');
  (globalThis as any).__mirasBiometry = 'touch';
  assert.equal(readBiometryKind(), 'touch');
  delete (globalThis as any).__mirasBiometry;
  assert.equal(readBiometryKind(), 'none');
});

test('both shells give the biometry hint to the app\'s own origin only (Apple and Google parity)', async () => {
  const { readFileSync } = await import('node:fs');
  const ios = readFileSync('apple/ios/App/App/MainViewController.swift', 'utf8');
  const android = readFileSync('google/android/app/src/main/java/kw/edu/mirasedu/app/MainActivity.java', 'utf8');
  assert.match(ios, /location\.origin === '\\\(origin\)'/);
  assert.match(ios, /NativeBiometry\.install\(on: webView, origin: bridge\?\.config\.serverURL\)/);
  assert.match(android, /OWN_ORIGIN = "https:\/\/mirasedu\.web\.app"/);
  assert.match(android, /addDocumentStartJavaScript\(web, js, Collections\.singleton\(OWN_ORIGIN\)\)/);
  assert.match(android, /location\.origin==='" \+ OWN_ORIGIN/);
  assert.match(android, /FEATURE_FINGERPRINT\)\) return "touch"/);
});
