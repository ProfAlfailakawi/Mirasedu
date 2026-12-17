/**
 * The exam / project Live Activity's server side: token registrations, the dispatcher that keeps cards true, and the Cloud
 * Tasks wake-ups that stand in for an always-running process (Cloud Run gives CPU only while a request is open and this
 * service scales to zero, so nothing here polls; free tier only).
 *
 *   register / start-token   the phone's tokens (activity update token, push-to-start token), one document each
 *   noteChanged              a hook after an exam, project or submission is saved: books a wake for the people it concerns
 *   reconcileUser            what a Cloud Task calls: reads the person's moments and pushes what changed
 *
 * Reads. The moments come from the server's in-memory database (the same lists `/api/live/student-state` filters), so a
 * wake costs no Firestore read for them. What this file reads from Firestore is its own three small collections: at most
 * two queries of a handful of documents per person per wake (limits below), and one query per exam edit for the people of
 * the course (debounced). Writes: a registration, a push result, a ledger entry.
 *
 * Read only with respect to academic records: exams, projects and submissions are read, never written.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  CARD_LIFE_S, DEFAULT_ALERT_SETTINGS, FOLLOWED, DEVICE_KEY_TTL_MS, LINGER_S, MAX_ACTIVITIES_PER_USER, MAX_COURSES_PER_USER, MAX_START_TOKENS_PER_USER, REGISTRATION_TTL_MS,
  alertDue, alertVerdict, cleanAlertSettings, cleanOffKinds, cleanRegistration, decideLive, hasCounts, stateHash, COUNT_REFRESH_S, COUNT_MIN_GAP_S, isApnsToken, isSafeId, liveActivityAps, liveMoments, liveState, nextWakes,
  pickMoments, planLive, sha, staleAtSeconds, wakeTaskName, type AlertSettings, type LiveRole, type LiveSources, type LiveState, type LiveUser, type Moment, type Wake,
} from "./miras-live";
import { startOncePerDevice } from "./live-trigger";
import { mirasLiveFcmData, validMirasFcmToken, type MirasFcmData } from "./miras-live-fcm";

export const LIVE_COLLECTIONS = { activities: "mirasLiveActivities", startTokens: "mirasLiveStartTokens", starts: "mirasLiveStarts" } as const;
/** Least time between two writes that renew a device key's «last used» mark. */
const KEY_USED_BUMP_MS = 24 * 3600 * 1000;
/** People whose registrations were looked at recently: asking again within this costs no read. */
const KNOWN_TTL_MS = 10 * 60 * 1000;
/** An exam or project edit looks for the people of one course at most this often. */
const COURSE_DEBOUNCE_MS = 60 * 1000;
/** Most people one edit wakes (a course is a class, not a university). */
const MAX_COURSE_PEOPLE = 200;
export const READ_CAP_NOTE = "≤ 2 queries of ≤ 8 documents per person per wake; ≤ 400 documents per exam edit, one course at most every 60 s";

/** Android's student card uses the same exam/project keys as its page, folding a returned or extended project back to its project id. */
function androidLiveKey(moment: Moment): string | null {
  if (moment.kind === "exam") return moment.key;
  if (moment.kind === "project" || moment.kind === "returned" || moment.kind === "extension") {
    return `project:${moment.key.slice(moment.key.indexOf(":") + 1)}`;
  }
  return null;
}

export type LiveApnsResult = { ok: boolean; gone: boolean; skipped?: boolean; error?: string };
export type LiveFcmResult = { ok: boolean; gone?: boolean; skipped?: boolean; error?: string };
/** What the server knows about one person right now (null: no such person any more). In memory, no Firestore read. */
export type LivePerson = { role: LiveRole; sources: LiveSources; courses: string[] } | null;
export type LiveDeps = {
  db: () => any | null;
  person: (user: LiveUser) => LivePerson;
  /** Resolves when the in-memory database is loaded (a wake can be the request that starts a cold instance). */
  ready?: () => Promise<void>;
  sender: {
    configured: () => boolean;
    sendLiveActivity: (token: string, aps: Record<string, unknown>, extra?: { priority?: 5 | 10 }) => Promise<LiveApnsResult>;
    sendAndroidLive?: (token: string, data: MirasFcmData, extra?: { priority?: 5 | 10 }) => Promise<LiveFcmResult>;
  };
  /** Books a Cloud Task; true when it is booked (or already was). Absent: no wake-ups, nothing else changes. */
  book?: (name: string, atMs: number, user: LiveUser) => Promise<boolean>;
  now?: () => number;
  log?: (message: string, detail?: unknown) => void;
};

export class LiveError extends Error {
  constructor(readonly code: "INVALID" | "FORBIDDEN" | "TOO_MANY" | "UNAVAILABLE") { super(code); }
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The person a session or a device key stands for. */
export type LiveAuth = { user: LiveUser };

export function createMirasLive(deps: LiveDeps) {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? (() => undefined);
  const store = () => {
    const db = deps.db();
    if (!db) throw new LiveError("UNAVAILABLE");
    return db;
  };
  const col = (name: string) => store().collection(name);
  const started = new Set<string>();
  const booked = new Set<string>();
  const known = new Map<string, { has: boolean; at: number }>();
  const courseSeen = new Map<string, number>();

  const forget = (user: LiveUser) => void known.delete(user);

  async function bookWake(user: LiveUser, wake: Wake) {
    if (!deps.book) return;
    const name = wakeTaskName(user, wake);
    if (booked.has(name)) return;
    try {
      if (await deps.book(name, wake.at, user)) {
        if (booked.size > 5000) booked.clear();
        booked.add(name);
      }
    } catch (error) { log("wake not booked", error); }
  }

  const slot = (ms: number, size = 10_000) => (Math.floor(ms / size) + 1) * size;

  /** Books the wakes a person's cards need, from what the server knows now (no Firestore read). */
  async function scheduleWakes(user: LiveUser, opts: { hasStartToken: boolean; hasActivity: boolean }) {
    const person = deps.person(user);
    if (!person) return;
    const moments = liveMoments(person.sources, person.role, now());
    for (const wake of nextWakes(moments, { ...opts, role: person.role }, now())) await bookWake(user, wake);
  }

  // MARK: registrations

  const settingsFields = (settings: AlertSettings) => ({
    alertMute: settings.mute, alertQuiet: settings.quiet.on ? `${settings.quiet.startMinute}-${settings.quiet.endMinute}` : "", alertTz: settings.tzOffsetS,
  });
  /** What the person set on the phone (the one sound per kind, quiet hours), as stored with the registration. */
  const settingsOf = (record: any): AlertSettings =>
    record ? cleanAlertSettings({ mute: record.alertMute, quiet: record.alertQuiet, tz: record.alertTz }) : { ...DEFAULT_ALERT_SETTINGS };

  async function registerActivity(auth: LiveAuth, body: any) {
    const clean = cleanRegistration(body ?? {});
    if (!clean) throw new LiveError("INVALID");
    const person = deps.person(auth.user);
    if (!person) throw new LiveError("FORBIDDEN");
    const ref = col(LIVE_COLLECTIONS.activities).doc(sha(clean.activityId));
    const mine = await col(LIVE_COLLECTIONS.activities).where("userId", "==", auth.user).limit(MAX_ACTIVITIES_PER_USER + 1).get();
    if (mine.docs.filter((d: any) => d.id !== ref.id).length >= MAX_ACTIVITIES_PER_USER) throw new LiveError("TOO_MANY");
    const at = now();
    const existing = await ref.get();
    if (existing.exists && existing.data()?.userId !== auth.user) throw new LiveError("FORBIDDEN");
    // A card the server started with its one sound already made it: the registration must not make it a second time.
    let alertedKey: string | undefined;
    if (clean.followed) {
      const ledger = await col(LIVE_COLLECTIONS.starts).doc(sha(`${clean.deviceId}|${clean.followed}`)).get();
      if (ledger.exists && ledger.data()?.alerted === true) alertedKey = clean.followed;
    }
    await ref.set({
      activityId: clean.activityId, token: clean.token, userId: auth.user, role: person.role, deviceId: clean.deviceId,
      arabic: clean.arabic, followed: clean.followed, courses: person.courses.slice(0, MAX_COURSES_PER_USER), active: true,
      offKinds: clean.offKinds, alertMute: clean.settings.mute, alertQuiet: clean.settings.quiet.on ? `${clean.settings.quiet.startMinute}-${clean.settings.quiet.endMinute}` : "", alertTz: clean.settings.tzOffsetS,
      createdAt: existing.exists ? existing.data()?.createdAt ?? at : at, updatedAt: at,
      ...(alertedKey ? { alertedKey } : {}),
    }, { merge: true });
    known.set(auth.user, { has: true, at });
    // One start per device and moment: the card the phone made must not be started a second time by the server.
    if (clean.followed) await col(LIVE_COLLECTIONS.starts).doc(sha(`${clean.deviceId}|${clean.followed}`)).set({ at, by: "register" }, { merge: true });
    // A registered card books its own wake-ups (its end, the alert, a check every 30 minutes): without them an exam
    // that was deleted or moved on the server would stay on the Lock Screen until iOS ended it.
    await scheduleWakes(auth.user, { hasStartToken: false, hasActivity: true });
  }

  async function unregisterActivity(input: { activityId: unknown; token: unknown }) {
    if (!isSafeId(input.activityId) || !isApnsToken(input.token)) throw new LiveError("INVALID");
    const ref = col(LIVE_COLLECTIONS.activities).doc(sha(input.activityId));
    const snap = await ref.get();
    // Knowing the card's own push token is the proof: nobody else has it. Unknown or mismatched: nothing is said.
    if (snap.exists && safeEqual(String(snap.data()?.token || ""), input.token.toLowerCase())) { await ref.delete(); known.delete(String(snap.data()?.userId || "")); }
  }

  /** Returns a device key the first time (and when it was lost), so later registrations need no page. */
  async function registerStartToken(auth: LiveAuth, body: any): Promise<{ deviceKey?: string }> {
    const hasApns = isApnsToken(body?.token);
    const hasAndroid = validMirasFcmToken(body?.fcmToken);
    if ((!hasApns && !hasAndroid) || !isSafeId(body?.deviceId)) throw new LiveError("INVALID");
    const person = deps.person(auth.user);
    if (!person) throw new LiveError("FORBIDDEN");
    if (hasAndroid && person.role !== "student") throw new LiveError("FORBIDDEN"); // Android's implemented Miras card is student-only.
    const ref = col(LIVE_COLLECTIONS.startTokens).doc(sha(body.deviceId));
    const mine = await col(LIVE_COLLECTIONS.startTokens).where("userId", "==", auth.user).limit(MAX_START_TOKENS_PER_USER + 1).get();
    if (mine.docs.filter((d: any) => d.id !== ref.id).length >= MAX_START_TOKENS_PER_USER) throw new LiveError("TOO_MANY");
    const existing = await ref.get();
    const current = existing.exists ? existing.data() : null;
    // The same install under another account replaces the earlier person's registration; it is never shared.
    const presented = typeof body.deviceKey === "string" ? body.deviceKey : "";
    const keepKey = current && current.userId === auth.user && presented && current.keyHash && safeEqual(String(current.keyHash), sha(presented));
    const deviceKey = keepKey ? undefined : randomBytes(24).toString("hex");
    const at = now();
    let androidStatePatch: Record<string, unknown> = {};
    if (hasAndroid && person.role === "student") {
      const androidMoments = liveMoments(person.sources, person.role, at).filter((moment) => androidLiveKey(moment));
      const activeMoment = pickMoments(androidMoments, at).primary;
      const follows = String(body.follows ?? "").split(",").slice(0, 8);
      const activeKey = activeMoment ? androidLiveKey(activeMoment) : null;
      if (activeMoment && activeKey && follows.includes(activeKey)) {
        const state = liveState(activeMoment, !(body.arabic === false || body.arabic === "false"), false, 0);
        state.kind = activeKey.slice(0, activeKey.indexOf(":")) as LiveState["kind"];
        androidStatePatch = { androidKey: activeKey, androidHash: stateHash("update", state, false), androidState: state };
      } else {
        androidStatePatch = { androidKey: null, androidHash: null, androidState: null };
      }
    }
    await ref.set({
      ...(current?.userId !== auth.user ? { token: null, fcmToken: null, androidKey: null, androidHash: null, androidState: null } : {}),
      ...(hasApns ? { token: String(body.token).toLowerCase() } : {}),
      ...(hasAndroid ? { fcmToken: body.fcmToken, ...androidStatePatch } : {}), userId: auth.user, role: person.role, deviceId: body.deviceId,
      arabic: !(body.arabic === false || body.arabic === "false"), courses: person.courses.slice(0, MAX_COURSES_PER_USER),
      ...settingsFields(cleanAlertSettings({ mute: body.mute, quiet: body.quiet, tz: body.tz })), offKinds: cleanOffKinds(body.off),
      keyHash: deviceKey ? sha(deviceKey) : current!.keyHash, updatedAt: at, usedAt: at,
    });
    known.set(auth.user, { has: true, at });
    // A moment the phone already shows (or hid) must not be started again by the server.
    // Up to eight, comma-separated: the person may have hidden more than one.
    for (const key of String(body.follows ?? "").split(",").slice(0, 8)) {
      if (FOLLOWED.test(key) && key.length <= 120) {
        const generation = await openGeneration(String(body.deviceId), key);
        await col(LIVE_COLLECTIONS.starts).doc(ledgerId(String(body.deviceId), key, Math.min(generation, MAX_GENERATIONS - 1))).set({ at, by: "start-token" }, { merge: true });
      }
    }
    // Look at this person soon: a moment already inside its window starts now, a later one books its own wake-up.
    await bookWake(auth.user, { at: Math.ceil((at + 8000) / 1000) * 1000, kind: "check" });
    await scheduleWakes(auth.user, { hasStartToken: true, hasActivity: false });
    return deviceKey ? { deviceKey } : {};
  }

  async function removeStartToken(input: { deviceId: unknown; token?: unknown; fcmToken?: unknown }) {
    if (!isSafeId(input.deviceId) || (!isApnsToken(input.token) && !validMirasFcmToken(input.fcmToken))) throw new LiveError("INVALID");
    const ref = col(LIVE_COLLECTIONS.startTokens).doc(sha(input.deviceId));
    const snap = await ref.get();
    const data = snap.exists ? snap.data() : null;
    const matches = data && ((isApnsToken(input.token) && safeEqual(String(data.token || ""), input.token.toLowerCase()))
      || (validMirasFcmToken(input.fcmToken) && safeEqual(String(data.fcmToken || ""), input.fcmToken)));
    if (matches) { await ref.delete(); known.delete(String(data.userId || "")); }
  }

  /**
   * A phone that has no page open proves itself with the key it was given when it registered its start token. The key
   * lives as long as the device is in real use: using it renews it (at most once a day), and it expires after
   * `DEVICE_KEY_TTL_MS` without any use or registration.
   */
  async function authorizeDevice(deviceId: unknown, deviceKey: unknown): Promise<LiveAuth | null> {
    if (!isSafeId(deviceId) || typeof deviceKey !== "string" || deviceKey.length < 32 || deviceKey.length > 128) return null;
    const ref = col(LIVE_COLLECTIONS.startTokens).doc(sha(deviceId));
    const snap = await ref.get();
    const data = snap.exists ? snap.data() : null;
    if (!data?.keyHash || !safeEqual(String(data.keyHash), sha(deviceKey))) return null;
    const at = now();
    const last = Math.max(Number(data.updatedAt || 0), Number(data.usedAt || 0));
    if (at - last > DEVICE_KEY_TTL_MS) { await ref.delete(); return null; }
    if (at - Number(data.usedAt || 0) > KEY_USED_BUMP_MS) await ref.set({ usedAt: at }, { merge: true });
    return { user: String(data.userId) };
  }

  // MARK: who is registered

  async function registrationsFor(user: LiveUser) {
    const [acts, tokens] = await Promise.all([
      col(LIVE_COLLECTIONS.activities).where("userId", "==", user).limit(MAX_ACTIVITIES_PER_USER + 2).get(),
      col(LIVE_COLLECTIONS.startTokens).where("userId", "==", user).limit(MAX_START_TOKENS_PER_USER + 2).get(),
    ]);
    known.set(user, { has: acts.docs.length + tokens.docs.length > 0, at: now() });
    return { activities: acts.docs as any[], startTokens: tokens.docs as any[] };
  }

  async function hasRegistration(user: LiveUser): Promise<boolean> {
    const hit = known.get(user);
    if (hit && now() - hit.at < KNOWN_TTL_MS) return hit.has;
    if (known.size > 5000) known.clear();
    const reg = await registrationsFor(user);
    return reg.activities.length + reg.startTokens.length > 0;
  }

  /**
   * An exam, a project or a submission changed: the people it concerns are looked at soon, if they have a card or a start
   * token. `users` are named people (a student who handed in, a teacher who owns an exam); `courseCodes` reach the people
   * who follow that course. Never throws and never waits for anything the caller depends on.
   */
  async function noteChanged(change: { users?: LiveUser[]; courseCodes?: string[] }) {
    try {
      if (!deps.book || !deps.sender.configured() || !deps.db()) return;
      const people = new Set<LiveUser>();
      for (const user of (change.users ?? []).filter(Boolean).slice(0, 25)) if (await hasRegistration(user)) people.add(user);
      for (const code of [...new Set((change.courseCodes ?? []).map((c) => String(c || "").trim()).filter(Boolean))].slice(0, 5)) {
        const last = courseSeen.get(code) ?? 0;
        if (now() - last < COURSE_DEBOUNCE_MS) continue;
        if (courseSeen.size > 2000) courseSeen.clear();
        courseSeen.set(code, now());
        const [acts, tokens] = await Promise.all([
          col(LIVE_COLLECTIONS.activities).where("courses", "array-contains", code).limit(MAX_COURSE_PEOPLE).get(),
          col(LIVE_COLLECTIONS.startTokens).where("courses", "array-contains", code).limit(MAX_COURSE_PEOPLE).get(),
        ]);
        for (const d of [...acts.docs, ...tokens.docs]) if (d.data()?.userId) people.add(String(d.data().userId));
      }
      for (const user of [...people].slice(0, MAX_COURSE_PEOPLE)) {
        // A burst of edits falls into one ten-second slot, so it is one task.
        await bookWake(user, { at: slot(now()), kind: "check" });
      }
    } catch (error) {
      log("Live Activity change not noted", error);
    }
  }

  // MARK: dispatcher

  async function claim(ref: any, hash: string): Promise<boolean> {
    return store().runTransaction(async (tx: any) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const value = snap.data() || {};
      // One send at a time per card, even when two wakes overlap.
      if (value.pendingPushHash && Number(value.pendingPushUntil || 0) > now()) return false;
      tx.set(ref, { pendingPushHash: hash, pendingPushUntil: now() + 60_000 }, { merge: true });
      return true;
    });
  }

  async function settle(ref: any, hash: string, patch: Record<string, unknown>) {
    await store().runTransaction(async (tx: any) => {
      const snap = await tx.get(ref);
      if (!snap.exists || snap.data()?.pendingPushHash !== hash) return;
      tx.set(ref, { ...patch, pendingPushHash: null, pendingPushUntil: 0 }, { merge: true });
    });
  }

  /** True while the card's registration is still alive after this look (an ended or dead one is deleted). */
  /** `chosen`: the phone's start registration, which is refreshed at every change of the «شاشة القفل» page. */
  async function pushToCard(doc: any, role: LiveRole, moments: Moment[], recycled?: Set<string>, deferred?: number[], chosen?: any): Promise<boolean> {
    const record = doc.data() || {};
    if (!record.active) return false;
    if (now() - Number(record.updatedAt || 0) > REGISTRATION_TTL_MS) { await doc.ref.delete(); return false; }
    const cardAgeMs = record.createdAt ? now() - Number(record.createdAt) : undefined;
    const prefs = chosen ?? record;
    const off = new Set(cleanOffKinds(prefs.offKinds));
    // A kind switched off is as good as gone: its card ends.
    const plan = planLive(String(record.followed || ""), moments.filter((m) => !off.has(m.kind)), record.arabic !== false, role, now(), { cardAgeMs });
    if (!plan) return true;
    let refreshSlot = "";
    let decision = decideLive({ lastPushHash: record.lastPushHash, alertedKey: record.alertedKey, lastOpened: record.lastOpened, lastPhase: record.lastPhase }, plan, typeof record.lastEnd === "number" ? record.lastEnd : null);
    // A card that carries a count is drawn as old by the system after 35 minutes; the same count is told again (silently) before
    // that, so a number that has not changed is never shown as old while the server is looking.
    if (!decision && plan.event === "update" && hasCounts(plan.state) && now() - Number(record.lastPushAt || 0) >= COUNT_REFRESH_S * 1000) {
      decision = { priority: 5, hash: stateHash(plan.event, plan.state, false, plan.phase ?? 0), alert: false, opened: plan.opened === true, phase: plan.phase ?? 0 };
      refreshSlot = `:${Math.floor(now() / (COUNT_REFRESH_S * 1000))}`;
    }
    // A count-only change (priority 5, no sound, no phase change) waits until a few minutes after the last push; a wake is booked
    // for then. A hand-in, an alert, an end and a changed end are priority 10 and never wait.
    if (decision && !refreshSlot && plan.event === "update" && hasCounts(plan.state) && decision.priority === 5 && !decision.alert
        && decision.phase === (record.lastPhase ?? 0) && now() - Number(record.lastPushAt || 0) < COUNT_MIN_GAP_S * 1000) {
      deferred?.push(Number(record.lastPushAt || 0) + COUNT_MIN_GAP_S * 1000 + 2000);
      return true;
    }
    // Already told the same thing; an end that was told is over for good.
    if (!decision) { if (plan.event === "end") { await doc.ref.delete(); return false; } return true; }
    // One sound at a decisive moment, and not in the person's quiet hours or for a kind they muted (then it is a silent update).
    const sound = decision.alert && alertVerdict({ kind: plan.state.kind, settings: settingsOf(prefs), nowMs: now() }) === "alert";
    if (!(await claim(doc.ref, decision.hash + refreshSlot))) return true;
    const aps = liveActivityAps(plan.event, plan.state, { now: now(), dismissAtS: plan.dismissAtS, alert: sound, role, staleAtS: staleAtSeconds(plan.state, now()) });
    const result = await deps.sender.sendLiveActivity(String(record.token || ""), aps, { priority: decision.priority });
    if (result.gone || (result.ok && plan.event === "end")) {
      await doc.ref.delete();
      if (result.ok && plan.recycle && recycled) {
        recycled.add(String(record.deviceId || ""));
        await markRecycled(String(record.deviceId || ""), plan.follows);
      }
      return false;
    }
    if (result.ok) {
      // `alertedKey` is read only by `decideLive`; it is written even when the sound was held back, so a decisive moment is
      // never made later, out of its time.
      await settle(doc.ref, decision.hash + refreshSlot, { lastPushHash: decision.hash, lastPushAt: now(), lastEnd: plan.state.end, lastOpened: decision.opened, lastPhase: decision.phase, followed: plan.follows, updatedAt: now(), ...(decision.alert ? { alertedKey: plan.follows } : {}) });
    } else {
      await settle(doc.ref, decision.hash + refreshSlot, { lastPushHash: null });
      if (!result.skipped) log("Live Activity update failed", result.error);
    }
    return true;
  }

  const MAX_GENERATIONS = 6;
  const ledgerId = (deviceId: string, key: string, generation: number) => sha(`${deviceId}|${key}${generation ? `|g${generation}` : ""}`);
  /** The first generation of this device and moment that has not been recycled: where a start, or a «handled» mark, belongs. */
  async function openGeneration(deviceId: string, key: string): Promise<number> {
    let generation = 0;
    for (; generation < MAX_GENERATIONS; generation++) {
      const seen = await col(LIVE_COLLECTIONS.starts).doc(ledgerId(deviceId, key, generation)).get();
      if (!seen.exists || seen.data()?.recycled !== true) break;
    }
    return generation;
  }
  /** The card of this device and moment was ended on purpose at eight hours: its generation is marked, so the next one may start. */
  async function markRecycled(deviceId: string, key: string) {
    if (!deviceId || !key) return;
    let first = 0;
    for (; first < MAX_GENERATIONS; first++) if (!(await col(LIVE_COLLECTIONS.starts).doc(ledgerId(deviceId, key, first)).get()).exists) break;
    const current = Math.max(first - 1, 0);
    await col(LIVE_COLLECTIONS.starts).doc(ledgerId(deviceId, key, current)).set({ at: now(), recycled: true }, { merge: true });
  }

  async function startOnDevices(startDocs: any[], activityDocs: any[], moments: Moment[], recycled: Set<string> = new Set()) {
    const withCard = new Set(activityDocs.filter((d) => d.data()?.active && !recycled.has(String(d.data()?.deviceId || ""))).map((d) => String(d.data()?.deviceId || "")));
    const ordered = (() => { const p = pickMoments(moments, now()); return p.primary ? [p.primary, ...p.others] : []; })();
    for (const doc of startDocs) {
      const device = doc.data() || {};
      if (!isApnsToken(device.token)) continue; // Android installs are started by the data-only FCM path below.
      if (!device.token || withCard.has(String(device.deviceId))) continue;
      if (now() - Math.max(Number(device.updatedAt || 0), Number(device.usedAt || 0)) > DEVICE_KEY_TTL_MS) { await doc.ref.delete(); continue; }
      // The first moment this phone has not dealt with (it hid, or already started, the ones before it); the others are the «+N».
      const off = new Set(cleanOffKinds(device.offKinds));
      const allowed = ordered.filter((m) => !off.has(m.kind));
      for (const current of allowed) {
        // A card that was recycled after eight hours leaves a mark on its generation; the next generation has its own ledger entry.
        const generation = await openGeneration(String(device.deviceId), current.key);
        if (generation >= MAX_GENERATIONS) continue;
        const ledgerRef = col(LIVE_COLLECTIONS.starts).doc(ledgerId(String(device.deviceId), current.key, generation));
        const role: LiveRole = device.role === "teacher" ? "teacher" : "student";
        const state = liveState(current, device.arabic !== false, false, allowed.length - 1);
        // The one sound of a decisive moment (a returned project): once, at the start, unless the person muted it or it is quiet.
        const sound = alertDue(current, role, now()) && alertVerdict({ kind: current.kind, settings: settingsOf(device), nowMs: now() }) === "alert" && !generation;
        const ledger = {
          id: ledgerRef.id,
          // Transaction rather than create(): the one write that must fail when another instance got there first.
          create: (data: Record<string, unknown>) => store().runTransaction(async (tx: any) => {
            if ((await tx.get(ledgerRef)).exists) throw Object.assign(new Error("exists"), { code: 6 });
            tx.set(ledgerRef, data);
          }),
          delete: () => ledgerRef.delete(),
        };
        const outcome = await startOncePerDevice(ledger, started, { at: now(), by: "server", alerted: sound }, async () => {
          const sent = await deps.sender.sendLiveActivity(String(device.token), liveActivityAps("start", state, { now: now(), role, alert: sound, staleAtS: staleAtSeconds(state, now()) }), { priority: sound ? 10 : 5 });
          if (sent.gone) await doc.ref.delete();
          if (!sent.ok && !sent.skipped && !sent.gone) log("Live Activity start failed", sent.error);
          return { sent: sent.ok };
        });
        // `null` is a moment this phone already has (or hid): the next one may start. A start that was tried ends the look.
        if (outcome !== null) break;
      }
    }
  }

  /** What a wake does for one person. Never throws for a person with nothing registered. */
  async function reconcileUser(user: LiveUser) {
    if (!deps.sender.configured() || !deps.db()) return;
    await deps.ready?.();
    const reg = await registrationsFor(user);
    if (!reg.activities.length && !reg.startTokens.length) return;
    const person = deps.person(user);
    // The person is gone from the server: every card of theirs ends, nothing starts.
    const role: LiveRole = person?.role ?? (user.startsWith("teacher:") ? "teacher" : "student");
    const moments = person ? liveMoments(person.sources, person.role, now()) : [];
    let alive = 0;
    const recycled = new Set<string>();
    const deferred: number[] = [];
    const chosen = new Map(reg.startTokens.map((d: any) => [String(d.data()?.deviceId || ""), d.data()]));
    for (const doc of reg.activities) if (await pushToCard(doc, role, moments, recycled, deferred, chosen.get(String(doc.data()?.deviceId || "")))) alive += 1;
    if (person) await startOnDevices(reg.startTokens, reg.activities, moments, recycled);
    if (deps.sender.sendAndroidLive) await syncAndroidTokens(reg.startTokens, moments, role);
    // Keep the course list fresh (edits find people by it); one write only when it changed.
    if (person) {
      const courses = person.courses.slice(0, MAX_COURSES_PER_USER);
      for (const doc of [...reg.activities, ...reg.startTokens]) {
        const had: string[] = Array.isArray(doc.data()?.courses) ? doc.data().courses : [];
        if (had.length !== courses.length || had.some((c, i) => c !== courses[i])) await doc.ref.set({ courses }, { merge: true });
      }
    }
    const hasActivity = alive > 0;
    const hasStartToken = reg.startTokens.length > 0;
    for (const wake of nextWakes(moments, { hasStartToken, hasActivity, role }, now())) await bookWake(user, wake);
    if (deferred.length) await bookWake(user, { at: Math.ceil(Math.min(...deferred) / 1000) * 1000, kind: "check" });
  }

  /** One FCM data-only card per Android install, refreshed from the same selected moment as iPhone. */
  async function syncAndroidTokens(startDocs: any[], moments: Moment[], role: LiveRole) {
    if (!deps.sender.sendAndroidLive || role !== "student") return;
    const androidMoments = moments.filter((moment) => androidLiveKey(moment));
    const picked = pickMoments(androidMoments, now());
    for (const doc of startDocs) {
      const record = doc.data() || {};
      const token = record.fcmToken;
      if (!validMirasFcmToken(token)) continue;
      if (now() - Math.max(Number(record.updatedAt || 0), Number(record.usedAt || 0)) > DEVICE_KEY_TTL_MS) { await doc.ref.delete(); continue; }
      const moment = picked.primary;
      const key = (moment ? androidLiveKey(moment) : null) || String(record.androidKey || "");
      if (!key) continue;
      const action = moment ? (record.androidKey === key ? "update" : "start") : "end";
      const state = moment ? liveState(moment, record.arabic !== false, false, picked.others.length) : record.androidState as LiveState | undefined;
      if (state && moment) state.kind = key.slice(0, key.indexOf(":")) as LiveState["kind"];
      if (!state) continue;
      const hash = stateHash(action, state, false);
      if (action !== "end" && record.androidHash === hash) continue;
      const expiresAt = action === "end" ? now() + 60_000 : Math.min(now() + 90 * 60_000, (state.end + 978307200) * 1000 + LINGER_S * 1000);
      const data = mirasLiveFcmData(action, key, state, expiresAt);
      if (!data) continue;
      try {
        const result = await deps.sender.sendAndroidLive(token, data, { priority: action === "update" && record.androidHash === hash ? 5 : 10 });
        if (result.gone) { await doc.ref.delete(); continue; }
        if (result.ok && action === "end") { await doc.ref.set({ androidKey: null, androidHash: null, androidState: null }, { merge: true }); continue; }
        if (result.ok) await doc.ref.set({ androidKey: key, androidHash: hash, androidState: state }, { merge: true });
        else if (!result.skipped) log("Android Live FCM failed", result.error);
      } catch (error) { log("Android Live FCM failed", error); }
    }
  }

  /**
   * What the phone needs to draw the person's card when it is open (teachers: the counts only the server holds). Numbers, kinds
   * and times: never a title, a course, a name or a student. The only ids are the opaque ones of the person's own exam or project, inside each key. Nothing is written.
   */
  function momentsFor(user: LiveUser) {
    const person = deps.person(user);
    if (!person) throw new LiveError("FORBIDDEN");
    return liveMoments(person.sources, person.role, now()).map((m) => ({
      key: m.key, kind: m.kind, start: m.startMs, end: m.endMs, due: m.dueMs ?? null, showFrom: m.showFromMs, done: m.doneAtMs,
      n: m.n ?? null, of: m.of ?? null, m: m.m ?? null, cls: m.cls ?? 0, rank: m.rank ?? null, queue: m.queue === true,
    }));
  }

  return {
    registerActivity, unregisterActivity, registerStartToken, removeStartToken, authorizeDevice,
    noteChanged, reconcileUser, registrationsFor, bookWake, forget, momentsFor,
  };
}

export type MirasLive = ReturnType<typeof createMirasLive>;
