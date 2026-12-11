import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isAppleNativeShell } from '../src/shared/apple-native-shell';

const g = globalThis as any;
const withWindow = (win: any, fn: () => void) => {
  const had = 'window' in g; const prev = g.window;
  g.window = win;
  try { fn(); } finally { if (had) g.window = prev; else delete g.window; }
};

test('isAppleNativeShell is false without a window (SSR/tests)', () => {
  assert.equal(isAppleNativeShell(), false);
});

test('isAppleNativeShell is false on the website and on Android', () => {
  withWindow({}, () => assert.equal(isAppleNativeShell(), false));
  withWindow({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' } }, () => assert.equal(isAppleNativeShell(), false));
  withWindow({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } }, () => assert.equal(isAppleNativeShell(), false));
});

test('isAppleNativeShell is true only for native iOS', () => {
  withWindow({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } }, () => assert.equal(isAppleNativeShell(), true));
});

test('no demo entry button renders (reviewers use the reserved university number instead)', () => {
  const src = fs.readFileSync('App.tsx', 'utf8');
  assert.doesNotMatch(src, /MIRAS_DEMO_ENTRY_VISIBLE/);
  assert.match(src, /data\.status === "demo"/);
});

test('inside the native shell the teacher header drops its «الرئيسية» button: the native tab/sidebar row is the one copy', () => {
  const src = fs.readFileSync('App.tsx', 'utf8');
  // Both teacher headers (phone and wide) tag the home button.
  assert.equal((src.match(/onClick=\{\(\) => openTeacherDockTab\("home"\)\}\s*\n\s*className="[^"]*miras-teacher-home-btn/g) || []).length, 2);
  const css = fs.readFileSync('index.css', 'utf8');
  assert.match(css, /html\[data-native-shell\] \.miras-student-home-btn,\s*\nhtml\[data-native-shell\] \.miras-teacher-home-btn,/);
});
