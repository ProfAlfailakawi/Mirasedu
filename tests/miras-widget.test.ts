import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { createMirasWidget, widgetReading, type WidgetPerson } from "../src/server/live/miras-widget";
import { glanceSha, type GlanceRecord } from "../src/server/live/widget-glance";

const NOW = Date.parse("2027-01-10T08:00:00Z");
const at = (hours: number) => new Date(NOW + hours * 3600_000).toISOString();
const KEY = "a".repeat(64), OTHER = "b".repeat(64), PUSH = "c".repeat(64);

const student = (): WidgetPerson => ({
  role: "student", courses: ["ET101"],
  sources: {
    exams: [
      { id: "e1", courseCode: "ET101", open: at(5), close: at(6), title: "SECRET-TITLE" } as any,
      { id: "done", courseCode: "ET101", close: at(9) },
    ],
    projects: [{ id: "p1", courseCode: "ET101", dueDate: at(30), closeDate: at(54), title: "SECRET-TITLE" } as any],
    submissions: [{ kind: "exam", activityId: "done", status: "submitted", submittedAt: at(-1), grade: "MARK-SECRET", studentId: "S-PERSON", isCheating: true }],
  },
});
const teacher = (): WidgetPerson => ({
  role: "teacher", courses: ["ET101"],
  sources: {
    exams: [{ id: "e1", courseCode: "ET101", open: at(5), close: at(6) }],
    projects: [{ id: "p1", courseCode: "ET101", dueDate: at(30) }],
    submissions: [
      { kind: "project", activityId: "p1", status: "submitted", studentId: "S-PERSON" },
      { kind: "project", activityId: "p1", status: "submitted", studentId: "S2", grade: "MARK-SECRET" },
    ],
  },
});

function world() {
  const docs = new Map<string, GlanceRecord>();
  const count = { gets: 0, alls: 0, removes: 0, patches: 0, people: 0 };
  const changedAt = new Map<string, number>();
  const sent: string[] = [];
  const people = new Map<string, WidgetPerson>([["student:1", student()], ["teacher:t@x", teacher()]]);
  let clock = NOW;
  const env: Record<string, string> = {};
  const widget = createMirasWidget({
    store: {
      get: async (id) => { count.gets += 1; return docs.get(id) ?? null; },
      set: async (id, value) => { docs.set(id, value); },
      patch: async (id, value) => { count.patches += 1; const known = docs.get(id); if (known) docs.set(id, { ...known, ...value }); },
      remove: async (id) => { count.removes += 1; docs.delete(id); },
      byOwner: async (owner) => [...docs].filter(([, r]) => r.owner === owner).map(([id, record]) => ({ id, record })),
      all: async () => { count.alls += 1; return [...docs].map(([id, record]) => ({ id, record })); },
    },
    person: (user) => { count.people += 1; return people.get(user) ?? null; },
    credentialsChangedAt: (user) => changedAt.get(user) ?? 0,
    courseName: () => "مقرر",
    send: async (kind) => { sent.push(kind); return { sent: true }; },
    now: () => clock,
    env: () => env,
  });
  return { widget, docs, count, sent, people, env, changedAt, later: (ms: number) => { clock += ms; } };
}

test("a reading has kinds, times, courses and a count: no title, grade, name or integrity flag", () => {
  const s = widgetReading(student(), NOW, () => "مقرر");
  assert.deepEqual(s.items.map((i) => i.id), ["exam:e1", "project:p1"]);
  const t = widgetReading(teacher(), NOW, () => "مقرر");
  assert.equal(t.waiting, 1);
  const text = JSON.stringify([s, t]);
  for (const banned of ["SECRET", "MARK", "S-PERSON", "cheat", "grade", "title"]) assert.ok(!text.includes(banned), banned);
  const file = new URL("../apple/NativeTests/Tests/NativeCoreTests/miras-widget-contract.json", import.meta.url);
  const written = JSON.stringify([s, t], null, 2) + "\n";
  if (process.env.UPDATE_WIDGET_CONTRACT === "1") writeFileSync(file, written);
  assert.equal(readFileSync(file, "utf8"), written);
});

test("a key reads its own person only; a withdrawn one and a person who is gone are refused", async () => {
  const w = world();
  assert.equal((await w.widget.enroll("student:1", { key: KEY, deviceId: "d1" }, NOW)).status, 200);
  assert.equal((await w.widget.enroll("teacher:t@x", { key: KEY, deviceId: "d2" }, NOW)).status, 403);
  assert.equal((await w.widget.enroll("student:none", { key: OTHER, deviceId: "d3" }, NOW)).status, 403);
  const answer = await w.widget.snapshot(KEY, {});
  assert.equal((answer.body as any).reading.role, "student");
  assert.equal((await w.widget.snapshot(OTHER, {})).status, 401);
  w.people.delete("student:1");
  assert.equal((await w.widget.snapshot(KEY, {})).status, 401);
  assert.equal(w.docs.size, 0);
});

test("a refresh costs no read after enrolment, and a made-up key never writes", async () => {
  const w = world();
  await w.widget.enroll("student:1", { key: KEY, deviceId: "d1" }, NOW);
  const before = w.count.gets;
  for (let i = 0; i < 5; i++) await w.widget.snapshot(KEY, {});
  assert.equal(w.count.gets, before);
  await w.widget.revoke(OTHER);
  assert.equal(w.count.removes, 0);
  await w.widget.revoke(KEY);
  assert.equal((await w.widget.snapshot(KEY, {})).status, 401);
});

test("a save tells only a changed reading; a held-back push is not recorded as told", async () => {
  const w = world();
  await w.widget.enroll("student:1", { key: KEY, deviceId: "d1" }, NOW);
  await w.widget.snapshot(KEY, { push: PUSH });
  await w.widget.noteChanged({ courseCodes: ["ET101"] });
  assert.deepEqual(w.sent, []);
  w.people.get("student:1")!.sources.projects.push({ id: "p2", courseCode: "ET101", dueDate: at(80) });
  await w.widget.noteChanged({ courseCodes: ["ET101"] });
  assert.deepEqual(w.sent, ["widgets"]);
  w.people.get("student:1")!.sources.projects.push({ id: "p3", courseCode: "ET101", dueDate: at(90) });
  await w.widget.noteChanged({ courseCodes: ["ET101"] });
  assert.equal(w.sent.length, 1);
  w.later(16 * 60_000);
  // The next save of anything looks at the held-back person again.
  await w.widget.noteChanged({ users: ["teacher:other"] });
  assert.equal(w.sent.length, 2);
  assert.equal(w.docs.get(glanceSha(KEY))!.push, PUSH);
  assert.equal(w.count.alls, 1);
});

test("the switches stop the reading and the pushes", async () => {
  const w = world();
  await w.widget.enroll("student:1", { key: KEY, deviceId: "d1", device: PUSH }, NOW);
  w.env.WIDGET_PUSH = "off";
  await w.widget.noteChanged({ users: ["student:1"] });
  assert.deepEqual(w.sent, []);
  w.env.WIDGET_GLANCE = "off";
  assert.equal((await w.widget.snapshot(KEY, {})).status, 503);
});

test("a password change or device reset kills the key, and an older session cannot make a new one", async () => {
  const w = world();
  await w.widget.enroll("student:1", { key: KEY, deviceId: "d1" }, NOW);
  w.changedAt.set("student:1", NOW + 1);
  assert.equal((await w.widget.snapshot(KEY, {})).status, 401);
  assert.equal(w.docs.size, 0);
  assert.equal((await w.widget.enroll("student:1", { key: OTHER, deviceId: "d1" }, NOW)).status, 403);
  assert.equal((await w.widget.enroll("student:1", { key: OTHER, deviceId: "d1" }, NOW + 2)).status, 200);
  await w.widget.revokeOwner("student:1");
  assert.equal(w.docs.size, 0);
  assert.equal((await w.widget.snapshot(OTHER, {})).status, 401);
});

test("refreshes write nothing within a week, and an unknown key is read once", async () => {
  const w = world();
  await w.widget.enroll("student:1", { key: KEY, deviceId: "d1" }, NOW);
  for (let day = 0; day < 6; day++) { await w.widget.snapshot(KEY, {}); w.later(25 * 3600_000); }
  assert.equal(w.count.patches, 0);
  w.later(2 * 24 * 3600_000);
  await w.widget.snapshot(KEY, {});
  await w.widget.snapshot(KEY, {});
  assert.equal(w.count.patches, 1);
  assert.equal(w.docs.get(glanceSha(KEY))!.seen, undefined);
  const before = w.count.gets;
  for (let i = 0; i < 5; i++) await w.widget.snapshot(OTHER, {});
  assert.equal(w.count.gets, before + 1);
});

test("a course change builds no reading for people outside the course; a resubmission is counted once", async () => {
  const w = world();
  await w.widget.enroll("student:1", { key: KEY, deviceId: "d1" }, NOW);
  const before = w.count.people;
  await w.widget.noteChanged({ courseCodes: ["ZZ999"] });
  assert.equal(w.count.people, before);
  const t = teacher();
  t.sources.submissions.push({ kind: "project", activityId: "p1", status: "submitted", studentId: "S-PERSON" });
  assert.equal(widgetReading(t, NOW).waiting, 1);
});

test("an Android widget is nudged over FCM when its reading changes", async () => {
  const sent: string[] = [], docs = new Map<string, GlanceRecord>();
  const people = new Map<string, WidgetPerson>([["student:1", student()]]);
  const widget = createMirasWidget({
    store: {
      get: async (id) => docs.get(id) ?? null,
      set: async (id, value) => { docs.set(id, value); },
      patch: async (id, value) => { const known = docs.get(id); if (known) docs.set(id, { ...known, ...value }); },
      remove: async (id) => { docs.delete(id); },
      byOwner: async (owner) => [...docs].filter(([, r]) => r.owner === owner).map(([id, record]) => ({ id, record })),
      all: async () => [...docs].map(([id, record]) => ({ id, record })),
    },
    person: (user) => people.get(user) ?? null,
    send: async () => { throw new Error("not an Apple key"); },
    sendFcm: async (token) => { sent.push(token.slice(0, 4)); return { sent: true }; },
    now: () => NOW,
    env: () => ({}),
  });
  await widget.enroll("student:1", { key: KEY, deviceId: "android" }, NOW);
  await widget.snapshot(KEY, { fcm: "f".repeat(90) });
  people.set("student:1", { ...student(), sources: { exams: [], projects: [], submissions: [] } });
  await widget.noteChanged({ users: ["student:1"] });
  assert.deepEqual(sent, ["ffff"]);
});
