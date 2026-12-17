import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildStudentNativeNav, publishNativeNav, type StudentNavInput } from '../src/shared/apple-native-nav';

const base: StudentNavInput = {
  inWorkspace: true,
  dataReady: true,
  examLock: false,
  examCards: 2,
  projectCards: 1,
  timelineCount: 3,
  unreadAlerts: 4,
  alertsOpen: false,
  timelineOpen: false,
  studentTab: 'overview',
  practiceSubTab: 'quizzes',
};
const ids = (n: any) => n.items.map((i: any) => i.id);

test('a student in the workspace publishes the same destinations the page offers', () => {
  const nav = buildStudentNativeNav(base)!;
  assert.deepEqual(ids(nav), ['overview', 'quizzes', 'projects', 'alerts', 'timeline']);
  assert.equal(nav.role, 'student');
  assert.equal(nav.active, 'overview');
  assert.equal(nav.locked, false);
  assert.equal(nav.search, true);
  // Four on the iPhone tab bar; the timeline goes under «المزيد».
  assert.deepEqual(nav.items.filter((i) => i.tab).map((i) => i.id), ['overview', 'quizzes', 'projects', 'alerts']);
  assert.equal(nav.items.find((i) => i.id === 'alerts')!.badge, 4);
});

test('destinations the page does not offer are not published (no empty quizzes, projects or timeline)', () => {
  const nav = buildStudentNativeNav({ ...base, examCards: 0, projectCards: 0, timelineCount: 0 })!;
  assert.deepEqual(ids(nav), ['overview', 'alerts']);
});

test('the active destination follows the page', () => {
  assert.equal(buildStudentNativeNav({ ...base, studentTab: 'practice', practiceSubTab: 'quizzes' })!.active, 'quizzes');
  assert.equal(buildStudentNativeNav({ ...base, studentTab: 'practice', practiceSubTab: 'exercises' })!.active, 'projects');
  assert.equal(buildStudentNativeNav({ ...base, studentTab: 'project' })!.active, 'projects');
  assert.equal(buildStudentNativeNav({ ...base, alertsOpen: true })!.active, 'alerts');
  assert.equal(buildStudentNativeNav({ ...base, timelineOpen: true })!.active, 'timeline');
  // A tab the page no longer offers falls back to the overview instead of selecting nothing.
  assert.equal(buildStudentNativeNav({ ...base, projectCards: 0, studentTab: 'project' })!.active, 'overview');
});

test('a proctored exam or SEB session publishes an empty, locked list: the native chrome steps aside', () => {
  const nav = buildStudentNativeNav({ ...base, examLock: true })!;
  assert.deepEqual(nav.items, []);
  assert.equal(nav.locked, true);
  assert.equal(nav.active, null);
  assert.equal(nav.search, false);
});

test('nothing is published outside the student workspace (sign-in, activation, payment, device lock, teacher)', () => {
  assert.equal(buildStudentNativeNav({ ...base, inWorkspace: false }), null);
});

test('nothing is published until the account data is read, so the first list the app sees is complete', () => {
  assert.equal(buildStudentNativeNav({ ...base, dataReady: false, examCards: 0, projectCards: 0 }), null);
  // An exam or SEB session still locks the chrome at once.
  assert.equal(buildStudentNativeNav({ ...base, dataReady: false, examLock: true })!.locked, true);
  const app = fs.readFileSync('App.tsx', 'utf8');
  assert.match(app, /dataReady: !!studentCloudReady\[/);
});

test('publishNativeNav asks the shell to re-read, and clears on null', () => {
  const g = globalThis as any;
  const had = 'window' in g; const prev = g.window;
  let refreshed = 0;
  g.window = { __nativeShell: { refresh: () => { refreshed++; } } };
  try {
    const go = () => undefined;
    publishNativeNav(buildStudentNativeNav(base), { go });
    assert.equal(g.window.__mirasNativeNav.role, 'student');
    assert.equal(g.window.__mirasNativeNavActions.go, go);
    publishNativeNav(null);
    assert.equal(g.window.__mirasNativeNav, null);
    assert.equal(g.window.__mirasNativeNavActions, null);
    assert.equal(refreshed, 2);
  } finally { if (had) g.window = prev; else delete g.window; }
});

test('the Swift shell reads the same contract the page publishes', () => {
  // The page script lives in ShellContract.swift (one copy for iPhone, iPad and the Mac app);
  // each platform's shell model receives what it posts.
  const contract = fs.readFileSync('apple/ios/App/App/ShellContract.swift', 'utf8');
  for (const needle of ['__mirasNativeNav', '__mirasNativeNavActions', 'primary', 'section']) {
    assert.ok(contract.includes(needle), `ShellContract.swift must mention ${needle}`);
  }
  for (const shell of ['apple/ios/App/App/NativeShell.swift', 'apple/macos/MacShell.swift']) {
    const swift = fs.readFileSync(shell, 'utf8');
    for (const needle of ['sectionTitle', 'primary', 'ShellScript']) {
      assert.ok(swift.includes(needle), `${shell} must mention ${needle}`);
    }
  }
  const app = fs.readFileSync('App.tsx', 'utf8');
  assert.match(app, /examLock:\s*!!selectedChapterQuiz \|\|\s*!!sebSessionInfo \|\|\s*quizStartRunning/);
  assert.match(app, /publishNativeNav\(nav,/);
});
