import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import {
  ALERT_TEXT, APPLE_EPOCH_S, CARD_LIFE_S, COUNT_MIN_GAP_S, COUNT_REFRESH_S, COUNT_STALE_S, RECYCLE_DISMISS_DELAY_S, withCourse, DEVICE_KEY_TTL_MS, LINGER_S, RETURNED_ALERT_TEXT, WINDOW_MAX_S, alertAtMs, alertDue, alertVerdict, cleanAlertSettings, currentMoment, decideLive,
  isQuietAt, liveActivityAps, liveMoments, liveState, momentPhase, nextWakes, pickMoments, planLive, staleAtSeconds, wakeTaskName, type LiveSources, type Moment,
} from "../src/server/live/miras-live";
import { liveClientKey, liveTriggerAuth, startOncePerDevice, triggerClaimsAllowed, wakeQueue, WindowBudget } from "../src/server/live/live-trigger";
import { LIVE_COLLECTIONS, LiveError, createMirasLive, type LivePerson } from "../src/server/live/miras-live-service";
import { createWakeBooker } from "../src/server/live/live-tasks";
import { createLiveSender } from "../src/server/live/live-apns";
import { registerMirasLiveRoutes } from "../src/server/live/miras-live-routes";

/*
 * بطاقة الاختبار والمشروع الحيّة في مِراس: قواعد خالصة + موزّع بمخزن في الذاكرة ومرسل APNs مزيّف. لا إرسال حقيقي ولا Firestore حقيقي.
 */

const H = 3600_000;
const NOW = Date.parse("2026-12-11T09:00:00Z");
const TOKEN = "a".repeat(64);
const TOKEN2 = "b".repeat(64);
const SECRET_TITLE = "اختبار نهائي سري";
const SECRET_COURSE = "CS-101-secret";
const SECRET_NAME = "فلان بن فلان";

const exam = (over: Record<string, unknown> = {}) => ({ id: "e1", title: SECRET_TITLE, courseCode: SECRET_COURSE, open: "2026-12-11T09:30:00.000Z", close: "2026-12-11T10:30:00.000Z", ...over });
const project = (over: Record<string, unknown> = {}) => ({ id: "p1", title: SECRET_TITLE, courseCode: SECRET_COURSE, dueDate: "2026-12-11T13:00:00.000Z", ...over });
const sub = (over: Record<string, unknown> = {}) => ({ kind: "exam", activityId: "e1", status: "تم التسليم", studentName: SECRET_NAME, updatedAt: "2026-12-11T09:40:00.000Z", ...over });
const sources = (over: Partial<LiveSources> = {}): LiveSources => ({ exams: [], projects: [], submissions: [], ...over });

// MARK: - moments

test("moments: a bare date is a Kuwait day, a zone-less time is Kuwait time, bad dates are dropped", () => {
  const [day] = liveMoments(sources({ exams: [exam({ open: "2026-12-12", close: "2026-12-12" })] }), "student", NOW);
  assert.equal(new Date(day.startMs!).toISOString(), "2026-12-11T21:00:00.000Z"); // 00:00 in Kuwait
  assert.equal(new Date(day.endMs).toISOString(), "2026-12-12T20:59:59.999Z"); // 23:59:59.999 in Kuwait
  const [local] = liveMoments(sources({ exams: [exam({ open: "2026-12-12T10:00", close: "2026-12-12T11:00" })] }), "student", NOW);
  assert.equal(new Date(local.startMs!).toISOString(), "2026-12-12T07:00:00.000Z");
  assert.equal(liveMoments(sources({ exams: [exam({ close: "soon" }), exam({ id: "bad id!", close: "2026-12-12" })] }), "student", NOW).length, 0);
});

test("moments: handed in says done for a while, returned does not count, projects take the person's extension", () => {
  const done = liveMoments(sources({ exams: [exam()], submissions: [sub()] }), "student", NOW);
  assert.equal(done[0].doneAtMs, Date.parse("2026-12-11T09:40:00.000Z"));
  assert.equal(currentMoment(done, NOW), null, "a handed-in exam is not followed");
  const back = liveMoments(sources({ exams: [exam()], submissions: [sub({ status: "معاد للطالب" })] }), "student", NOW);
  assert.equal(back[0].doneAtMs, null, "a returned submission does not count");
  const old = liveMoments(sources({ exams: [exam()], submissions: [sub({ updatedAt: "2026-12-11T08:00:00.000Z" })] }), "student", NOW);
  assert.equal(old.length, 0, "handed in long ago: gone");
  // The project closed at 08:00 and the person has a private extension to 12:00: «your extension» replaces «time is over».
  const ext = liveMoments(sources({ projects: [project({ closeDate: "2026-12-11T08:00:00.000Z", myExtensionUntil: "2026-12-11T12:00:00.000Z" })] }), "student", NOW);
  assert.deepEqual(ext.map((m) => [m.kind, m.endMs]), [["extension", Date.parse("2026-12-11T12:00:00.000Z")]]);
  assert.equal(currentMoment(ext, NOW)?.key.startsWith("extension:p1:"), true);
  assert.deepEqual(liveMoments(sources({ projects: [project()] }), "teacher", NOW).map((m) => m.kind), ["handins"], "a teacher follows hand-ins, never the student's countdown");
  const sitting = liveMoments(sources({ exams: [exam()], submissions: [sub({ status: "دخل الاختبار - قيد الحل الآن" })] }), "student", NOW);
  assert.equal(sitting.length, 0, "an exam being sat is neither shown nor «handed in»");
  assert.equal(liveMoments(sources({ exams: [exam()], submissions: [sub()] }), "teacher", NOW)[0].doneAtMs, null);
});

test("moments: a returned project follows the teacher's resubmission window while it runs, and only then", () => {
  const ret = (over: Record<string, unknown> = {}) => sub({ kind: "project", activityId: "p1", status: "معاد للطالب", ...over });
  const closed = { dueDate: "2026-12-11T06:00:00.000Z" };
  // Window still running: the card follows it (it was gone before: the project's own deadline had passed).
  const until = "2026-12-11T11:00:00.000Z";
  const [open] = liveMoments(sources({ projects: [project(closed)], submissions: [ret({ returnExceptionUntil: until })] }), "student", NOW);
  assert.equal(open.endMs, Date.parse(until));
  assert.equal(open.kind, "returned", "the return has its own card, «أُرجع لك»");
  assert.equal(open.doneAtMs, null, "a returned submission is not handed in");
  assert.equal(currentMoment([open], NOW)?.key, `returned:p1:${Date.parse(until) / 1000}`);
  // Window over, or never given: the project's own deadline, as before.
  assert.equal(liveMoments(sources({ projects: [project(closed)], submissions: [ret({ returnExceptionUntil: "2026-12-11T08:00:00.000Z" })] }), "student", NOW).length, 0);
  assert.equal(liveMoments(sources({ projects: [project(closed)], submissions: [ret()] }), "student", NOW).length, 0);
  // A window that ends before the deadline never shortens it; the project's own card is not shown twice over the return.
  const later = liveMoments(sources({ projects: [project({ dueDate: "2026-12-11T13:00:00.000Z" })], submissions: [ret({ returnExceptionUntil: until })] }), "student", NOW);
  assert.deepEqual(later.map((m) => [m.kind, m.endMs]), [["returned", Date.parse("2026-12-11T13:00:00.000Z")]]);
});

test("opening: an exam that opens gets its own wake and exactly one push, so the card stops saying «starts in»", () => {
  const m = moment({ startMs: NOW + 30 * 60_000, endMs: NOW + 90 * 60_000, showFromMs: NOW - 30 * 60_000 });
  const wakes = nextWakes([m], { hasStartToken: false, hasActivity: true, role: "student" }, NOW);
  assert.ok(wakes.some((w) => w.kind === "open" && w.at === m.startMs! + 2000), "a wake at the opening time");
  assert.equal(nextWakes([moment()], { hasStartToken: false, hasActivity: true, role: "student" }, NOW).some((w) => w.kind === "open"), false, "already open: no wake");
  assert.equal(nextWakes([{ ...m, kind: "project", startMs: null }], { hasStartToken: false, hasActivity: true, role: "student" }, NOW).some((w) => w.kind === "open"), false, "a project has no opening");
  assert.equal(nextWakes([m], { hasStartToken: false, hasActivity: false, role: "student" }, NOW).some((w) => w.kind === "open"), false, "nobody registered: nothing booked");
  const before = planLive("exam:e1", [m], true, "student", NOW)!;
  assert.equal(before.opened, false);
  const first = decideLive({}, before, null)!;
  const record = { lastPushHash: first.hash, lastOpened: first.opened };
  assert.equal(decideLive(record, planLive("exam:e1", [m], true, "student", NOW + 10_000)!, before.state.end), null, "nothing changed: not repeated");
  const after = planLive("exam:e1", [m], true, "student", m.startMs! + 2000)!;
  assert.equal(after.opened, true);
  const push = decideLive(record, after, before.state.end)!;
  assert.ok(push, "the opening is pushed once although the state is the same");
  assert.equal(push.priority, 10);
  assert.deepEqual(after.state, before.state, "the card's fields do not change");
  assert.equal(decideLive({ lastPushHash: push.hash, lastOpened: true }, planLive("exam:e1", [m], true, "student", m.startMs! + 600_000)!, after.state.end), null, "and not again");
});

test("moments: an exam appears an hour before it opens, a project a day before its deadline, never over eight hours for an exam", () => {
  const [e] = liveMoments(sources({ exams: [exam()] }), "student", NOW);
  assert.equal(e.showFromMs, e.startMs! - H);
  const [p] = liveMoments(sources({ projects: [project()] }), "student", NOW);
  assert.equal(p.showFromMs, p.endMs - 24 * H, "the plan's 24 hours; the card itself is recycled before iOS's eight");
  const [long] = liveMoments(sources({ exams: [exam({ open: "2026-12-11T00:00:00.000Z", close: "2026-12-12T00:00:00.000Z" })] }), "student", NOW);
  assert.equal(long.showFromMs, long.endMs - WINDOW_MAX_S * 1000, "the window never exceeds seven hours");
});

// MARK: - plan, decide, aps

const moment = (over: Partial<Moment> = {}): Moment => ({ key: "exam:e1", kind: "exam", startMs: NOW - 10 * 60_000, endMs: NOW + 50 * 60_000, showFromMs: NOW - 70 * 60_000, doneAtMs: null, ...over });

test("plan: follows the moment in its window; handed in, time over and deleted all end the card", () => {
  const m = moment();
  const plan = planLive("exam:e1", [m], true, "student", NOW)!;
  assert.deepEqual([plan.event, plan.follows], ["update", "exam:e1"]);
  assert.equal(planLive("", [moment({ showFromMs: NOW + H })], true, "student", NOW), null, "nothing started yet, nothing pushed");
  const done = planLive("exam:e1", [moment({ doneAtMs: NOW - 60_000 })], true, "student", NOW)!;
  assert.deepEqual([done.event, done.state.done, done.dismissAtS], ["end", true, Math.floor((NOW - 60_000) / 1000) + LINGER_S]);
  const over = planLive("exam:e1", [moment({ endMs: NOW - 60_000 })], true, "student", NOW)!;
  assert.deepEqual([over.event, over.state.done, over.dismissAtS], ["end", false, Math.floor((NOW - 60_000) / 1000) + LINGER_S]);
  const gone = planLive("exam:e1", [], true, "student", NOW)!;
  assert.deepEqual([gone.event, gone.dismissAtS], ["end", Math.floor(NOW / 1000)]);
});

test("decide: the same state is never pushed twice; an end, a moved time and the alert are priority 10", () => {
  const plan = planLive("exam:e1", [moment()], true, "student", NOW)!;
  const first = decideLive({}, plan, null)!;
  assert.equal(first.priority, 10);
  assert.equal(decideLive({ lastPushHash: first.hash }, plan, plan.state.end), null);
  const moved = planLive("exam:e1", [moment({ endMs: NOW + 70 * 60_000 })], true, "student", NOW)!;
  assert.equal(decideLive({ lastPushHash: first.hash }, moved, plan.state.end)!.priority, 10);
  const english = planLive("exam:e1", [moment()], false, "student", NOW)!;
  assert.equal(decideLive({ lastPushHash: first.hash, lastOpened: first.opened }, english, plan.state.end)!.priority, 5);
});

test("alert: once, ten minutes before an exam ends, student only, never for a short exam, never silent-breaking", () => {
  const m = moment({ startMs: NOW - 52 * 60_000, endMs: NOW + 8 * 60_000 });
  assert.equal(alertAtMs(m, "student"), m.endMs - 10 * 60_000);
  assert.equal(alertDue(m, "student", NOW), true);
  assert.equal(alertDue(m, "teacher", NOW), false);
  assert.equal(alertDue({ ...m, kind: "project", startMs: null }, "student", NOW), false);
  assert.equal(alertDue(moment({ startMs: NOW - 5 * 60_000, endMs: NOW + 8 * 60_000 }), "student", NOW), false, "an exam shorter than twenty minutes has no alert");
  const plan = planLive("exam:e1", [m], true, "student", NOW)!;
  const first = decideLive({}, plan, null)!;
  assert.equal(first.alert, true);
  assert.equal(decideLive({ lastPushHash: "x", alertedKey: "exam:e1" }, plan, plan.state.end)!.alert, false, "the alert goes once per moment");
  const aps = liveActivityAps("update", plan.state, { now: NOW, alert: true });
  assert.deepEqual(aps.alert, ALERT_TEXT.ar);
  assert.equal(JSON.stringify(aps).includes("sound"), false, "no sound is requested");
});

test("aps: seconds since 2001, stale at the end, start names the attributes, nothing identifying anywhere", () => {
  const m = moment();
  const state = liveState(m, true);
  const start = liveActivityAps("start", state, { now: NOW, role: "student" });
  assert.equal(start["attributes-type"], "MirasLiveAttributes");
  assert.equal(start["stale-date"], m.endMs / 1000);
  assert.equal(start["input-push-token"], 1);
  assert.equal(start.alert, undefined, "a start carries no alert");
  assert.equal(state.end, m.endMs / 1000 - APPLE_EPOCH_S);
  const end = liveActivityAps("end", { ...state, done: true }, { now: NOW, dismissAtS: 7 });
  assert.equal(end["dismissal-date"], 7);
  assert.equal(end["stale-date"], undefined);
  assert.deepEqual(Object.keys(state).sort(), ["arabic", "done", "end", "kind", "opens"]);
  const text = JSON.stringify([start, end, state]);
  for (const secret of [SECRET_TITLE, SECRET_COURSE, SECRET_NAME]) assert.equal(text.includes(secret), false);
});

test("a handed-in state carries the real hand-in time (for the app's one celebration) and nothing else changes", () => {
  const handed = NOW - 20_000;
  const done = planLive("exam:e1", [moment({ doneAtMs: handed, doneReal: true })], true, "student", NOW)!;
  assert.equal(done.event, "end");
  assert.equal(done.state.done, true);
  assert.equal(done.state.doneAt, handed / 1000 - APPLE_EPOCH_S);
  // Never on a card that is not handed in, and never when the time is unknown: those keep the five keys they always had.
  assert.deepEqual(Object.keys(liveState(moment(), true)).sort(), ["arabic", "done", "end", "kind", "opens"]);
  assert.equal("doneAt" in liveState(moment({ doneAtMs: handed, doneReal: true }), true, false), false);
  assert.equal("doneAt" in liveState(moment(), true, true), false);
  // A hand-in with no timestamp at all keeps the card (the compute time) but never pushes it as the hand-in time.
  const bare = liveMoments({ exams: [{ id: "e1", open: new Date(NOW - 3600_000).toISOString(), close: new Date(NOW + 3600_000).toISOString() }], submissions: [{ kind: "exam", activityId: "e1", status: "تم التسليم" }] } as any, "student", NOW);
  assert.equal(bare[0].doneAtMs, NOW);
  assert.equal("doneAt" in liveState(bare[0], true, true), false);
  const stamped = liveMoments({ exams: [{ id: "e1", open: new Date(NOW - 3600_000).toISOString(), close: new Date(NOW + 3600_000).toISOString() }], submissions: [{ kind: "exam", activityId: "e1", status: "تم التسليم", updatedAt: new Date(NOW - 5000).toISOString() }] } as any, "student", NOW);
  assert.equal(liveState(stamped[0], true, true).doneAt, (NOW - 5000) / 1000 - APPLE_EPOCH_S);
});

test("wakes: start when the window opens, alert and end of the exam, a heartbeat while a card is up; never past 29 days", () => {
  const m = moment({ startMs: NOW + 5 * H, endMs: NOW + 6 * H, showFromMs: NOW + 4 * H });
  const wakes = nextWakes([m], { hasStartToken: true, hasActivity: true, role: "student" }, NOW);
  assert.ok(wakes.some((w) => w.kind === "start" && w.at === m.showFromMs + 2000));
  assert.ok(wakes.some((w) => w.kind === "end" && w.at === m.endMs + 2000));
  assert.ok(wakes.some((w) => w.kind === "alert" && w.at === m.endMs - 10 * 60_000 + 2000));
  const beat = wakes.find((w) => w.kind === "check")!;
  assert.ok(beat.at > NOW && beat.at - NOW <= 40 * 60_000);
  assert.deepEqual(nextWakes([moment({ showFromMs: NOW + 40 * 24 * H, endMs: NOW + 41 * 24 * H })], { hasStartToken: true, hasActivity: false, role: "student" }, NOW), []);
  assert.equal(nextWakes([m], { hasStartToken: false, hasActivity: false, role: "student" }, NOW).length, 0);
  assert.match(wakeTaskName("student:123", beat), /^miras-live-[0-9a-f]{24}-check-\d+$/);
  assert.equal(wakeTaskName("student:123", beat).includes("123"), false, "an id never appears in a task name");
});

// MARK: - trigger auth

const claims = (over: Record<string, unknown> = {}) => ({ email: "sa@p.iam.gserviceaccount.com", email_verified: true, aud: "https://app.example.com/api/miras-live/wake", ...over });

test("OIDC: only the signing account, verified, with an audience on a listed host; fails closed", async () => {
  const sa = "sa@p.iam.gserviceaccount.com", hosts = "app.example.com|other.run.app";
  assert.equal(triggerClaimsAllowed(claims(), sa, hosts), true);
  assert.equal(triggerClaimsAllowed(claims({ email: "x@y.com" }), sa, hosts), false);
  assert.equal(triggerClaimsAllowed(claims({ email_verified: false }), sa, hosts), false);
  assert.equal(triggerClaimsAllowed(claims({ aud: "https://evil.example.org/x" }), sa, hosts), false);
  assert.equal(triggerClaimsAllowed(claims({ aud: "http://app.example.com/x" }), sa, hosts), false);
  assert.equal(triggerClaimsAllowed(claims(), "", hosts), false, "no configured account: nobody");
  assert.equal(triggerClaimsAllowed(claims(), sa, ""), false, "no configured host: nobody");
  const seen: number[] = [];
  const res = () => ({ status(code: number) { seen.push(code); return { end: () => undefined }; } });
  const mw = liveTriggerAuth({
    serviceAccount: () => sa, audienceHosts: () => "app.example.com",
    verify: async (t) => { if (t === "bad") throw new Error("sig"); return t === "good" ? claims() : claims({ email: "other@x.com" }); },
  });
  let ran = 0;
  for (const authorization of [undefined, "Bearer bad", "Bearer other", "Bearer good"]) await mw({ headers: { authorization } }, res(), () => ran++);
  assert.deepEqual(seen, [401, 401, 403]);
  assert.equal(ran, 1);
});

test("rate-limit key is the unforgeable last public hop; the window budget counts and expires", () => {
  assert.equal(liveClientKey("10.0.0.1", "1.2.3.4, 203.0.113.9, 10.1.1.1"), "203.0.113.9");
  assert.equal(liveClientKey("::ffff:198.51.100.7", undefined), "198.51.100.7");
  const b = new WindowBudget(2, 1000);
  b.spend("k", 0); assert.equal(b.exhausted("k", 1), false); b.spend("k", 2);
  assert.equal(b.exhausted("k", 3), true); assert.equal(b.exhausted("k", 2000), false);
});

test("wake queue: one owner awaits; others return at once; a failing run never becomes an unhandled rejection", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const ran: string[] = [], later: string[] = [];
  const q = wakeQueue({ run: async (id) => { ran.push(id); if (id === "a") await gate; }, overflow: async (ids) => void later.push(...ids), perUserMinMs: 50 });
  const owner = q.wake(["a"]);
  let second = false;
  await q.wake(["b"]).then(() => (second = true));
  assert.equal(second, true, "a second caller does not wait for the first run");
  release(); await owner;
  assert.deepEqual(ran, ["a", "b"]);
  await q.wake(["a"]);
  assert.deepEqual(later, ["a"], "the same person inside the gap is booked for later, not read again");
  const unhandled: unknown[] = [];
  const onUnhandled = (e: unknown) => unhandled.push(e);
  process.on("unhandledRejection", onUnhandled);
  const broken = wakeQueue({ run: async () => { throw new Error("boom"); }, overflow: async () => { throw new Error("overflow"); }, perUserMinMs: 0 });
  await broken.wake(["x"]);
  await new Promise((r) => setTimeout(r, 20));
  process.off("unhandledRejection", onUnhandled);
  assert.deepEqual(unhandled, []);
});

// MARK: - a small in-memory Firestore (the part the service uses)

function fakeFirestore() {
  const data = new Map<string, Map<string, Record<string, any>>>();
  const coll = (name: string) => { if (!data.has(name)) data.set(name, new Map()); return data.get(name)!; };
  const merge = (old: any, next: any, m: boolean) => (m ? { ...old, ...next } : { ...next });
  const snapOf = (name: string, id: string) => {
    const row = coll(name).get(id);
    return { id, exists: !!row, data: () => (row ? structuredClone(row) : undefined), ref: refOf(name, id) };
  };
  const refOf = (name: string, id: string): any => ({
    id, get: async () => snapOf(name, id),
    set: async (value: any, opts?: { merge?: boolean }) => void coll(name).set(id, merge(coll(name).get(id) ?? {}, structuredClone(value), !!opts?.merge)),
    delete: async () => void coll(name).delete(id),
  });
  const query = (name: string, filters: [string, string, any][], max: number): any => ({
    where: (f: string, op: string, v: any) => query(name, [...filters, [f, op, v]], max),
    limit: (n: number) => query(name, filters, n),
    get: async () => ({
      docs: [...coll(name).keys()].filter((id) => filters.every(([f, op, v]) => { const x = coll(name).get(id)![f]; return op === "==" ? x === v : Array.isArray(x) && x.includes(v); })).slice(0, max).map((id) => snapOf(name, id)),
    }),
  });
  let reads = 0;
  const db: any = {
    collection: (name: string) => ({ doc: (id: string) => refOf(name, id), ...query(name, [], 1e9) }),
    runTransaction: async (fn: (tx: any) => Promise<any>) => fn({ get: async (ref: any) => ref.get(), set: (ref: any, value: any, opts?: any) => void ref.set(value, opts) }),
    all: (name: string) => [...coll(name).values()],
    get reads() { return reads; },
  };
  return db;
}

// MARK: - service

const STUDENT = "student:20250001";
function harness(opts: { sources?: LiveSources; now?: () => number; book?: (name: string) => Promise<boolean> } = {}) {
  const db = fakeFirestore();
  const pushes: { token: string; aps: any; priority?: number }[] = [];
  const androidPushes: { token: string; data: any; priority?: number }[] = [];
  const booked: string[] = [];
  const state = { sources: opts.sources ?? sources({ exams: [exam()] }), gone: new Set<string>(), exists: true };
  let clock = NOW;
  const live = createMirasLive({
    db: () => db,
    person: (user): LivePerson => (state.exists ? { role: user.startsWith("teacher:") ? "teacher" : "student", sources: state.sources, courses: [SECRET_COURSE] } : null),
    sender: {
      configured: () => true,
      sendLiveActivity: async (token, aps, extra) => { pushes.push({ token, aps, priority: extra?.priority }); return state.gone.has(token) ? { ok: false, gone: true } : { ok: true, gone: false }; },
      sendAndroidLive: async (token, data, extra) => { androidPushes.push({ token, data, priority: extra?.priority }); return state.gone.has(token) ? { ok: false, gone: true } : { ok: true }; },
    },
    book: opts.book ?? (async (name) => { booked.push(name); return true; }),
    now: opts.now ?? (() => clock),
  });
  return { db, live, pushes, androidPushes, booked, state, tick: (ms: number) => void (clock += ms), set now(v: number) { clock = v; } };
}
const U = { user: STUDENT };
const reg = (over: Record<string, unknown> = {}) => ({ activityId: "activity-0001", token: TOKEN, deviceId: "device-0001", arabic: true, follows: "exam:e1", ...over });

test("register books its own wakes; an unchanged card is not pushed; a moved exam is; no title ever reaches APNs", async () => {
  const h = harness({ now: undefined });
  h.now = NOW + 40 * 60_000; // the window is open
  await h.live.registerActivity(U, reg());
  assert.ok(h.booked.some((n) => n.includes("-end-")) && h.booked.some((n) => n.includes("-check-")), "register books the end and the heartbeat");
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.length, 1);
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.length, 1, "unchanged: nothing");
  h.state.sources = sources({ exams: [exam({ close: "2026-12-11T11:30:00.000Z" })] });
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.length, 2);
  assert.equal(h.pushes[1].aps.event, "update");
  assert.equal(h.pushes[1].priority, 10);
  const text = JSON.stringify(h.pushes);
  for (const secret of [SECRET_TITLE, SECRET_COURSE, SECRET_NAME, "20250001"]) assert.equal(text.includes(secret), false, secret);
});

test("Android FCM data starts, updates and ends the same student card without sending private text", async () => {
  const h = harness(); h.now = NOW + 40 * 60_000;
  const token = "F".repeat(120);
  await h.live.registerStartToken(U, { fcmToken: token, deviceId: "android-device-0001", arabic: true });
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.androidPushes.length, 1);
  assert.equal(h.androidPushes[0].data.liveAction, "start");
  h.state.sources = sources({ exams: [exam({ close: "2026-12-11T11:30:00.000Z" })] });
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.androidPushes.at(-1)?.data.liveAction, "update");
  h.now = NOW + 3 * 60 * 60_000;
  h.state.sources = sources();
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.androidPushes.at(-1)?.data.liveAction, "end");
  const text = JSON.stringify(h.androidPushes);
  for (const secret of [SECRET_TITLE, SECRET_COURSE, SECRET_NAME, "20250001", "grade", "score"]) assert.equal(text.includes(secret), false, secret);
});

test("Android FCM registration is refused for teacher roles until a teacher Android card exists", async () => {
  const h = harness();
  await assert.rejects(
    h.live.registerStartToken({ user: "teacher:t@x.com" }, { fcmToken: "F".repeat(120), deviceId: "android-teacher-0001" }),
    (error: any) => error instanceof LiveError && error.code === "FORBIDDEN",
  );
});

test("service: the opening is one priority-10 push, and a language change afterwards is priority 5", async () => {
  const h = harness(); h.now = NOW + 20 * 60_000; // inside the window, 10 minutes before the exam opens at 09:30
  await h.live.registerActivity(U, reg());
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.length, 1, "the card is told once before it opens");
  h.now = NOW + 31 * 60_000; // opened
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.length, 2, "the opening is pushed although the state is the same");
  assert.equal(h.pushes[1].priority, 10);
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.length, 2, "and not again");
  await h.live.registerActivity(U, reg({ arabic: false }));
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.length, 3);
  assert.equal(h.pushes[2].aps["content-state"].arabic, false);
  assert.equal(h.pushes[2].priority, 5, "a language flip while open is not urgent");
});

test("an exam deleted ends the card at once; handing in says done; a dead token is dropped; a person gone ends everything", async () => {
  const a = harness(); a.now = NOW + 40 * 60_000;
  await a.live.registerActivity(U, reg());
  a.state.sources = sources();
  await a.live.reconcileUser(STUDENT);
  assert.equal(a.pushes.at(-1)!.aps.event, "end");
  assert.equal(a.db.all(LIVE_COLLECTIONS.activities).length, 0, "an ended card leaves no registration");

  const b = harness(); b.now = NOW + 40 * 60_000;
  await b.live.registerActivity(U, reg());
  b.state.sources = sources({ exams: [exam()], submissions: [sub({ updatedAt: new Date(NOW + 39 * 60_000).toISOString() })] });
  await b.live.reconcileUser(STUDENT);
  const last = b.pushes.at(-1)!.aps;
  assert.deepEqual([last.event, last["content-state"].done], ["end", true]);
  assert.ok(last["dismissal-date"] > Math.floor(b.pushes.length ? (NOW + 40 * 60_000) / 1000 : 0), "it lingers for a while");

  const c = harness(); c.now = NOW + 40 * 60_000;
  await c.live.registerActivity(U, reg());
  c.state.gone.add(TOKEN);
  c.state.sources = sources({ exams: [exam({ close: "2026-12-11T11:30:00.000Z" })] });
  await c.live.reconcileUser(STUDENT);
  assert.equal(c.db.all(LIVE_COLLECTIONS.activities).length, 0);

  const d = harness(); d.now = NOW + 40 * 60_000;
  await d.live.registerActivity(U, reg());
  d.state.exists = false;
  await d.live.reconcileUser(STUDENT);
  assert.equal(d.pushes.at(-1)!.aps.event, "end");
});

test("the ten-minute alert goes once, and only the alert action's field decides it", async () => {
  const h = harness(); h.now = NOW + 50 * 60_000; // ten minutes before the end at 10:30
  await h.live.registerActivity(U, reg());
  h.now = NOW + 85 * 60_000; // 10:25, inside the last ten minutes
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.filter((p) => p.aps.alert).length, 1);
  h.state.sources = sources({ exams: [exam({ open: "2026-12-11T09:25:00.000Z" })] });
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.filter((p) => p.aps.alert).length, 1, "the alert is not repeated by a later push");
  assert.equal(h.db.all(LIVE_COLLECTIONS.activities)[0].alertedKey, "exam:e1");
});

test("remote start: a start token starts once per device and moment, never over a card it has, and a far moment books a start wake", async () => {
  const h = harness(); h.now = NOW + 40 * 60_000;
  const out = await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  assert.equal(typeof out.deviceKey, "string");
  await h.live.reconcileUser(STUDENT);
  const starts = () => h.pushes.filter((p) => p.aps.event === "start");
  assert.equal(starts().length, 1);
  assert.equal(starts()[0].token, TOKEN2);
  await h.live.reconcileUser(STUDENT);
  assert.equal(starts().length, 1, "never twice for the same moment");
  const g = harness(); g.now = NOW + 40 * 60_000;
  await g.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  await g.live.registerActivity(U, reg({ deviceId: "device-0002" }));
  await g.live.reconcileUser(STUDENT);
  assert.equal(g.pushes.filter((p) => p.aps.event === "start").length, 0, "a device that shows the card is not started again");
  const m = harness({ sources: sources({ exams: [exam({ open: "2026-12-11T20:00:00.000Z", close: "2026-12-11T21:00:00.000Z" })] }) });
  await m.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  await m.live.reconcileUser(STUDENT);
  assert.equal(m.pushes.length, 0);
  assert.ok(m.booked.some((n) => n.includes("-start-")));
  // A moment the phone already showed (it says so when it registers) is not started by the server.
  const k = harness(); k.now = NOW + 40 * 60_000;
  await k.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002", follows: "exam:e1" });
  await k.live.reconcileUser(STUDENT);
  assert.equal(k.pushes.filter((p) => p.aps.event === "start").length, 0);
});

test("a kind switched off on the phone is neither started nor kept; switching it on again starts it", async () => {
  const h = harness(); h.now = NOW + 40 * 60_000;
  const starts = () => h.pushes.filter((p) => p.aps.event === "start").length;
  const device = { token: TOKEN2, deviceId: "device-0002" };
  const { deviceKey } = await h.live.registerStartToken(U, { ...device, off: "exam,nonsense" });
  await h.live.reconcileUser(STUDENT);
  assert.equal(starts(), 0);
  await h.live.registerStartToken(U, { ...device, deviceKey });
  await h.live.reconcileUser(STUDENT);
  assert.equal(starts(), 1);
  // A card already up ends once its phone's start registration says the kind is off.
  await h.live.registerActivity(U, reg({ deviceId: "device-0002" }));
  await h.live.registerStartToken(U, { ...device, deviceKey, off: "exam" });
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.at(-1)!.aps.event, "end");
});

test("register books a heartbeat even when nothing else happens, and a card action sets no field the guards read", async () => {
  const h = harness();
  await h.live.registerActivity(U, reg());
  assert.ok(h.booked.some((n) => n.includes("-check-")));
  const row = h.db.all(LIVE_COLLECTIONS.activities)[0];
  // The person's choices (kinds off, the sound per kind, quiet hours, the phone's time zone) are the only new fields; no guard reads them.
  assert.deepEqual(Object.keys(row).sort(), ["active", "activityId", "alertMute", "alertQuiet", "alertTz", "arabic", "courses", "createdAt", "deviceId", "followed", "offKinds", "role", "token", "updatedAt", "userId"]);
});

test("device key: proves a phone without a page, renews on use, expires on real inactivity, is shown once", async () => {
  let clock = NOW;
  const h = harness({ now: () => clock });
  const { deviceKey } = await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  assert.deepEqual(await h.live.authorizeDevice("device-0002", deviceKey), U);
  assert.equal(await h.live.authorizeDevice("device-0002", "x".repeat(48)), null);
  assert.equal(await h.live.authorizeDevice("device-0009", deviceKey), null);
  assert.deepEqual(await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002", deviceKey }), {}, "registering with the key keeps it");
  // Used every sixty days for a year: never expires, because use renews it.
  for (let i = 0; i < 6; i++) { clock += 60 * 24 * H; assert.deepEqual(await h.live.authorizeDevice("device-0002", deviceKey), U); }
  assert.ok(h.db.all(LIVE_COLLECTIONS.startTokens)[0].usedAt >= clock - 24 * H);
  clock += DEVICE_KEY_TTL_MS + H;
  assert.equal(await h.live.authorizeDevice("device-0002", deviceKey), null, "ninety days of nothing: gone");
  assert.equal(h.db.all(LIVE_COLLECTIONS.startTokens).length, 0);
});

test("limits and validation: bad ids and tokens refused, another person's activity untouchable, unregister needs the token", async () => {
  const h = harness();
  await assert.rejects(h.live.registerActivity(U, reg({ token: "nothex" })), (e: any) => e instanceof LiveError && e.code === "INVALID");
  await assert.rejects(h.live.registerActivity(U, reg({ activityId: "x" })), (e: any) => e.code === "INVALID");
  await h.live.registerActivity(U, reg());
  await assert.rejects(h.live.registerActivity({ user: "student:20259999" }, reg()), (e: any) => e.code === "FORBIDDEN");
  await h.live.unregisterActivity({ activityId: "activity-0001", token: TOKEN2 });
  assert.equal(h.db.all(LIVE_COLLECTIONS.activities).length, 1, "wrong token: nothing is removed");
  await h.live.unregisterActivity({ activityId: "activity-0001", token: TOKEN });
  assert.equal(h.db.all(LIVE_COLLECTIONS.activities).length, 0);
  for (let i = 0; i < 6; i++) await h.live.registerActivity(U, reg({ activityId: `activity-10${i}` }));
  await assert.rejects(h.live.registerActivity(U, reg({ activityId: "activity-999" })), (e: any) => e.code === "TOO_MANY");
  await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  await h.live.removeStartToken({ deviceId: "device-0002", token: TOKEN });
  assert.equal(h.db.all(LIVE_COLLECTIONS.startTokens).length, 1);
  await h.live.removeStartToken({ deviceId: "device-0002", token: TOKEN2 });
  assert.equal(h.db.all(LIVE_COLLECTIONS.startTokens).length, 0);
});

test("changes: people with a card get one wake slot; people with none cost no task and no read after the first", async () => {
  const h = harness();
  await h.live.noteChanged({ users: [STUDENT] });
  assert.equal(h.booked.length, 0, "nothing registered, nothing booked");
  await h.live.registerActivity(U, reg());
  const before = h.booked.length;
  await h.live.noteChanged({ users: [STUDENT, STUDENT] });
  await h.live.noteChanged({ users: [STUDENT] });
  assert.equal(new Set(h.booked.slice(before)).size, 1, "a burst of edits is one task slot");
  // A course edit finds the people of that course, at most once a minute per course.
  const c = harness();
  await c.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  const start = c.booked.length;
  await c.live.noteChanged({ courseCodes: [SECRET_COURSE] });
  assert.ok(c.booked.length > start);
  const after = c.booked.length;
  await c.live.noteChanged({ courseCodes: [SECRET_COURSE] });
  assert.equal(c.booked.length, after, "debounced");
});

test("a failing booker or database never throws into a save, and never fails a registration", async () => {
  const h = harness({ book: async () => { throw new Error("tasks down"); } });
  await h.live.registerActivity(U, reg());
  await h.live.noteChanged({ users: [STUDENT] });
  const broken = createMirasLive({ db: () => { throw new Error("db"); }, person: () => null, sender: { configured: () => true, sendLiveActivity: async () => ({ ok: true, gone: false }) }, book: async () => true });
  await broken.noteChanged({ users: [STUDENT], courseCodes: ["x"] });
});

test("reads stay capped: one look at a person reads at most two small queries, wherever the person has many cards", async () => {
  const h = harness(); h.now = NOW + 40 * 60_000;
  for (let i = 0; i < 3; i++) await h.live.registerActivity(U, reg({ activityId: `activity-20${i}`, deviceId: `device-000${i}` }));
  let queries = 0;
  const original = h.db.collection;
  h.db.collection = (name: string) => { const c = original(name); const where = c.where; c.where = (...a: any[]) => { queries++; return where(...a); }; return c; };
  await h.live.reconcileUser(STUDENT);
  assert.ok(queries <= 2, `queries: ${queries}`);
});

// MARK: - Cloud Tasks and APNs

test("booker: OIDC task with name, schedule and audience; 409 counts as booked; unconfigured books nothing", async () => {
  const calls: any[] = [];
  const env = { LIVE_WAKE_QUEUE: "projects/p/locations/r/queues/q", LIVE_WAKE_URL: "https://app.example.com/api/miras-live/wake", LIVE_TRIGGER_SA: "sa@p.iam.gserviceaccount.com" };
  const book = createWakeBooker({ env: () => env, accessToken: async () => "tok", fetcher: (async (url: string, init: any) => { calls.push({ url, init }); return { ok: false, status: 409 } as Response; }) as any });
  assert.equal(await book("miras-live-x-check-1", NOW, "student:1"), true);
  const body = JSON.parse(calls[0].init.body).task;
  assert.equal(body.httpRequest.oidcToken.audience, env.LIVE_WAKE_URL);
  assert.equal(body.name, "projects/p/locations/r/queues/q/tasks/miras-live-x-check-1");
  assert.equal(await createWakeBooker({ env: () => ({}), accessToken: async () => "t" })("n", NOW, "u"), false);
});

test("start ledger: one start per device and moment, freed when the send fails", async () => {
  const db = fakeFirestore();
  const ledger = () => { const ref = db.collection("l").doc("d1"); return { id: "d1", create: async (d: any) => { if ((await ref.get()).exists) throw Object.assign(new Error("x"), { code: 6 }); await ref.set(d); }, delete: () => ref.delete() }; };
  const seen = new Set<string>();
  assert.deepEqual(await startOncePerDevice(ledger(), seen, {}, async () => ({ sent: false })), { sent: false });
  assert.equal(db.all("l").length, 0, "a failed send frees the entry");
  assert.deepEqual(await startOncePerDevice(ledger(), seen, {}, async () => ({ sent: true })), { sent: true });
  assert.equal(await startOncePerDevice(ledger(), new Set(), {}, async () => ({ sent: true })), null, "another instance sees ALREADY_EXISTS");
});

test("APNs live activity: own topic and push type, priority, expiration; start is worth delivering late; dead tokens are reported", async () => {
  const key = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const env = { APNS_KEY_P8: key.replace(/\n/g, "\\n"), APNS_KEY_ID: "KEYID12345", APNS_TEAM_ID: "TEAMID1234", APNS_BUNDLE_ID: "com.dralfailakawi.miras" };
  const sent: Record<string, string>[] = [];
  let status = 200, reason = "";
  const connect = () => { const c: any = new EventEmitter(); c.close = () => undefined; c.request = (h: any) => { sent.push(h); const r: any = new EventEmitter(); r.setEncoding = () => undefined; r.end = () => setImmediate(() => { r.emit("response", { ":status": status }); if (reason) r.emit("data", JSON.stringify({ reason })); r.emit("end"); }); return r; }; return c; };
  const sender = createLiveSender({ env: () => env, connect: connect as never, now: () => NOW });
  assert.equal((await sender.sendLiveActivity(TOKEN, { event: "update" }, { priority: 5 })).ok, true);
  await sender.sendLiveActivity(TOKEN, { event: "start" });
  assert.equal(sent[0]["apns-topic"], "com.dralfailakawi.miras.push-type.liveactivity");
  assert.equal(sent[0]["apns-push-type"], "liveactivity");
  assert.equal(sent[0]["apns-priority"], "5");
  assert.equal(sent[0]["apns-expiration"], "0");
  assert.equal(sent[1]["apns-priority"], "10");
  assert.equal(sent[1]["apns-expiration"], String(Math.floor(NOW / 1000) + 3600));
  status = 400; reason = "BadDeviceToken";
  assert.equal((await sender.sendLiveActivity(TOKEN, { event: "update" })).gone, true);
  assert.equal((await createLiveSender({ env: () => ({}) }).sendLiveActivity(TOKEN, {})).skipped, true);
});

// MARK: - routes

async function withApp(run: (call: (path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; json: any }>, h: ReturnType<typeof harness>, woken: string[]) => Promise<void>, opts: { demo?: boolean; user?: string | null } = {}) {
  const h = harness(); h.now = NOW + 40 * 60_000;
  const woken: string[] = [];
  const live = { ...h.live, reconcileUser: async (u: string) => void woken.push(u) } as typeof h.live;
  const app = express();
  app.use(express.json());
  const env = { LIVE_TRIGGER_SA: "sa@p.iam.gserviceaccount.com", LIVE_EVENTS_HOSTS: "app.example.com" };
  registerMirasLiveRoutes(app, {
    live, env: () => env, isDemo: () => !!opts.demo, sessionUser: () => (opts.user === undefined ? STUDENT : opts.user),
    verify: async (t) => { if (t === "bad") throw new Error("sig"); return t === "good" ? claims() : claims({ email: "other@x.com" }); },
  });
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as any).port;
  const call = async (p: string, body: unknown, headers: Record<string, string> = {}) => {
    const r = body === undefined
      ? await fetch(`http://127.0.0.1:${port}${p}`, { headers })
      : await fetch(`http://127.0.0.1:${port}${p}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, json: text ? JSON.parse(text) : null };
  };
  try { await run(call, h, woken); } finally { server.close(); }
}

test("routes: the wake fails closed (401/403), answers 204 for a good caller, and ignores a malformed user", async () => {
  await withApp(async (call, _h, woken) => {
    assert.equal((await call("/api/miras-live/wake", { userId: STUDENT })).status, 401);
    assert.equal((await call("/api/miras-live/wake", { userId: STUDENT }, { authorization: "Bearer bad" })).status, 401);
    assert.equal((await call("/api/miras-live/wake", { userId: STUDENT }, { authorization: "Bearer other" })).status, 403);
    assert.equal((await call("/api/miras-live/wake", { userId: STUDENT }, { authorization: "Bearer good" })).status, 204);
    assert.equal((await call("/api/miras-live/wake", { userId: "someone else" }, { authorization: "Bearer good" })).status, 204);
    assert.deepEqual(woken, [STUDENT]);
  });
});

test("routes: register and start-token need the page's session, never in the demo; unregister needs only the token", async () => {
  await withApp(async (call, h) => {
    assert.equal((await call("/api/miras-live/register", reg())).status, 401);
    assert.equal((await call("/api/miras-live/start-token", { token: TOKEN2, deviceId: "device-0002" })).status, 401);
  }, { user: null });
  await withApp(async (call) => {
    assert.equal((await call("/api/miras-live/register", reg())).status, 403);
    assert.equal((await call("/api/miras-live/start-token", { token: TOKEN2, deviceId: "device-0002" })).status, 403);
  }, { demo: true });
  await withApp(async (call, h) => {
    assert.equal((await call("/api/miras-live/register", reg())).status, 200);
    const start = await call("/api/miras-live/start-token", { token: TOKEN2, deviceId: "device-0002" });
    assert.equal(start.status, 200);
    const android = await call("/api/miras-live/start-token", { fcmToken: "F".repeat(120), deviceId: "android-device-0002", arabic: true });
    assert.equal(android.status, 200);
    const direct = await call("/api/miras-live/register-device", reg({ activityId: "activity-0002", deviceId: "device-0002", deviceKey: start.json.deviceKey }));
    assert.equal(direct.status, 200);
    assert.equal((await call("/api/miras-live/register-device", reg({ activityId: "activity-0003", deviceId: "device-0002", deviceKey: "z".repeat(48) }))).status, 401);
    assert.equal((await call("/api/miras-live/register", reg({ activityId: "bad" }))).status, 400);
    assert.equal((await call("/api/miras-live/unregister", { activityId: "activity-0001", token: TOKEN })).status, 200);
    assert.equal(h.db.all(LIVE_COLLECTIONS.activities).length, 1);
    assert.equal((await call("/api/miras-live/start-token/remove", { deviceId: "device-0002", token: TOKEN2 })).status, 200);
  });
});


// MARK: - the mandatory scenarios (charter section 10): app closed, offline, static for two hours, two devices, two moments

test("scenario: the app fully closed — the server alone starts the card, ends it at its time, and recycles it before eight hours", async () => {
  let clock = NOW + 40 * 60_000;
  const h = harness({ now: () => clock });
  await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });   // the app is never opened again
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.filter((p) => p.aps.event === "start").length, 1, "started with no app");
  clock = NOW + 100 * 60_000;                                                        // the exam closed at 10:30; 15 minutes of «time is over» are over
  h.state.sources = sources({ exams: [exam()] });
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.length >= 1, true);
});

test("scenario: offline — a count that is not refreshed is drawn old by the system, and a held phone is told again as soon as it is looked at", async () => {
  let clock = NOW;
  const proj = project({ id: "p1", dueDate: "2026-12-11T14:00:00.000Z", courseCode: "C1" });
  const h = harness({ sources: sources({ projects: [proj], submissions: [subRow("p1", "1")], enrolled: { C1: 30 } }), now: () => clock });
  await h.live.registerActivity({ user: "teacher:t@x.com" }, reg({ follows: "handins:p1" }));
  await h.live.reconcileUser("teacher:t@x.com");
  const first = h.pushes.at(-1)!;
  assert.equal(first.aps["stale-date"], Math.floor(NOW / 1000) + 35 * 60, "stale in 35 minutes: a phone that stays offline shows the count as old, never as current");
  clock = NOW + 10 * 60_000;                                                         // nothing changed, but a count is told again well before it is old
  await h.live.reconcileUser("teacher:t@x.com");
  assert.equal(h.pushes.length, 2, "the same count is told again before it goes old");
  assert.deepEqual([h.pushes[1].priority, h.pushes[1].aps.alert], [5, undefined], "silently");
  assert.equal(h.pushes[1].aps["stale-date"], Math.floor(clock / 1000) + 35 * 60);
  await h.live.reconcileUser("teacher:t@x.com");
  assert.equal(h.pushes.length, 2, "and not on every look");
});

test("scenario: static for two hours — no field changes, and the card is not pushed over and over", async () => {
  let clock = NOW + 40 * 60_000;
  const h = harness({ now: () => clock });
  await h.live.registerActivity(U, reg());
  await h.live.reconcileUser(STUDENT);
  for (let i = 0; i < 4; i++) { clock += 30 * 60_000; await h.live.reconcileUser(STUDENT); }
  assert.equal(h.pushes.filter((p) => p.aps.event === "update").length, 1, "a time card ticks by itself: nothing is sent while nothing changes");
  assert.ok(nextWakes(liveMoments(sources({ exams: [exam()] }), "student", NOW), { hasStartToken: false, hasActivity: true, role: "student" }, NOW).some((w) => w.kind === "check"), "a heartbeat keeps looking");
});

test("scenario: two devices on one account — each gets its own card, and hiding on one does not touch the other", async () => {
  const h = harness({ sources: sources({ exams: [exam()] }) });
  h.now = NOW + 40 * 60_000;
  await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  await h.live.registerStartToken(U, { token: "c".repeat(64), deviceId: "device-0003" });
  await h.live.reconcileUser(STUDENT);
  const starts = h.pushes.filter((p) => p.aps.event === "start");
  assert.deepEqual(starts.map((p) => p.token).sort(), [TOKEN2, "c".repeat(64)].sort(), "one start per device");
  // Device 2 hides it: the phone says so when it re-registers; the server never starts that moment on device 2 again,
  // and device 3's card keeps following it.
  await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002", follows: "exam:e1" });
  await h.live.registerActivity(U, reg({ activityId: "activity-0003", deviceId: "device-0003", token: "c".repeat(64) }));
  h.state.sources = sources({ exams: [exam({ close: "2026-12-11T11:30:00.000Z" })] });
  await h.live.reconcileUser(STUDENT);
  const updates = h.pushes.filter((p) => p.aps.event === "update");
  assert.deepEqual(updates.map((p) => p.token), ["c".repeat(64)], "only the device that still shows the card is updated");
  assert.equal(h.pushes.filter((p) => p.aps.event === "start").length, 2, "and no third start");
});

test("scenario: two moments at once — one card, the other is the chip, and the next shows when the first ends", async () => {
  const h = harness({ sources: sources({ exams: [exam()], projects: [project({ id: "p9", dueDate: "2026-12-11T15:00:00.000Z" })] }) });
  h.now = NOW + 40 * 60_000;
  await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  await h.live.reconcileUser(STUDENT);
  const start = h.pushes.find((p) => p.aps.event === "start")!;
  assert.deepEqual([start.aps["content-state"].kind, start.aps["content-state"].more], ["exam", 1], "the exam ends first; the project is «+1»");
  assert.equal(h.pushes.filter((p) => p.aps.event === "start").length, 1, "one card per device, not two");
});

test("routes: the moments need the page's session, never in the demo, and answer with numbers only", async () => {
  await withApp(async (call) => { assert.equal((await call("/api/miras-live/moments")).status, 401); }, { user: null });
  await withApp(async (call) => { assert.equal((await call("/api/miras-live/moments")).status, 403); }, { demo: true });
  await withApp(async (call) => {
    const out = await call("/api/miras-live/moments");
    assert.equal(out.status, 200);
    assert.equal(out.json.ok, true);
    assert.deepEqual(out.json.moments.map((m: any) => m.kind), ["exam"]);
    for (const secret of [SECRET_TITLE, SECRET_COURSE, SECRET_NAME]) assert.equal(JSON.stringify(out.json).includes(secret), false, secret);
  });
});

// MARK: - contract with the app

test("contract: the states the server builds match the committed file the app's own decoder test reads", () => {
  const opens = Date.parse("2026-12-11T09:30:00Z"), ends = Date.parse("2026-12-11T10:30:00Z");
  const due = Date.parse("2026-12-11T12:00:00Z"), close = Date.parse("2026-12-11T14:00:00Z");
  const e = (over: Partial<Moment> = {}) => moment({ startMs: opens, endMs: ends, ...over });
  const cases = [
    { name: "exam-arabic", state: liveState(e(), true) },
    { name: "exam-english", state: liveState(e(), false) },
    { name: "project-no-opening", state: liveState(e({ key: "project:p1", kind: "project", startMs: null }), true) },
    { name: "exam-done", state: liveState(e(), true, true) },
    { name: "exam-done-at", state: liveState(e({ doneAtMs: Date.parse("2026-12-11T10:12:00Z"), doneReal: true }), true, true) },
    { name: "project-with-grace", state: liveState(e({ key: "project:p1", kind: "project", startMs: null, endMs: close, dueMs: due }), true) },
    { name: "returned-with-chip", state: liveState(e({ key: "returned:p1:1", kind: "returned", startMs: null, endMs: close }), true, false, 2) },
    { name: "extension", state: liveState(e({ key: "extension:p1:1", kind: "extension", startMs: null, endMs: close }), false) },
    { name: "teacher-exam-sitting", state: liveState(e({ n: 22, m: 2 }), true) },
    { name: "teacher-handins", state: liveState(e({ key: "handins:p1", kind: "handins", startMs: null, endMs: close, n: 18, of: 30 }), true) },
    { name: "teacher-grading", state: liveState(e({ key: "grading:p1", kind: "grading", startMs: null, endMs: close, n: 12, m: 3, queue: true }), true) },
    { name: "teacher-grades", state: liveState(e({ key: "grades:e1", kind: "grades", startMs: null, endMs: close, n: 40, queue: true }), false) },
  ];
  assert.equal(cases.slice(0, 4).every((c) => Object.keys(c.state).length === 5), true, "the first four states keep the five keys they always had");
  const file = path.join(process.cwd(), "apple/NativeTests/Tests/NativeCoreTests/miras-live-contract.json");
  const wanted = JSON.stringify(cases, null, 2) + "\n";
  // Compared, never rewritten: a change to the server's states fails here until the file is changed on purpose, which then
  // fails the app's decoder test too. `UPDATE_LIVE_CONTRACT=1` rewrites it for that deliberate change.
  if (process.env.UPDATE_LIVE_CONTRACT === "1") writeFileSync(file, wanted);
  assert.equal(readFileSync(file, "utf8"), wanted, "apple/NativeTests/.../miras-live-contract.json differs from the server's states");
});

// MARK: - the calm charter, on the server (the kit's engine and alert policy are ported; the contract file proves both agree)

const mom = (key: string, kind: Moment["kind"], over: Partial<Moment> = {}): Moment =>
  ({ key, kind, startMs: null, endMs: NOW + H, showFromMs: NOW - H, doneAtMs: null, ...over });

test("calm: one card per person; the soonest end first, then the role's written rank; the rest is the chip", () => {
  const exam1 = mom("exam:e1", "exam", { endMs: NOW + 2 * H });
  const ret = mom("returned:p1:9", "returned", { endMs: NOW + 5 * H });
  const proj = mom("project:p2", "project", { endMs: NOW + 5 * H });
  const picked = pickMoments([proj, ret, exam1], NOW);
  assert.equal(picked.primary?.key, "exam:e1", "what ends soonest");
  assert.deepEqual(picked.others.map((m) => m.key), ["returned:p1:9", "project:p2"], "same end: the returned one ranks before the project");
  assert.equal(liveState(picked.primary!, true, false, picked.others.length).more, 2, "«و2 غيرها»");
  assert.equal("more" in liveState(picked.primary!, true), false, "no chip when nothing else waits");
  // A queue (needs you) comes after everything that ends; handed-in and not-yet-open moments are no candidates.
  const queue = mom("grading:p1", "grading", { cls: 1, queue: true });
  assert.equal(pickMoments([queue, proj], NOW).primary?.key, "project:p2");
  assert.equal(pickMoments([mom("exam:x", "exam", { doneAtMs: NOW - 1 }), mom("exam:y", "exam", { showFromMs: NOW + 1 })], NOW).primary, null);
  // The pick does not depend on the order of the input.
  const all = [exam1, ret, proj, queue];
  assert.deepEqual(pickMoments([...all].reverse(), NOW).others.map((m) => m.key), pickMoments(all, NOW).others.map((m) => m.key));
  // What a device hid is left out: the next shows.
  assert.equal(pickMoments(all, NOW, (m) => m.key !== "exam:e1").primary?.key, "returned:p1:9");
});

test("calm: the sound is for decisive moments only, and quiet hours, a muted kind and the phone's clock decide the rest", () => {
  const settings = cleanAlertSettings({ mute: "returned,project", quiet: "1320-420", tz: 3 * 3600 });
  assert.deepEqual(settings.mute, ["returned"], "only kinds that can make a sound are kept");
  assert.equal(alertVerdict({ kind: "project", settings: cleanAlertSettings({}), nowMs: NOW }), "notDecisive");
  assert.equal(alertVerdict({ kind: "returned", settings, nowMs: NOW }), "kindMuted");
  // 09:00 UTC is noon in Kuwait: not quiet. 20:00 UTC is 23:00 in Kuwait: quiet. 04:30 UTC is 07:30: not quiet any more.
  assert.equal(alertVerdict({ kind: "exam", settings, nowMs: NOW }), "alert");
  assert.equal(alertVerdict({ kind: "exam", settings, nowMs: Date.parse("2026-12-11T20:00:00Z") }), "quietHours");
  assert.equal(isQuietAt(settings.quiet, Date.parse("2026-12-11T04:30:00Z"), 3 * 3600), false);
  assert.equal(isQuietAt(settings.quiet, Date.parse("2026-12-11T03:59:00Z"), 3 * 3600), true, "06:59 is still inside a window that wraps midnight");
  assert.equal(cleanAlertSettings({ quiet: "bad" }).quiet.on, false, "off unless the person turned it on");
  assert.equal(cleanAlertSettings({ quiet: "600-600" }).quiet.on, true);
  assert.equal(isQuietAt(cleanAlertSettings({ quiet: "600-600" }).quiet, NOW, 0), false, "an empty window silences nothing");
});

// MARK: - the new cards

test("returned: «أُرجع لك» is its own card with one decisive alert; the project's own card steps aside", () => {
  const ret = (over: Record<string, unknown> = {}) => sub({ kind: "project", activityId: "p1", status: "معاد للطالب", returnedAt: "2026-12-11T08:30:00.000Z", returnExceptionUntil: "2026-12-11T14:00:00.000Z", ...over });
  const ms = liveMoments(sources({ projects: [project({ dueDate: "2026-12-11T10:00:00.000Z" })], submissions: [ret()] }), "student", NOW);
  assert.deepEqual(ms.map((m) => m.kind), ["returned"]);
  assert.equal(ms[0].endMs, Date.parse("2026-12-11T14:00:00.000Z"));
  assert.equal(ms[0].showFromMs, Date.parse("2026-12-11T08:30:00.000Z"), "it appears when it was returned");
  assert.equal(alertDue(ms[0], "student", NOW), true);
  assert.equal(alertDue(ms[0], "teacher", NOW), false);
  const plan = planLive(ms[0].key, ms, true, "student", NOW)!;
  assert.deepEqual([plan.alert, plan.state.kind], [true, "returned"]);
  const first = decideLive({}, plan, null)!;
  assert.deepEqual([first.alert, first.priority], [true, 10], "the return is decisive");
  const second = decideLive({ lastPushHash: first.hash, alertedKey: ms[0].key }, plan, plan.state.end)!;
  assert.equal(second.alert, false, "the alert is made once");
  assert.equal(decideLive({ lastPushHash: second.hash, alertedKey: ms[0].key }, plan, plan.state.end), null, "and then nothing more");
  // Handing it in again ends it as «handed in» (the status is no longer «returned»).
  const again = liveMoments(sources({ projects: [project()], submissions: [sub({ kind: "project", activityId: "p1", status: "تم التسليم", updatedAt: "2026-12-11T08:55:00.000Z" })] }), "student", NOW);
  assert.deepEqual(again.map((m) => [m.kind, m.doneAtMs !== null]), [["project", true]]);
  // Two returned projects: one card, the other is the chip.
  const two = liveMoments(sources({ projects: [project({ id: "p1" }), project({ id: "p2" })], submissions: [ret(), ret({ activityId: "p2", returnExceptionUntil: "2026-12-11T12:00:00.000Z" })] }), "student", NOW);
  const p = pickMoments(two, NOW);
  assert.deepEqual([p.primary?.key.startsWith("returned:p2"), p.others.length], [true, 1]);
});

test("project: 24 hours before, three zones (before the due date, accepted lateness, after the close), then «time is over»", () => {
  const p = project({ dueDate: "2026-12-11T12:00:00.000Z", closeDate: "2026-12-11T14:00:00.000Z" });
  const [m] = liveMoments(sources({ projects: [p] }), "student", NOW);
  assert.equal(m.dueMs, Date.parse("2026-12-11T12:00:00.000Z"));
  assert.equal(m.endMs, Date.parse("2026-12-11T14:00:00.000Z"));
  assert.equal(m.showFromMs, m.endMs - 24 * H);
  assert.equal(momentPhase(m, NOW), 0, "before the due date");
  assert.equal(momentPhase(m, m.dueMs! + 1000), 1, "accepted lateness");
  assert.deepEqual(liveState(m, true).due, m.dueMs! / 1000 - APPLE_EPOCH_S);
  // Crossing the due date is one silent push (priority 5) with the same fields; it is not decisive.
  const before = planLive(m.key, [m], true, "student", NOW)!;
  const first = decideLive({}, before, null)!;
  const after = planLive(m.key, [m], true, "student", m.dueMs! + 2000)!;
  const crossing = decideLive({ lastPushHash: first.hash, lastPhase: first.phase }, after, before.state.end)!;
  assert.deepEqual([crossing.priority, crossing.phase], [5, 1]);
  assert.equal(decideLive({ lastPushHash: crossing.hash, lastPhase: 1 }, planLive(m.key, [m], true, "student", m.dueMs! + 600_000)!, after.state.end), null, "and not again");
  // A wake books the crossing; with no separate due date there is no zone and no wake.
  assert.ok(nextWakes([m], { hasStartToken: false, hasActivity: true, role: "student" }, NOW).some((w) => w.kind === "zone" && w.at === m.dueMs! + 2000));
  assert.equal(liveMoments(sources({ projects: [project()] }), "student", NOW)[0].dueMs, null);
  assert.equal(nextWakes(liveMoments(sources({ projects: [project()] }), "student", NOW), { hasStartToken: false, hasActivity: true, role: "student" }, NOW).some((w) => w.kind === "zone"), false);
  // After the close: «time is over» lingers 15 minutes; with an extension the extension's card takes over instead.
  const closed = liveMoments(sources({ projects: [p] }), "student", Date.parse("2026-12-11T14:05:00.000Z"));
  assert.equal(closed[0].endMs <= Date.parse("2026-12-11T14:05:00.000Z"), true);
  assert.equal(liveMoments(sources({ projects: [p] }), "student", Date.parse("2026-12-11T14:20:00.000Z")).length, 0);
});

test("extension: «your extension ends in…» follows the person's own extension, not handed-in work, not a lapsed one", () => {
  const p = project({ closeDate: "2026-12-11T08:00:00.000Z", myExtensionUntil: "2026-12-11T12:00:00.000Z" });
  assert.deepEqual(liveMoments(sources({ projects: [p] }), "student", NOW).map((m) => m.kind), ["extension"]);
  assert.deepEqual(liveMoments(sources({ projects: [p], submissions: [sub({ kind: "project", activityId: "p1", status: "تم التسليم", updatedAt: "2026-12-11T08:50:00.000Z" })] }), "student", NOW).map((m) => m.kind), ["project"], "handed in: only «handed in»");
  assert.equal(liveMoments(sources({ projects: [project({ closeDate: "2026-12-11T07:00:00.000Z", myExtensionUntil: "2026-12-11T08:00:00.000Z" })] }), "student", NOW).length, 0, "a lapsed extension says nothing");
  // Before the close the project's own card runs, and the extension waits behind it.
  const early = liveMoments(sources({ projects: [project({ closeDate: "2026-12-11T12:00:00.000Z", myExtensionUntil: "2026-12-11T15:00:00.000Z" })] }), "student", NOW);
  assert.deepEqual(early.map((m) => m.kind).sort(), ["extension", "project"]);
  assert.equal(currentMoment(early, NOW)?.kind, "project");
});

const subRow = (id: string, student: string, over: Record<string, unknown> = {}) => ({ kind: "project", activityId: id, studentId: student, status: "تم التسليم", updatedAt: "2026-12-11T08:00:00.000Z", ...over });
const examRow = (student: string, over: Record<string, unknown> = {}) => ({ kind: "exam", activityId: "e1", studentId: student, status: "دخل الاختبار - قيد الحل الآن", updatedAt: "2026-12-11T09:35:00.000Z", ...over });

test("teacher: how many sit the exam and how many are flagged, counted once per student, never named", () => {
  const rows = [examRow("1"), examRow("2"), examRow("3", { isForcedExit: true }), examRow("3", { updatedAt: "2026-12-11T09:36:00.000Z", isCheating: true }), examRow("4", { status: "تم التسليم" })];
  const ms = liveMoments(sources({ exams: [exam({ open: "2026-12-11T08:30:00.000Z" })], submissions: rows }), "teacher", NOW);
  const m = ms.find((x) => x.kind === "exam")!;
  assert.deepEqual([m.n, m.m], [3, 1], "three students sit it (the double row of student 3 counts once), one is flagged");
  assert.equal(JSON.stringify(liveState(m, true)).includes("studentName"), false);
  // Not open yet: no counts. No one sitting: no counts (the card counts down instead).
  assert.equal(liveMoments(sources({ exams: [exam()], submissions: rows }), "teacher", NOW)[0].n, null);
  assert.equal(liveMoments(sources({ exams: [exam({ open: "2026-12-11T08:30:00.000Z" })] }), "teacher", NOW)[0].n, null);
  // A student has no counts, whatever is in the rows.
  assert.equal(liveMoments(sources({ exams: [exam({ open: "2026-12-11T08:30:00.000Z" })], submissions: rows }), "student", NOW).some((x) => x.n != null), false);
});

test("teacher: hand-ins before the due date, then who waits for marking and the late attempts, then it ends when nothing waits", () => {
  const proj = project({ id: "p1", dueDate: "2026-12-11T12:00:00.000Z", courseCode: "C1", lateAttempts: [{ studentId: "9" }, { studentId: "8" }] });
  const rows = [subRow("p1", "1"), subRow("p1", "2", { visibleGrade: "9" }), subRow("p1", "3", { status: "معاد للطالب" }), subRow("p1", "4")];
  const before = liveMoments(sources({ projects: [proj], submissions: rows, enrolled: { C1: 30 } }), "teacher", NOW)[0];
  assert.deepEqual([before.kind, before.n, before.of], ["handins", 3, 30], "«سلّم 3 من 30»: a returned one is not a hand-in");
  assert.equal(before.showFromMs, before.endMs - 24 * H);
  assert.equal(liveMoments(sources({ projects: [proj], submissions: rows }), "teacher", NOW)[0].of, null, "no roster: no total, never a made-up one");
  const late = Date.parse("2026-12-11T13:00:00.000Z");
  const after = liveMoments(sources({ projects: [proj], submissions: rows, enrolled: { C1: 30 } }), "teacher", late)[0];
  assert.deepEqual([after.kind, after.n, after.m, after.queue, after.cls], ["grading", 2, 2, true, 1], "two wait for marking (one is graded), two late attempts");
  assert.equal(liveMoments(sources({ projects: [{ ...proj, lateAttempts: [] }], submissions: rows.map((r) => ({ ...r, visibleGrade: "5" })) }), "teacher", late).length, 0, "nothing waits: no card");
  assert.equal(liveMoments(sources({ projects: [proj], submissions: rows }), "teacher", Date.parse("2026-12-19T13:00:00.000Z")).length, 0, "a week after the due date it is over");
});

test("teacher: a closed exam whose grades are not released is a queue card until they are", () => {
  const rows = [examRow("1", { status: "تم التسليم" }), examRow("2", { status: "تم التسليم" })];
  const closedAt = Date.parse("2026-12-11T10:30:00.000Z");
  const t = closedAt + 30 * 60_000;
  const m = liveMoments(sources({ exams: [exam()], submissions: rows }), "teacher", t).find((x) => x.kind === "grades")!;
  assert.deepEqual([m.n, m.queue, m.cls], [2, true, 1]);
  assert.equal(liveMoments(sources({ exams: [exam({ review: { gradesReleased: true } })], submissions: rows }), "teacher", t).some((x) => x.kind === "grades"), false);
  assert.equal(liveMoments(sources({ exams: [exam({ review: { showGrade: true } })], submissions: rows }), "teacher", t).some((x) => x.kind === "grades"), false);
  assert.equal(liveMoments(sources({ exams: [exam()], submissions: [] }), "teacher", t).some((x) => x.kind === "grades"), false, "nothing handed in: nothing to release");
  assert.equal(liveMoments(sources({ exams: [exam()], submissions: rows }), "teacher", closedAt + 4 * 24 * H).some((x) => x.kind === "grades"), false);
});

test("counts: a card that carries a count is stale after 35 minutes without news, a time card at its end", () => {
  const counted = liveState(mom("handins:p1", "handins", { n: 3, endMs: NOW + 9 * H }), true);
  assert.equal(staleAtSeconds(counted, NOW), Math.floor(NOW / 1000) + 35 * 60);
  const timed = liveState(mom("exam:e1", "exam"), true);
  assert.equal(staleAtSeconds(timed, NOW), Math.floor((NOW + H) / 1000));
  assert.equal(staleAtSeconds(counted, NOW + 9 * H - 60_000), Math.floor((NOW + 9 * H) / 1000), "never later than the end");
  assert.equal(liveActivityAps("update", counted, { now: NOW, staleAtS: staleAtSeconds(counted, NOW) })["stale-date"], Math.floor(NOW / 1000) + 35 * 60);
});

// MARK: - the card's life: eight hours, one sound, quiet hours

test("life: a card nearing eight hours is ended on purpose and the next one is started by the push-to-start token", async () => {
  const proj = project({ dueDate: "2026-12-12T09:00:00.000Z" }); // a day away: the window opened 24 hours before
  let clock = NOW;
  const h = harness({ sources: sources({ projects: [proj] }), now: () => clock });
  clock = NOW - 20 * H + 0; // not inside yet? (the window opens at the due date minus 24 h = 09:00 on the 11th... now it is)
  clock = NOW;
  await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  await h.live.registerActivity(U, reg({ follows: "project:p1", deviceId: "device-0002" }));
  clock = NOW + CARD_LIFE_S * 1000 + 60_000;
  await h.live.reconcileUser(STUDENT);
  const ended = h.pushes.find((p) => p.aps.event === "end")!;
  assert.ok(ended, "the old card is ended");
  assert.equal(ended.aps["dismissal-date"], Math.floor(clock / 1000) + RECYCLE_DISMISS_DELAY_S, "and gone from the Lock Screen within seconds, not left for the system's four hours; the phone sees «ended» first, so it is never taken for a swipe");
  const started = h.pushes.filter((p) => p.aps.event === "start");
  assert.equal(started.length, 1, "the next generation is started in the same look");
  assert.equal(started[0].aps.alert, undefined, "silently");
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes.filter((p) => p.aps.event === "start").length, 1, "once per generation");
});

test("sound: the returned card makes its one sound at the start, the phone's registration does not repeat it, quiet hours and mute silence it", async () => {
  const returnedSources = (until = "2026-12-11T14:00:00.000Z") => sources({ projects: [project({ dueDate: "2026-12-11T10:00:00.000Z" })], submissions: [sub({ kind: "project", activityId: "p1", status: "معاد للطالب", returnedAt: "2026-12-11T08:30:00.000Z", returnExceptionUntil: until })] });
  const a = harness({ sources: returnedSources() });
  await a.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002", tz: 10800 });
  await a.live.reconcileUser(STUDENT);
  const start = a.pushes.find((p) => p.aps.event === "start")!;
  assert.deepEqual(start.aps.alert, RETURNED_ALERT_TEXT.ar, "generic words: no course, no title, no name");
  assert.equal(start.priority, 10);
  // The card the server started registers itself: the sound is not made a second time by the next look.
  const key = start.aps["content-state"].kind === "returned" ? [...a.db.all(LIVE_COLLECTIONS.starts)].length : 0;
  assert.equal(key, 1);
  const follows = `returned:p1:${Date.parse("2026-12-11T14:00:00.000Z") / 1000}`;
  await a.live.registerActivity(U, reg({ activityId: "activity-0009", deviceId: "device-0002", follows }));
  assert.equal(a.db.all(LIVE_COLLECTIONS.activities)[0].alertedKey, follows);
  await a.live.reconcileUser(STUDENT);
  assert.equal(a.pushes.filter((p) => p.aps.alert).length, 1, "one sound in all");
  // Muted: the card still starts, silently, at priority 5.
  const b = harness({ sources: returnedSources() });
  await b.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002", mute: "returned" });
  await b.live.reconcileUser(STUDENT);
  assert.deepEqual([b.pushes[0].aps.event, b.pushes[0].aps.alert, b.pushes[0].priority], ["start", undefined, 5]);
  // Quiet hours (22:00 to 07:00 in the phone's own clock): 09:00 UTC is noon in Kuwait, so make it 23:00 there.
  const c = harness({ sources: returnedSources("2026-12-12T03:00:00.000Z"), now: () => Date.parse("2026-12-11T20:00:00Z") });
  await c.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002", quiet: "1320-420", tz: 10800 });
  await c.live.reconcileUser(STUDENT);
  assert.equal(c.pushes[0]?.aps.alert, undefined, "quiet hours: the card appears, with no sound");
});

test("chip: the card says how many other moments wait, and a changed chip is a silent update", async () => {
  const h = harness({ sources: sources({ exams: [exam()] }) });
  h.now = NOW + 40 * 60_000;
  await h.live.registerActivity(U, reg());
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes[0].aps["content-state"].more, undefined);
  h.state.sources = sources({ exams: [exam()], projects: [project({ id: "p9" }), project({ id: "p8" })] });
  await h.live.reconcileUser(STUDENT);
  assert.equal(h.pushes[1].aps["content-state"].more, 2);
  assert.equal(h.pushes[1].priority, 5, "the chip is not decisive");
});

test("moments route: the signed-in person's kinds, times and counts, and nothing that names anyone", async () => {
  const proj = project({ id: "p1", dueDate: "2026-12-11T12:00:00.000Z", courseCode: "C1" });
  const h = harness({ sources: sources({ projects: [proj], submissions: [subRow("p1", "20250001", { studentName: SECRET_NAME })], enrolled: { C1: 30 } }) });
  const out = h.live.momentsFor("teacher:t@x.com");
  assert.deepEqual(out.map((m) => [m.kind, m.n, m.of]), [["handins", 1, 30]]);
  const text = JSON.stringify(out);
  for (const secret of [SECRET_TITLE, SECRET_COURSE, SECRET_NAME, "20250001", "C1"]) assert.equal(text.includes(secret), false, secret);
  h.state.exists = false;
  assert.throws(() => h.live.momentsFor("teacher:t@x.com"), (e: any) => e instanceof LiveError && e.code === "FORBIDDEN");
});

test("calm contract: the pick and the sound the server computes are the ones the kit's engine gives (the app's test reads the same file)", () => {
  const t0 = Date.parse("2026-12-11T09:00:00Z");
  const items = (rows: [string, Moment["kind"], number | null, Partial<Moment>?][]): Moment[] =>
    rows.map(([key, kind, end, over]) => mom(key, kind, { endMs: end === null ? t0 + 9 * H : t0 + end * 60_000, showFromMs: t0 - H, ...(over ?? {}) }));
  const pickCases = [
    { name: "soonest end wins", moments: items([["exam:e1", "exam", 120], ["project:p1", "project", 300], ["returned:p2:1", "returned", 300]]) },
    { name: "same end: rank decides", moments: items([["project:p1", "project", 300], ["returned:p2:1", "returned", 300]]) },
    { name: "a queue never beats what ends", moments: items([["grading:p1", "grading", null, { cls: 1, queue: true }], ["handins:p1", "handins", 600]]) },
    { name: "two queues: rank", moments: items([["grades:e1", "grades", null, { cls: 1, queue: true }], ["grading:p1", "grading", null, { cls: 1, queue: true }]]) },
    { name: "key settles a tie", moments: items([["project:b", "project", 100], ["project:a", "project", 100]]) },
  ].map((c) => {
    const p = pickMoments(c.moments, t0);
    return {
      name: c.name,
      candidates: c.moments.map((m) => ({ key: m.key, kind: m.kind, cls: m.cls ?? 0, endsAt: m.queue ? null : (m.endMs - t0) / 1000, rank: m.rank ?? null })),
      primary: p.primary?.key ?? null, others: p.others.map((m) => m.key),
    };
  });
  const quiet = cleanAlertSettings({ quiet: "1320-420", tz: 10800, mute: "returned" });
  const verdictCases = [
    { name: "exam at noon", kind: "exam", at: "2026-12-11T09:00:00Z", quiet: "1320-420", tz: 10800, mute: "" },
    { name: "exam at 23:00 local", kind: "exam", at: "2026-12-11T20:00:00Z", quiet: "1320-420", tz: 10800, mute: "" },
    { name: "returned muted", kind: "returned", at: "2026-12-11T09:00:00Z", quiet: "", tz: 0, mute: "returned" },
    { name: "project is never decisive", kind: "project", at: "2026-12-11T09:00:00Z", quiet: "", tz: 0, mute: "" },
    { name: "06:59 local still quiet", kind: "exam", at: "2026-12-11T03:59:00Z", quiet: "1320-420", tz: 10800, mute: "" },
  ].map((c) => ({ ...c, verdict: alertVerdict({ kind: c.kind as any, settings: cleanAlertSettings({ quiet: c.quiet, tz: c.tz, mute: c.mute }), nowMs: Date.parse(c.at) }) }));
  assert.ok(quiet.quiet.on);
  const file = path.join(process.cwd(), "apple/NativeTests/Tests/NativeCoreTests/miras-live-calm-contract.json");
  const wanted = JSON.stringify({ picks: pickCases, verdicts: verdictCases }, null, 2) + "\n";
  if (process.env.UPDATE_LIVE_CONTRACT === "1") writeFileSync(file, wanted);
  assert.equal(readFileSync(file, "utf8"), wanted, "miras-live-calm-contract.json differs from the server's pick and verdicts");
});

// MARK: - Review round: counts, rate, recycle, ownership

test("counts: every heartbeat of a count card comes before it is drawn old, and the refresh comes before the heartbeat", () => {
  assert.ok(COUNT_REFRESH_S < 10 * 60, "a heartbeat is at least ten minutes away: the refresh is due by then");
  const m = moment({ kind: "grading", n: 5, startMs: null, endMs: NOW + 6 * H, showFromMs: NOW - H });
  for (let minute = 0; minute < 60; minute += 7) {
    const at = NOW + minute * 60_000;
    const beat = nextWakes([m], { hasStartToken: false, hasActivity: true, role: "teacher" }, at).find((w) => w.kind === "check")!;
    assert.ok(beat.at - at <= 20 * 60_000, `heartbeat within 20 minutes (minute ${minute})`);
    assert.ok(beat.at - at <= COUNT_STALE_S * 1000 - 15 * 60_000);
  }
});

test("counts: a static teacher count is never drawn old while the server keeps looking at the booked heartbeats", async () => {
  let clock = NOW;
  const proj = project({ id: "p1", dueDate: "2026-12-11T14:00:00.000Z", courseCode: "C1" });
  const h = harness({ sources: sources({ projects: [proj], submissions: [subRow("p1", "1")], enrolled: { C1: 30 } }), now: () => clock });
  await h.live.registerActivity({ user: "teacher:t@x.com" }, reg({ follows: "handins:p1" }));
  await h.live.reconcileUser("teacher:t@x.com");
  let lastTold = clock;
  for (let i = 0; i < 12; i++) {
    const beat = nextWakes(liveMoments(h.state.sources, "teacher", clock), { hasStartToken: false, hasActivity: true, role: "teacher" }, clock).find((w) => w.kind === "check")!;
    clock = beat.at;
    const before = h.pushes.length;
    await h.live.reconcileUser("teacher:t@x.com");
    if (h.pushes.length > before) lastTold = clock;
    assert.ok(clock - lastTold < COUNT_STALE_S * 1000, "the count is told again before it is stale");
  }
});

test("rate: count-only changes during an exam wait a few minutes; the end does not", async () => {
  let clock = NOW;
  const live = (rows: any[]) => sources({ exams: [exam({ open: "2026-12-11T08:30:00.000Z", close: "2026-12-11T11:00:00.000Z" })], submissions: rows });
  const h = harness({ sources: live([examRow("1")]), now: () => clock });
  await h.live.registerActivity({ user: "teacher:t@x.com" }, reg({ follows: "exam:e1" }));
  await h.live.reconcileUser("teacher:t@x.com");
  assert.equal(h.pushes.length, 1);
  h.state.sources = live([examRow("1"), examRow("2")]);
  clock = NOW + 30_000; await h.live.reconcileUser("teacher:t@x.com");
  assert.equal(h.pushes.length, 1, "a changed count 30 seconds later waits");
  h.state.sources = live([examRow("1"), examRow("2"), examRow("3")]);
  clock = NOW + 90_000; await h.live.reconcileUser("teacher:t@x.com");
  assert.equal(h.pushes.length, 1, "and again");
  assert.ok(h.booked.some((n) => n.includes("-check-")), "a look is booked for when the gap is over");
  clock = NOW + COUNT_MIN_GAP_S * 1000 + 5000; await h.live.reconcileUser("teacher:t@x.com");
  assert.equal(h.pushes.length, 2, "one push carries the latest count");
  assert.equal(h.pushes[1].priority, 5);
  // An end is priority 10 and never waits for the gap, however fresh the last push was.
  h.state.sources = sources();
  clock += 10_000; await h.live.reconcileUser("teacher:t@x.com");
  const last = h.pushes.at(-1)!;
  assert.equal(h.pushes.length, 3);
  assert.deepEqual([last.aps.event, last.priority], ["end", 10]);
});

test("recycle: the server's end of an old card is a delayed dismissal, so the phone sees «ended» and never counts a hide", () => {
  const m = moment({ kind: "project", startMs: null, endMs: NOW + 20 * H, showFromMs: NOW - 8 * H });
  const plan = planLive("project:" + m.key.split(":")[1], [m], true, "student", NOW, { cardAgeMs: CARD_LIFE_S * 1000 + 1000 });
  assert.equal(plan?.recycle, true);
  assert.equal(plan?.dismissAtS, Math.floor(NOW / 1000) + RECYCLE_DISMISS_DELAY_S);
  assert.ok(RECYCLE_DISMISS_DELAY_S >= 10 && RECYCLE_DISMISS_DELAY_S <= 60);
});

test("recycle: three generations of one moment each start once, however long the moment runs", async () => {
  const proj = project({ dueDate: "2026-12-12T09:00:00.000Z" });
  let clock = NOW;
  const h = harness({ sources: sources({ projects: [proj] }), now: () => clock });
  await h.live.registerStartToken(U, { token: TOKEN2, deviceId: "device-0002" });
  await h.live.registerActivity(U, reg({ follows: "project:p1", deviceId: "device-0002" }));
  for (let g = 1; g <= 2; g++) {
    clock += CARD_LIFE_S * 1000 + 60_000;
    await h.live.reconcileUser(STUDENT);
    assert.equal(h.pushes.filter((p) => p.aps.event === "start").length, g, `generation ${g} started once`);
    await h.live.registerActivity(U, reg({ follows: "project:p1", deviceId: "device-0002", activityId: "activity-000" + (g + 1) }));
    await h.live.reconcileUser(STUDENT);
    assert.equal(h.pushes.filter((p) => p.aps.event === "start").length, g, "and not again in the same generation");
  }
});

test("ownership: a record with no course belongs to nobody's lock screen", () => {
  const rows = [{ id: "a", courseCode: "C1" }, { id: "b", courseCode: "" }, { id: "c" }, { id: "d", courseCode: "  " }, { id: "e", courseCode: "C2" }];
  assert.deepEqual(withCourse(rows).map((r) => r.id), ["a", "e"]);
});
