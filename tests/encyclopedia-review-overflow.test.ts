/*
 * iPhone Duo closed, student, «محاكي الاختبار النهائي»: the review page panned sideways, a red line
 * flickered under the course bar and «ابدأ الاختبار» sat under the native «الشاشة الأصلية» pill.
 * Causes, each guarded here:
 *  1. The reading-progress line took scrollTop/range as a width. iOS rubber-band reports scrollTop past
 *     the end (and below 0), so on a short page the line grew to several times the screen width and the
 *     whole page could pan. It is now a clamped transform, shown only on pages long enough to read.
 *  2. The active unit tab was centred with scrollIntoView, which also scrolls the page itself sideways
 *     while a section slides in from the left (scrollable space in RTL).
 *  3. The pill floated over the page; it now has its own room under the page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync('public/encyclopedia/review/app.js', 'utf8');
const html = fs.readFileSync('public/encyclopedia/review/index.html', 'utf8');

const src = /function progFraction\(top,range,view\)\{[^\n]*?\}(?=\n)/.exec(app);
assert.ok(src, 'progFraction is missing from the review app');
const progFraction = new Function(`${src![0]}; return progFraction;`)() as (top: number, range: number, view: number) => number;

test('reading progress never exceeds the bar, even during iOS rubber-band', () => {
  assert.equal(progFraction(-80, 2000, 600), 0);
  assert.equal(progFraction(2000 + 120, 2000, 600), 1);
  assert.equal(progFraction(1000, 2000, 600), 0.5);
});

test('a page shorter than half a screen of scrolling shows no progress line (the exam intro)', () => {
  assert.equal(progFraction(40, 40, 600), 0);
  assert.equal(progFraction(400, 120, 600), 0);
});

test('the progress line is drawn with a transform, not a width, and the bar clips sideways', () => {
  assert.doesNotMatch(app, /prog\.style\.width/);
  assert.match(html, /\.prog\{[^}]*transform:scaleX\(0\)/);
  assert.match(html, /\.bar\{[^}]*overflow-x:clip/);
});

test('switching unit tabs scrolls only the tab strip, never the page', () => {
  assert.doesNotMatch(app, /\.scrollIntoView\(\{inline/);
  assert.match(html, /\.wrap:has\(>\.sec\),\.wrap\.exam\{overflow-x:clip\}/);
});

test('inside the Miras frame the page does not bounce', () => {
  assert.match(html, /\.embed,\.embed body\{overscroll-behavior:none\}/);
});

test('the native «الشاشة الأصلية» pill has its own room and never covers the page', () => {
  const swift = fs.readFileSync('apple/ios/App/App/Screens/MirasComponents.swift', 'utf8');
  assert.match(swift, /static var pillRoom: CGFloat/);
  assert.match(swift, /\.padding\(\.bottom, showWeb \? Self\.pillRoom : 0\)/);
  assert.match(swift, /ignoresSafeArea\(edges: showWeb \? ignoredEdges\.subtracting\(\.bottom\) : ignoredEdges\)/);
});

/* Arabic letters join across inline elements: with nothing between the title and its page badge («ص 240»)
   the last letter took its joined shape, and «الإلكتروني» looked cut. */
test('a title and its page badge are separated, so the last letter keeps its final shape', () => {
  const pagesSrc = /function pages\(\)\{[^\n]*\}(?=\n)/.exec(app);
  assert.ok(pagesSrc, 'pages() is missing from the review app');
  const parts: unknown[] = [];
  const badge = { className: '', textContent: '' };
  const heading = { textContent: 'التعليم الإلكتروني', querySelector: () => null, append: (...nodes: unknown[]) => parts.push(...nodes) };
  new Function('app', 'PG', 'document', `${pagesSrc![0]}; pages();`)(
    { querySelectorAll: () => [heading] }, { 'التعليم الإلكتروني': 240 }, { createElement: () => badge });
  assert.deepEqual(parts, ['\u00a0', badge]);
  assert.equal(badge.textContent, 'ص 240');
});

test('the unit path starts at the right edge, like the rest of the page', () => {
  const P = JSON.parse(/const HMAP=d=>\{[^\n]*?const P=(\[\[.*?\]\]);/.exec(app)![1]) as number[][];
  assert.equal(P.length, 10);
  assert.ok(P.slice(0, 5).every((p, i, a) => !i || p[0] < a[i - 1][0]), 'units 1 to 5 run right to left');
  assert.ok(P.slice(5).every((p, i, a) => !i || p[0] > a[i - 1][0]), 'units 6 to 10 come back');
});

test('search results keep a space between a heading and the line under it', () => {
  const wordsSrc = /const words=el=>[^\n]*(?=\n)/.exec(app);
  assert.ok(wordsSrc, 'words() is missing from the review app');
  const words = (...parts: [string, boolean?][]) => {
    let i = 0;
    const walker = { nextNode: () => (i < parts.length ? { data: parts[i][0], parentElement: { closest: () => parts[i++][1] ? {} : null } } : null) };
    return new Function('document', `${wordsSrc![0]}; return words({});`)({ createTreeWalker: () => walker }) as string;
  };
  assert.equal(words(['المرسل'], ['العنصر الأساسي']), 'المرسل العنصر الأساسي');
  assert.equal(words(['المرسل'], ['، ثم الرسالة']), 'المرسل، ثم الرسالة');
  assert.equal(words(['الذاكرة ('], ['RAM', true], [') المؤقتة']), 'الذاكرة (RAM) المؤقتة');
});

test('the search box has one close control and a highlight that reads in both themes', () => {
  assert.match(html, /\.sr-in input::-webkit-search-cancel-button\{display:none\}/);
  assert.equal(html.match(/data-close/g)?.length, 1);
  assert.match(html, /mark\{[^}]*color:#17141f/);
});

/* «وين القى اجاباته»: after submitting, the exam showed a score only. The answers now have their own page.
   They are saved as one string: Firestore refuses arrays inside arrays, and the save would fail. */
test('the final exam simulator leads to its answers, saved in a shape Firestore accepts', () => {
  assert.match(app, /class="big ans-b" href="#answers"/);
  assert.match(app, /RT=\["home","exam","answers",/);
  assert.match(app, /r:Q\.map\([^\n]*\.join\('\.'\)\}\)\.join\(' '\)/);
});

test('English answers carry the same weight as Arabic ones, and touch leaves no second highlighted option', () => {
  assert.match(html, /\.op \.lat\{font-family:inherit;font-weight:inherit\}/);
  assert.match(html, /@media\(hover:hover\)\{\.op:hover\{/);
});
