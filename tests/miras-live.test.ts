import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import {
  ALERT_TEXT, APPLE_EPOCH_S, DEVICE_KEY_TTL_MS, LINGER_S, WINDOW_MAX_S, alertAtMs, alertDue, currentMoment, decideLive, liveActivityAps, liveMoments,
  liveState, nextWakes, planLive, wakeTaskName, type LiveSources, type Moment,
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
  const ext = liveMoments(sources({ projects: [project({ closeDate: "2026-12-11T08:00:00.000Z", myExtensionUntil: "2026-12-11T12:00:00.000Z" })] }), "student", NOW);
  assert.equal(ext[0].endMs, Date.parse("2026-12-11T12:00:00.000Z"));
  assert.equal(liveMoments(sources({ projects: [project()] }), "teacher", NOW).length, 0, "a teacher has exam cards only");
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
  assert.equal(open.doneAtMs, null, "a returned submission is not handed in");
  assert.equal(currentMoment([open], NOW)?.key, "project:p1");
  // Window over, or never given: the project's own deadline, as before.
  assert.equal(liveMoments(sources({ projects: [project(closed)], submissions: [ret({ returnExceptionUntil: "2026-12-11T08:00:00.000Z" })] }), "student", NOW).length, 0);
  assert.equal(liveMoments(sources({ projects: [project(closed)], submissions: [ret()] }), "student", NOW).length, 0);
  // A window that ends before the deadline never shortens it.
  const [later] = liveMoments(sources({ projects: [project({ dueDate: "2026-12-11T13:00:00.000Z" })], submissions: [ret({ returnExceptionUntil: until })] }), "student", NOW);
  assert.equal(later.endMs, Date.parse("2026-12-11T13:00:00.000Z"));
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

test("moments: an exam appears an hour before it opens, a project six hours before its deadline, never over eight hours", () => {
  const [e] = liveMoments(sources({ exams: [exam()] }), "student", NOW);
  assert.equal(e.showFromMs, e.startMs! - H);
  const [p] = liveMoments(sources({ projects: [project()] }), "student", NOW);
  assert.equal(p.showFromMs, p.endMs - 6 * H);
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
  const booked: string[] = [];
  const state = { sources: opts.sources ?? sources({ exams: [exam()] }), gone: new Set<string>(), exists: true };
  let clock = NOW;
  const live = createMirasLive({
    db: () => db,
    person: (user): LivePerson => (state.exists ? { role: user.startsWith("teacher:") ? "teacher" : "student", sources: state.sources, courses: [SECRET_COURSE] } : null),
    sender: { configured: () => true, sendLiveActivity: async (token, aps, extra) => { pushes.push({ token, aps, priority: extra?.priority }); return state.gone.has(token) ? { ok: false, gone: true } : { ok: true, gone: false }; } },
    book: opts.book ?? (async (name) => { booked.push(name); return true; }),
    now: opts.now ?? (() => clock),
  });
  return { db, live, pushes, booked, state, tick: (ms: number) => void (clock += ms), set now(v: number) { clock = v; } };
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

test("register books a heartbeat even when nothing else happens, and a card action sets no field the guards read", async () => {
  const h = harness();
  await h.live.registerActivity(U, reg());
  assert.ok(h.booked.some((n) => n.includes("-check-")));
  const row = h.db.all(LIVE_COLLECTIONS.activities)[0];
  assert.deepEqual(Object.keys(row).sort(), ["active", "activityId", "arabic", "courses", "createdAt", "deviceId", "followed", "role", "token", "updatedAt", "userId"]);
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

async function withApp(run: (call: (path: string, body: unknown, headers?: Record<string, string>) => Promise<{ status: number; json: any }>, h: ReturnType<typeof harness>, woken: string[]) => Promise<void>, opts: { demo?: boolean; user?: string | null } = {}) {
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
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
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
    const direct = await call("/api/miras-live/register-device", reg({ activityId: "activity-0002", deviceId: "device-0002", deviceKey: start.json.deviceKey }));
    assert.equal(direct.status, 200);
    assert.equal((await call("/api/miras-live/register-device", reg({ activityId: "activity-0003", deviceId: "device-0002", deviceKey: "z".repeat(48) }))).status, 401);
    assert.equal((await call("/api/miras-live/register", reg({ activityId: "bad" }))).status, 400);
    assert.equal((await call("/api/miras-live/unregister", { activityId: "activity-0001", token: TOKEN })).status, 200);
    assert.equal(h.db.all(LIVE_COLLECTIONS.activities).length, 1);
    assert.equal((await call("/api/miras-live/start-token/remove", { deviceId: "device-0002", token: TOKEN2 })).status, 200);
  });
});

// MARK: - contract with the app

test("contract: the states the server builds match the committed file the app's own decoder test reads", () => {
  const opens = Date.parse("2026-12-11T09:30:00Z"), ends = Date.parse("2026-12-11T10:30:00Z");
  const e = (over: Partial<Moment> = {}) => moment({ startMs: opens, endMs: ends, ...over });
  const cases = [
    { name: "exam-arabic", state: liveState(e(), true) },
    { name: "exam-english", state: liveState(e(), false) },
    { name: "project-no-opening", state: liveState(e({ key: "project:p1", kind: "project", startMs: null }), true) },
    { name: "exam-done", state: liveState(e(), true, true) },
  ];
  assert.equal(cases.every((c) => Object.keys(c.state).length === 5), true);
  const file = path.join(process.cwd(), "apple/NativeTests/Tests/NativeCoreTests/miras-live-contract.json");
  const wanted = JSON.stringify(cases, null, 2) + "\n";
  // Compared, never rewritten: a change to the server's states fails here until the file is changed on purpose, which then
  // fails the app's decoder test too. `UPDATE_LIVE_CONTRACT=1` rewrites it for that deliberate change.
  if (process.env.UPDATE_LIVE_CONTRACT === "1") writeFileSync(file, wanted);
  assert.equal(readFileSync(file, "utf8"), wanted, "apple/NativeTests/.../miras-live-contract.json differs from the server's states");
});
