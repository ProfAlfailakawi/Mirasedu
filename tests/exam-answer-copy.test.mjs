import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from 'esbuild';

// A dropped connection or a reload must not cost the student their answers. Both
// tests run the real code: the app's own effects, and the script of the SEB page.
const read = (name) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const between = (source, from, to) => {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `missing: ${from}`);
  return source.slice(start, end);
};
const storage = () => {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
};

async function app(localStorage) {
  const block = between(read('App.tsx'), '  const quizAnswersLocalKey =', '  useEffect(() => {\n    selectedChapterQuizRef.current = selectedChapterQuiz;');
  const { code } = await transform(`export default (scope, useRef, useEffect, localStorage) => {
    const { selectedChapterQuiz, studentSession, quizQuestions, quizAnswers, quizScoreResult, setQuizAnswers, latestQuizAnswersRef, selectedChapterQuizRef } = scope;
    ${block}
  }`, { loader: 'ts', format: 'cjs' });
  const module = { exports: {} };
  new Function('module', 'exports', code)(module, module.exports);
  const slots = [];
  const latestQuizAnswersRef = { current: {} }, selectedChapterQuizRef = { current: null };
  const state = { selectedChapterQuiz: null, studentSession: { id: '1001' }, quizQuestions: [], quizAnswers: {}, quizScoreResult: null };
  const render = () => {
    let cursor = 0; const effects = [];
    const before = state.quizAnswers;
    const useRef = (value) => { const i = cursor++; return slots[i] || (slots[i] = { current: value }); };
    const useEffect = (run, deps) => { const i = cursor++, old = slots[i]; if (!old || deps.some((d, j) => !Object.is(d, old[j]))) effects.push(() => { slots[i] = deps; run(); }); };
    module.exports.default({ ...state, latestQuizAnswersRef, selectedChapterQuizRef, setQuizAnswers: (next) => { state.quizAnswers = typeof next === 'function' ? next(state.quizAnswers) : next; } }, useRef, useEffect, localStorage);
    effects.forEach((run) => run());
    if (state.quizAnswers !== before) render();
  };
  return { state, latestQuizAnswersRef, set: (patch) => { Object.assign(state, patch); render(); } };
}
const questions = [{ id: 'q1' }, { id: 'q2' }];
const open = { selectedChapterQuiz: 'exam-1', quizQuestions: questions, quizAnswers: {} };
const closed = { selectedChapterQuiz: null, quizQuestions: [], quizAnswers: {} };

test('answers come back after a page reload, for the same student and exam only', async () => {
  const device = storage();
  const first = await app(device);
  first.set(open); first.set({ quizAnswers: { q1: 'أ' } });
  const reloaded = await app(device);
  reloaded.set(open);
  assert.deepEqual(reloaded.state.quizAnswers, { q1: 'أ' });
  assert.deepEqual(reloaded.latestQuizAnswersRef.current, { q1: 'أ' });
  const other = await app(device);
  other.set({ ...open, studentSession: { id: '2002' } });
  assert.deepEqual(other.state.quizAnswers, {});
});
test('answers come back when the exam closed on a dropped connection and is opened again without a reload', async () => {
  const device = storage();
  const page = await app(device);
  page.set(open); page.set({ quizAnswers: { q1: 'أ', q2: 'ب' } });
  page.set(closed);
  page.set(open);
  assert.deepEqual(page.state.quizAnswers, { q1: 'أ', q2: 'ب' });
});
test('a submitted exam leaves nothing behind and is not restored', async () => {
  const device = storage();
  const page = await app(device);
  page.set(open); page.set({ quizAnswers: { q1: 'أ' } });
  page.set({ quizScoreResult: { success: true } });
  assert.equal(device.map.size, 0);
  page.set({ ...closed, quizScoreResult: null });
  page.set(open);
  assert.deepEqual(page.state.quizAnswers, {});
});

function sebPage(localStorage, { student = '1001', attempt = 'attempt-1' } = {}) {
  const script = between(read('server.ts'), '// نسخة إجابات الطالب على الجهاز', 'function startSyncAnswers()');
  const page = { submitted: 0, ticks: [] };
  const env = { localStorage, el: () => ({ classList: { add() {}, remove() {} } }), text: (_id, value) => { page.clock = value; },
    setInterval: (run) => { page.ticks.push(run); return page.ticks.length; }, clearInterval: () => { page.ticks.length = 0; }, submitExam: () => { page.submitted++; } };
  Object.assign(page, new Function(...Object.keys(env), `let studentId=${JSON.stringify(student)},examId="exam-1",attemptKey=${JSON.stringify(attempt)},timeLeft=0,answers={},timerId=null;
    ${script}
    return {startTimer,saveDraftCopy,readDraftCopy,clearDraftCopy,answer:(id,value)=>{answers[id]=value;saveDraftCopy();}};`)(...Object.values(env)));
  page.pass = (seconds) => { for (let i = 0; i < seconds; i++) page.ticks.forEach((run) => run()); };
  return page;
}
test('SEB page: a reload keeps the answers and the time already used', () => {
  const device = storage();
  const page = sebPage(device);
  page.startTimer(10); page.answer('q1', 'أ'); page.pass(125);
  const reloaded = sebPage(device);
  const copy = reloaded.readDraftCopy();
  assert.deepEqual(copy.answers, { q1: 'أ' });
  assert.equal(copy.left, 475);
  reloaded.startTimer(10, copy.left);
  assert.equal(reloaded.clock, '7:55');
  assert.equal(reloaded.submitted, 0);
  // A saved value never adds time to the exam.
  reloaded.startTimer(5, 9999);
  assert.equal(reloaded.clock, '5:00');
});
test('SEB page: another student or a new attempt starts empty, and submitting clears the copy', () => {
  const device = storage();
  const page = sebPage(device);
  page.startTimer(10); page.answer('q1', 'أ');
  assert.equal(sebPage(device, { student: '2002' }).readDraftCopy(), null);
  assert.equal(sebPage(device, { attempt: 'attempt-2' }).readDraftCopy(), null);
  assert.equal(sebPage(device, { attempt: '' }).readDraftCopy(), null);
  page.clearDraftCopy();
  assert.equal(device.map.size, 0);
  const submit = between(read('server.ts'), 'async function submitExam(){', '} catch(err)');
  assert.ok(submit.indexOf('clearDraftCopy()') > submit.indexOf('if(!resp.ok) throw'), 'cleared only after the server accepted it');
});
