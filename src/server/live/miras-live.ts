/**
 * Pure rules of the exam / project Live Activity (the card on the Lock Screen and in the Dynamic Island): which moments
 * a person has, which one the card follows, what is pushed and when the server must look again. Shared by the server's
 * dispatcher and its tests. The same moments, windows and wording are built on the phone by `MirasLiveBuild`
 * (apple/ios/App/App/Screens/Logic/MirasLiveBuild.swift) and on Android by `MirasLiveLogic`; the file
 * `apple/NativeTests/Tests/NativeCoreTests/miras-live-contract.json` is written from THIS file by the tests and decoded by
 * the app's tests, so a field changed on one side only fails one suite.
 *
 * What may reach a Lock Screen: the KIND (exam or project), two moments, «handed in» and a language flag. Never an exam
 * or project title, a course, a name, a grade, a score or an answer. Read only: nothing here writes an academic record.
 */
import { createHash } from "node:crypto";
import { isInProgressSubmission, isReturnedSubmission, latestSubmission, liveEndMs, liveStartMs, parseLiveMs, SAFE_ID } from "../../shared/miras-live-rules";

/** An exam card appears this long before the exam opens. */
export const EXAM_LEAD_S = 3600;
/** iOS ends any activity after eight hours: no card is ever scheduled for longer than this before its end. */
export const WINDOW_MAX_S = 7 * 3600;
/** A project card appears this long before its deadline. */
export const PROJECT_WINDOW_S = 6 * 3600;
/** «Time is over» and «handed in» stay this long, then the card goes. */
export const LINGER_S = 15 * 60;
/** One alert, this long before an exam ends. */
export const ALERT_BEFORE_S = 10 * 60;
/** No alert for an exam shorter than this (it would fire as it opens). */
export const ALERT_MIN_EXAM_S = 20 * 60;
/** Seconds between 1970-01-01 and 2001-01-01: ActivityKit decodes a Date as seconds since 2001. */
export const APPLE_EPOCH_S = 978307200;
/** Most moments looked at for one person. */
export const MAX_MOMENTS = 40;
/** A registration not renewed for this long is dropped. Every registration renews it. */
export const REGISTRATION_TTL_MS = 48 * 3600 * 1000;
/** A device key (and the start token it belongs to) expires after this much real inactivity. */
export const DEVICE_KEY_TTL_MS = 90 * 24 * 3600 * 1000;
export const MAX_ACTIVITIES_PER_USER = 6;
export const MAX_START_TOKENS_PER_USER = 5;
export const MAX_COURSES_PER_USER = 40;

export type LiveKind = "exam" | "project";
export type LiveRole = "student" | "teacher";
/** `student:<id>` or `teacher:<email>`: the key of one person in every registration. */
export type LiveUser = string;

// MARK: - Moments

export type LiveExam = { id?: unknown; open?: unknown; close?: unknown };
export type LiveProject = { id?: unknown; dueDate?: unknown; closeDate?: unknown; myExtensionUntil?: unknown };
export type LiveSubmissionRow = { kind?: unknown; activityId?: unknown; status?: unknown; returnedAt?: unknown; returnNote?: unknown; updatedAt?: unknown; submittedAt?: unknown; returnExceptionUntil?: unknown };
export type LiveSources = { exams: LiveExam[]; projects: LiveProject[]; submissions: LiveSubmissionRow[] };

export type Moment = {
  /** `exam:<id>` / `project:<id>`: an opaque key, the phone computes the same one from its own state. */
  key: string;
  kind: LiveKind;
  /** When the exam opens (null for a project, and for an exam that has no opening time). */
  startMs: number | null;
  endMs: number;
  /** The card is up from here to `endMs` (and lingers after it). */
  showFromMs: number;
  /** The person handed it in (a returned submission does not count); when. */
  doneAtMs: number | null;
};

export const momentKey = (kind: LiveKind, id: string) => `${kind}:${id}`;
export const FOLLOWED = /^(exam|project):[A-Za-z0-9._:-]{1,100}$/;

export const showFromMs = (kind: LiveKind, startMs: number | null, endMs: number): number =>
  kind === "exam"
    ? Math.max(startMs !== null ? startMs - EXAM_LEAD_S * 1000 : -Infinity, endMs - WINDOW_MAX_S * 1000)
    : endMs - PROJECT_WINDOW_S * 1000;

/**
 * Every moment that can still say something, soonest end first. Past ones stay for the linger time (the card says «time is
 * over» for a while); handed-in ones stay as «done» for the same time; anything older is gone.
 *
 * A student's exams and projects are the ones `/api/live/student-state` already filtered to the courses they may see, a
 * teacher's are their own exams (`sources` is built by the server for the person; this file decides nothing about who may
 * see what).
 */
export function liveMoments(sources: LiveSources, role: LiveRole, nowMs: number): Moment[] {
  const subs = sources.submissions ?? [];
  const keep = (endMs: number) => endMs + LINGER_S * 1000 > nowMs;
  const out: Moment[] = [];
  const doneAt = (sub: any): number => parseLiveMs(sub?.submittedAt) || parseLiveMs(sub?.updatedAt) || nowMs;
  for (const e of (sources.exams ?? []).slice(0, 200)) {
    const id = String(e?.id ?? "");
    if (!SAFE_ID.test(id)) continue;
    const endMs = liveEndMs(e?.close);
    if (!endMs) continue;
    const sub = role === "student" ? latestSubmission(subs, "exam", id) : null;
    // Being sat right now: the proctored page owns the screen, so the card steps aside (it is not «handed in»).
    if (sub && isInProgressSubmission(sub)) continue;
    const handedIn = !!sub && !isReturnedSubmission(sub);
    const done = handedIn ? doneAt(sub) : null;
    if (done !== null ? done + LINGER_S * 1000 <= nowMs : !keep(endMs)) continue;
    const startMs = liveStartMs(e?.open) || null;
    out.push({ key: momentKey("exam", id), kind: "exam", startMs, endMs, showFromMs: showFromMs("exam", startMs, endMs), doneAtMs: done });
  }
  if (role === "student") {
    for (const p of (sources.projects ?? []).slice(0, 200)) {
      const id = String(p?.id ?? "");
      if (!SAFE_ID.test(id)) continue;
      const sub = latestSubmission(subs, "project", id);
      const returned = !!sub && isReturnedSubmission(sub);
      const handedIn = !!sub && !returned;
      const close = liveEndMs((p as any)?.closeDate || (p as any)?.dueDate);
      const ext = parseLiveMs(p?.myExtensionUntil);
      let endMs = ext > close && ext > nowMs ? ext : close;
      if (returned) {
        endMs = liveEndMs((p as any)?.dueDate || (p as any)?.closeDate);
        // The teacher's resubmission window after a return: the card follows it while it is still running.
        const until = parseLiveMs(sub?.returnExceptionUntil);
        if (until > nowMs && until > endMs) endMs = until;
      }
      if (!endMs) continue;
      const done = handedIn ? doneAt(sub) : null;
      if (done !== null ? done + LINGER_S * 1000 <= nowMs : !keep(endMs)) continue;
      out.push({ key: momentKey("project", id), kind: "project", startMs: null, endMs, showFromMs: showFromMs("project", null, endMs), doneAtMs: done });
    }
  }
  return out.sort((a, b) => a.endMs - b.endMs).slice(0, MAX_MOMENTS);
}

/** The moment a card started now would follow: inside its window, not over, not handed in; the soonest end first. */
export function currentMoment(moments: Moment[], nowMs: number): Moment | null {
  return moments.find((m) => m.doneAtMs === null && m.showFromMs <= nowMs && nowMs < m.endMs) ?? null;
}

/** The next moment whose window has not opened yet. */
export function nextMoment(moments: Moment[], nowMs: number): Moment | null {
  return moments.filter((m) => m.doneAtMs === null && m.showFromMs > nowMs && m.endMs > nowMs).sort((a, b) => a.showFromMs - b.showFromMs)[0] ?? null;
}

// MARK: - State

/** The card's content state. Dates are seconds since 2001 (Swift's default `Date` coding); every key is always present. */
export type LiveState = { kind: LiveKind; opens: number | null; end: number; arabic: boolean; done: boolean };

export const appleSeconds = (ms: number) => ms / 1000 - APPLE_EPOCH_S;

export function liveState(moment: Moment, arabic: boolean, done = false): LiveState {
  return { kind: moment.kind, opens: moment.startMs === null ? null : appleSeconds(moment.startMs), end: appleSeconds(moment.endMs), arabic, done };
}

// MARK: - What to do with one registered card

export type LivePlan = { event: "update" | "end"; state: LiveState; dismissAtS?: number; follows: string; alert: boolean; opened?: boolean };

/** How long an exam lasts for the alert's purpose (an exam with no opening time counts from the start of its window). */
const examLengthMs = (m: Moment) => m.endMs - (m.startMs ?? m.endMs - WINDOW_MAX_S * 1000);

/** When the ten-minute alert of `moment` falls, or null when it has none: an exam of a student, long enough, not handed in. */
export function alertAtMs(moment: Moment, role: LiveRole): number | null {
  if (role !== "student" || moment.kind !== "exam" || moment.doneAtMs !== null) return null;
  return examLengthMs(moment) >= ALERT_MIN_EXAM_S * 1000 ? moment.endMs - ALERT_BEFORE_S * 1000 : null;
}

/** True when the alert is due for `moment` at `nowMs`: the exam is running and inside its last ten minutes. */
export function alertDue(moment: Moment, role: LiveRole, nowMs: number): boolean {
  const at = alertAtMs(moment, role);
  if (at === null || (moment.startMs !== null && moment.startMs > nowMs)) return false;
  return nowMs >= at && nowMs < moment.endMs;
}

/**
 * `followed` is the moment key the card was started for (the phone says it at registration). The card follows the moment
 * that ends soonest among those inside their window, like the app's own does, with exceptions that END it: the person handed
 * it in (it says «handed in» for a while), the time passed (it says so for a while) and the moment is gone (deleted, or moved
 * out of the window: at once).
 */
export function planLive(followed: string, moments: Moment[], arabic: boolean, role: LiveRole, nowMs: number): LivePlan | null {
  const mine = followed ? moments.find((m) => m.key === followed) : undefined;
  const nowS = Math.floor(nowMs / 1000);
  if (mine && mine.doneAtMs !== null) {
    const until = Math.floor(mine.doneAtMs / 1000) + LINGER_S;
    return { event: "end", state: liveState(mine, arabic, true), dismissAtS: Math.max(nowS, until), follows: followed, alert: false };
  }
  const current = currentMoment(moments, nowMs);
  if (current) {
    const state = liveState(current, arabic);
    // The exam has opened: the card's own words («starts in») were drawn before, so it needs one push to be drawn again.
    const opened = state.opens !== null && (state.opens + APPLE_EPOCH_S) * 1000 <= nowMs;
    return { event: "update", state, follows: current.key, alert: alertDue(current, role, nowMs), opened };
  }
  if (!followed) return null;
  if (mine && mine.endMs <= nowMs) {
    // The time passed and nothing else replaced it: the card says so for a while, then goes.
    return { event: "end", state: liveState(mine, arabic), dismissAtS: Math.max(nowS, Math.floor(mine.endMs / 1000) + LINGER_S), follows: followed, alert: false };
  }
  // Gone: deleted, or moved far away.
  const base: Moment = mine ?? { key: followed, kind: followed.startsWith("project:") ? "project" : "exam", startMs: null, endMs: nowMs, showFromMs: nowMs, doneAtMs: null };
  return { event: "end", state: liveState(base, arabic), dismissAtS: nowS, follows: followed, alert: false };
}

export type PushRecord = { lastPushHash?: string | null; alertedKey?: string | null; lastOpened?: boolean | null };
export type PushDecision = { priority: 5 | 10; hash: string; alert: boolean; opened: boolean };

/** `opened` joins the hash only when true, so a card that has not opened keeps the hash it always had. */
export const stateHash = (event: string, state: LiveState, alert: boolean, opened = false) =>
  createHash("sha256").update(JSON.stringify(opened ? { event, state, alert, opened } : { event, state, alert })).digest("hex");

/**
 * Whether to send `plan` now. The card's own timer runs by itself and its stale date is the end, so an unchanged state is
 * never repeated. A changed time, a hand-in, an end, the moment an exam opens and the ten-minute alert go at priority 10 (they matter now); nothing
 * else is ever pushed, so priority 5 only covers a changed language.
 */
export function decideLive(record: PushRecord, plan: LivePlan, previousEnd: number | null): PushDecision | null {
  const alert = plan.alert && record.alertedKey !== plan.follows;
  const opened = plan.opened === true;
  const hash = stateHash(plan.event, plan.state, alert, opened);
  if (record.lastPushHash === hash) return null;
  const justOpened = opened && !record.lastOpened;
  const important = alert || justOpened || plan.event === "end" || previousEnd === null || previousEnd !== plan.state.end || plan.state.done;
  return { priority: important ? 10 : 5, hash, alert, opened };
}

/** The words of the one alert: generic, no name, no title, no course. No sound is requested (nothing is spoken or played). */
export const ALERT_TEXT = {
  ar: { title: "مِراس", body: "باقي 10 دقائق على نهاية الاختبار" },
  en: { title: "Miras", body: "10 minutes left in the exam" },
} as const;

/** The `aps` dictionary of one Live Activity push (Apple: «Starting and updating Live Activities with push notifications»). */
export function liveActivityAps(
  event: "start" | "update" | "end",
  state: LiveState,
  options: { now?: number; dismissAtS?: number; alert?: boolean; role?: LiveRole } = {},
): Record<string, unknown> {
  const timestamp = Math.floor((options.now ?? Date.now()) / 1000);
  const aps: Record<string, unknown> = { timestamp, event, "content-state": state };
  if (event === "end") {
    aps["dismissal-date"] = options.dismissAtS ?? timestamp;
  } else {
    // The card is «stale» at its end itself; before that it never needs refreshing, the timer is the system's own.
    aps["stale-date"] = Math.max(timestamp + 1, Math.floor(state.end + APPLE_EPOCH_S));
    aps["relevance-score"] = state.kind === "exam" ? 90 : 60;
  }
  if (event === "start") {
    aps["attributes-type"] = "MirasLiveAttributes";
    aps.attributes = { role: options.role ?? "student" };
    // iOS 18+: the system then hands the app an update token for the card it started.
    aps["input-push-token"] = 1;
  }
  if (options.alert && event === "update") aps.alert = state.arabic ? ALERT_TEXT.ar : ALERT_TEXT.en;
  return aps;
}

// MARK: - Wake-ups

export type Wake = { at: number; kind: "start" | "open" | "end" | "alert" | "check" };

/** The slot a heartbeat lands on: a wake booked twice in the same slot is one task. */
export const HEARTBEAT_SLOT_MS = 10 * 60 * 1000;
/** While a card is up the server looks again about this often (an edit made elsewhere is caught here at the latest). */
export const HEARTBEAT_EVERY_MS = 30 * 60 * 1000;
/** Cloud Tasks books at most 30 days ahead. */
export const MAX_BOOK_AHEAD_MS = 29 * 24 * 3600 * 1000;

/**
 * The moments the server must look again without any write: when the next window opens (for people with a start token), the
 * alert and the end of the moment a card follows, and about every 30 minutes while a card is up.
 */
export function nextWakes(moments: Moment[], opts: { hasStartToken: boolean; hasActivity: boolean; role: LiveRole }, nowMs: number): Wake[] {
  const wakes: Wake[] = [];
  const next = nextMoment(moments, nowMs);
  if (next && opts.hasStartToken) wakes.push({ at: next.showFromMs + 2000, kind: "start" });
  if (opts.hasActivity) {
    const target = currentMoment(moments, nowMs) ?? next;
    if (target) {
      // The card's «starts in» was drawn when it was pushed; one push when the exam opens makes it say «ends in».
      if (target.startMs !== null && target.startMs > nowMs) wakes.push({ at: target.startMs + 2000, kind: "open" });
      wakes.push({ at: target.endMs + 2000, kind: "end" });
      const alertAt = alertAtMs(target, opts.role);
      if (alertAt !== null) wakes.push({ at: alertAt + 2000, kind: "alert" });
    }
    wakes.push({ at: (Math.floor((nowMs + HEARTBEAT_EVERY_MS) / HEARTBEAT_SLOT_MS) + 1) * HEARTBEAT_SLOT_MS, kind: "check" });
  }
  return wakes
    .filter((w) => w.at > nowMs && w.at - nowMs <= MAX_BOOK_AHEAD_MS)
    .map((w) => ({ ...w, at: Math.ceil(w.at / 1000) * 1000 }));
}

export const sha = (value: string) => createHash("sha256").update(value).digest("hex");

/** A Cloud Tasks name: letters, digits, hyphen and underscore only; the person is a hash, never an id or an email. */
export const wakeTaskName = (user: LiveUser, wake: Wake) => `miras-live-${sha(user).slice(0, 24)}-${wake.kind}-${Math.floor(wake.at / 1000)}`;

// MARK: - Tokens and registrations

export const APNS_HEX = /^[0-9a-fA-F]{64,200}$/;
export const isApnsToken = (value: unknown): value is string => typeof value === "string" && APNS_HEX.test(value);
const SAFE_DEVICE = /^[A-Za-z0-9._:-]{8,120}$/;
export const isSafeId = (value: unknown): value is string => typeof value === "string" && SAFE_DEVICE.test(value);

export const cleanOffset = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(-14 * 3600, Math.min(14 * 3600, Math.trunc(n))) : 0;
};

export type RegisterInput = { activityId: unknown; token: unknown; deviceId: unknown; arabic?: unknown; follows?: unknown };

/** Cleans a registration body; null when it cannot be one. */
export function cleanRegistration(input: RegisterInput) {
  if (!isSafeId(input.activityId) || !isApnsToken(input.token) || !isSafeId(input.deviceId)) return null;
  const follows = String(input.follows ?? "");
  return {
    activityId: input.activityId,
    token: input.token.toLowerCase(),
    deviceId: input.deviceId,
    arabic: !(input.arabic === false || input.arabic === "false"),
    followed: FOLLOWED.test(follows) ? follows : "",
  };
}
