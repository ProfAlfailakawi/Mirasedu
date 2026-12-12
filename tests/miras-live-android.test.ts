import test from "node:test";
import assert from "node:assert/strict";
import { buildMirasLiveItems, liveEndMs, liveStartMs } from "../src/native-live";

const NOW = Date.parse("2026-12-10T08:00:00Z");
const H = 3600_000;
const TITLE = "اختبار سري";

test("a bare date is a Kuwait day: opens at -3h, ends 23:59:59.999 Kuwait", () => {
  assert.equal(new Date(liveStartMs("2026-12-11")).toISOString(), "2026-12-10T21:00:00.000Z");
  assert.equal(new Date(liveEndMs("2026-12-11")).toISOString(), "2026-12-11T20:59:59.999Z");
  assert.equal(liveEndMs("2026-12-11T00:00:00.000Z"), liveEndMs("2026-12-11"));
  assert.equal(new Date(liveEndMs("2026-12-11T10:00")).toISOString(), "2026-12-11T07:00:00.000Z", "zone-less is Kuwait");
  assert.equal(liveEndMs("2026-12-11T10:00:00Z"), Date.parse("2026-12-11T10:00:00Z"));
  assert.equal(liveEndMs("2026-13-45"), 0);
  assert.equal(liveEndMs(""), 0);
});

test("exams: id key, open and close only; past and handed-in ones are dropped; returned ones stay", () => {
  const state = {
    exams: [
      { id: "e1", open: "2026-12-10T09:00:00Z", close: "2026-12-10T11:00:00Z", title: TITLE, courseCode: "C1" },
      { id: "past", close: "2026-12-10T07:00:00Z" },
      { id: "sent", close: "2026-12-10T12:00:00Z" },
      { id: "back", close: "2026-12-10T13:00:00Z" },
      { id: "no close", open: "2026-12-10T09:00:00Z" },
    ],
    projects: [],
    submissions: [
      { kind: "exam", activityId: "sent", status: "تم رصد الدرجة", updatedAt: "2026-12-10T06:00:00Z" },
      { kind: "exam", activityId: "back", status: "معاد للطالب", updatedAt: "2026-12-10T06:00:00Z" },
    ],
  };
  const items = buildMirasLiveItems(state, NOW);
  assert.deepEqual(items.map((i) => i.key), ["exam:e1", "exam:back"]);
  assert.equal(items[0].startsMs, Date.parse("2026-12-10T09:00:00Z"));
  assert.equal(JSON.stringify(items).includes(TITLE), false);
  assert.equal(JSON.stringify(items).includes("C1"), false);
  assert.deepEqual(Object.keys(items[0]).sort(), ["endMs", "key", "kind", "startsMs"]);
});

test("the latest submission decides: a later return reopens, a later hand-in closes", () => {
  const p = { id: "p1", closeDate: "2026-12-10T20:00:00Z" };
  const reopened = buildMirasLiveItems({ projects: [p], exams: [], submissions: [
    { kind: "project", activityId: "p1", status: "submitted", updatedAt: "2026-12-09T10:00:00Z" },
    { kind: "project", activityId: "p1", status: "returned", updatedAt: "2026-12-09T11:00:00Z" },
  ] }, NOW);
  assert.equal(reopened.length, 1);
  const closed = buildMirasLiveItems({ projects: [p], exams: [], submissions: [
    { kind: "project", activityId: "p1", status: "returned", updatedAt: "2026-12-09T10:00:00Z" },
    { kind: "project", activityId: "p1", status: "submitted", updatedAt: "2026-12-09T11:00:00Z" },
  ] }, NOW);
  assert.equal(closed.length, 0);
  assert.equal(buildMirasLiveItems({ projects: [p], exams: [], submissions: [{ kind: "project", activityId: "p1", status: "", returnNote: "تم إرجاع", updatedAt: "x" }] }, NOW).length, 1);
});

test("projects: end is close (closeDate else dueDate), a later private extension wins, no start", () => {
  const items = buildMirasLiveItems({ exams: [], submissions: [], projects: [
    { id: "a", dueDate: "2026-12-12", title: TITLE },
    { id: "b", closeDate: "2026-12-10T09:00:00Z", dueDate: "2026-12-20", myExtensionUntil: "2026-12-11T09:00:00Z" },
    { id: "c", closeDate: "2026-12-10T09:00:00Z", myExtensionUntil: "2026-12-10T08:30:00Z" },
    { id: "gone", closeDate: "2026-12-09T09:00:00Z" },
  ] }, NOW);
  assert.deepEqual(items.map((i) => [i.key, i.endMs, i.startsMs]), [
    ["project:c", Date.parse("2026-12-10T09:00:00Z") , null],
    ["project:b", Date.parse("2026-12-11T09:00:00Z"), null],
    ["project:a", Date.parse("2026-12-12T20:59:59.999Z"), null],
  ].map(([k, e, s]) => [k, e, s]) as any);
});

test("a returned project follows the teacher's resubmission window while it runs", () => {
  const p = { id: "p1", dueDate: "2026-12-10T06:00:00Z", title: TITLE };
  const back = (until?: string) => [{ kind: "project", activityId: "p1", status: "returned", updatedAt: "2026-12-10T08:00:00Z", ...(until ? { returnExceptionUntil: until } : {}) }];
  const running = buildMirasLiveItems({ projects: [p], exams: [], submissions: back(new Date(NOW + 2 * H).toISOString()) }, NOW);
  assert.deepEqual(running.map((i) => [i.key, i.endMs]), [["project:p1", NOW + 2 * H]]);
  assert.equal(buildMirasLiveItems({ projects: [p], exams: [], submissions: back(new Date(NOW - H).toISOString()) }, NOW).length, 0, "window over");
  assert.equal(buildMirasLiveItems({ projects: [p], exams: [], submissions: back() }, NOW).length, 0, "no window");
});

test("window math constants match the server and the phone", async () => {
  const m = await import("../src/native-live");
  assert.equal(m.EXAM_LEAD_MS, H);
  assert.equal(m.WINDOW_MAX_MS, 7 * H);
  assert.equal(m.PROJECT_WINDOW_MS, 6 * H);
});

test("unsafe ids and junk are ignored", () => {
  assert.deepEqual(buildMirasLiveItems({ exams: [{ id: "a b", close: "2026-12-11" }], projects: null }, NOW), []);
  assert.deepEqual(buildMirasLiveItems(null, NOW), []);
});
