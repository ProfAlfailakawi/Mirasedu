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
/** A project card appears this long before its deadline (the plan's 24 hours; a card is recycled every `CARD_LIFE_S`, see below). */
export const PROJECT_WINDOW_S = 24 * 3600;
/**
 * iOS ends any Live Activity after eight hours. A longer window is therefore a chain of cards: a card older than this is
 * ended on purpose (dismissed at once) and the next one is started by the push-to-start token. The heartbeat is every
 * 30 minutes, so the recycle lands between this age and this age plus 30 minutes, still under eight hours.
 */
/** A recycled card stays this long after its end push: the phone then sees `.ended` before `.dismissed`, which the kit never takes for a swipe. */
export const RECYCLE_DISMISS_DELAY_S = 30;
export const CARD_LIFE_S = 7 * 3600 + 15 * 60;
/** A teacher's «waiting for marking» card follows a project for this long after its deadline, and ends sooner when nothing waits. */
export const GRADING_DAYS = 7;
/** A teacher's «grades not released» card follows a closed exam for this long. */
export const GRADES_DAYS = 3;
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

/**
 * The kinds of card, static labels (also the keys of the hide memory, the settings and the counters on the phone).
 * Student: `exam`, `project`, `returned`, `extension`. Teacher: `exam` (with how many sit it), `handins`, `grading`, `grades`.
 */
export type LiveKind = "exam" | "project" | "returned" | "extension" | "handins" | "grading" | "grades";
/** The charter's general order: what ends soonest, then what needs the person, then what they only follow. */
export type PriorityClass = 0 | 1 | 2;
/** The role's written order inside a class (charter section 6.1): lower first. */
export const KIND_RANK: Record<LiveKind, number> = { returned: 1, exam: 2, project: 3, extension: 4, handins: 3, grading: 4, grades: 5 };
/** Kinds that have a decisive moment (the only ones that may make a sound). */
export const DECISIVE_KINDS: readonly LiveKind[] = ["exam", "returned"];
export type LiveRole = "student" | "teacher";
/** `student:<id>` or `teacher:<email>`: the key of one person in every registration. */
export type LiveUser = string;

// MARK: - Moments

export type LiveExam = { id?: unknown; open?: unknown; close?: unknown; courseCode?: unknown; review?: unknown };
export type LiveProject = { id?: unknown; dueDate?: unknown; closeDate?: unknown; myExtensionUntil?: unknown; courseCode?: unknown; lateAttempts?: unknown };
export type LiveSubmissionRow = {
  kind?: unknown; activityId?: unknown; status?: unknown; returnedAt?: unknown; returnNote?: unknown; updatedAt?: unknown; submittedAt?: unknown;
  returnExceptionUntil?: unknown; studentId?: unknown; grade?: unknown; score?: unknown; visibleGrade?: unknown;
  isCheating?: unknown; isForcedExit?: unknown; hasViolation?: unknown;
};
/** `enrolled` (teacher only): how many students follow each course the teacher's projects belong to. */
export type LiveSources = { exams: LiveExam[]; projects: LiveProject[]; submissions: LiveSubmissionRow[]; enrolled?: Record<string, number> };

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
  /** True when `doneAtMs` is a time the submission really carries (not the compute time): only then does the push state carry `doneAt`. */
  doneReal?: boolean;
  /** A project's due date when it is earlier than its close (the «accepted lateness» zone runs from here to `endMs`). */
  dueMs?: number | null;
  /** Counts a teacher's card carries: how many sit the exam / handed in / wait for marking; of how many; and a second count (flagged, late). */
  n?: number | null;
  of?: number | null;
  m?: number | null;
  /** The charter's class and the role's written rank; absent means `0` and `KIND_RANK[kind]`. */
  cls?: PriorityClass;
  rank?: number;
  /** A queue has no time of its own: it sorts after what ends, inside its class. */
  queue?: boolean;
};

export const momentKey = (kind: LiveKind, id: string) => `${kind}:${id}`;
export const FOLLOWED = /^(exam|project|returned|extension|handins|grading|grades):[A-Za-z0-9._:-]{1,100}$/;

export const showFromMs = (kind: LiveKind, startMs: number | null, endMs: number): number =>
  kind === "exam"
    ? Math.max(startMs !== null ? startMs - EXAM_LEAD_S * 1000 : -Infinity, endMs - WINDOW_MAX_S * 1000)
    : endMs - PROJECT_WINDOW_S * 1000;

const DAY_MS = 24 * 3600_000;
const truthy = (v: unknown) => v === true || v === "true" || v === 1;
/** Hand-ins of one student count once, whoever's row it is: the student id is the identity (never leaves the server). */
const sid = (s: LiveSubmissionRow) => String(s?.studentId ?? "");
const ofActivity = (subs: LiveSubmissionRow[], kind: string, id: string) =>
  subs.filter((s) => String(s?.kind ?? "").toLowerCase() === kind && String(s?.activityId ?? "") === id);
/** A student's latest row of an activity, one per student. */
export function latestPerStudent(rows: LiveSubmissionRow[]): LiveSubmissionRow[] {
  const best = new Map<string, LiveSubmissionRow>();
  for (const r of rows) {
    const k = sid(r);
    if (!k) continue;
    const have = best.get(k);
    if (!have || (parseLiveMs(r?.updatedAt) || 0) >= (parseLiveMs(have?.updatedAt) || 0)) best.set(k, r);
  }
  return [...best.values()];
}
/** The teacher's «waiting for marking»: handed in (not returned, not being sat) and with no grade yet (the phone's `waitingForGrade`). */
export const waitingForMark = (s: LiveSubmissionRow) =>
  !isReturnedSubmission(s) && !isInProgressSubmission(s) && !String(s?.visibleGrade ?? "").trim() && !String(s?.grade ?? s?.score ?? "").trim();
const flagged = (s: LiveSubmissionRow) => truthy(s?.isCheating) || truthy(s?.isForcedExit) || truthy(s?.hasViolation);
const gradesReleased = (e: LiveExam) => {
  const review: any = (e as any)?.review || {};
  return review.showGrade === true || review.gradesReleased === true;
};

/**
 * Every moment that can still say something, soonest end first. Past ones stay for the linger time (the card says «time is
 * over» for a while); handed-in ones stay as «done» for the same time; anything older is gone.
 *
 * A student's exams and projects are the ones `/api/live/student-state` already filtered to the courses they may see; a
 * teacher's are their own exams and projects (`sources` is built by the server for the person; this file decides nothing about
 * who may see what). Counts (how many sit, hand in, wait) are numbers only: no student id, name or answer leaves this file.
 */
export function liveMoments(sources: LiveSources, role: LiveRole, nowMs: number): Moment[] {
  const subs = sources.submissions ?? [];
  const keep = (endMs: number) => endMs + LINGER_S * 1000 > nowMs;
  const out: Moment[] = [];
  const realDoneAt = (sub: any): number => parseLiveMs(sub?.submittedAt) || parseLiveMs(sub?.updatedAt) || 0;
  const doneAt = (sub: any): number => realDoneAt(sub) || nowMs;   // the fallback only keeps the card; it is never pushed as the hand-in time
  for (const e of (sources.exams ?? []).slice(0, 200)) {
    const id = String(e?.id ?? "");
    if (!SAFE_ID.test(id)) continue;
    const endMs = liveEndMs(e?.close);
    if (!endMs) continue;
    const startMs = liveStartMs(e?.open) || null;
    if (role === "teacher") {
      // A teacher's own exam: opens, runs (with how many sit it now) and closes; then, until the grades are released, a queue card.
      const sitting = latestPerStudent(ofActivity(subs, "exam", id)).filter(isInProgressSubmission);
      const running = startMs === null || startMs <= nowMs;
      if (keep(endMs)) {
        out.push({
          key: momentKey("exam", id), kind: "exam", startMs, endMs, showFromMs: showFromMs("exam", startMs, endMs), doneAtMs: null,
          n: running && endMs > nowMs && sitting.length ? sitting.length : null,
          m: running && endMs > nowMs && sitting.length ? sitting.filter(flagged).length : null,
        });
      }
      const handed = latestPerStudent(ofActivity(subs, "exam", id)).filter((s) => !isInProgressSubmission(s) && !isReturnedSubmission(s));
      const gradesEnd = endMs + GRADES_DAYS * DAY_MS;
      if (nowMs >= endMs + LINGER_S * 1000 && nowMs < gradesEnd && handed.length > 0 && !gradesReleased(e)) {
        out.push({ key: momentKey("grades", id), kind: "grades", startMs: null, endMs: gradesEnd, showFromMs: endMs + LINGER_S * 1000, doneAtMs: null, n: handed.length, cls: 1, queue: true });
      }
      continue;
    }
    const sub = latestSubmission(subs, "exam", id);
    // Being sat right now: the proctored page owns the screen, so the card steps aside (it is not «handed in»).
    if (sub && isInProgressSubmission(sub)) continue;
    const handedIn = !!sub && !isReturnedSubmission(sub);
    const done = handedIn ? doneAt(sub) : null;
    if (done !== null ? done + LINGER_S * 1000 <= nowMs : !keep(endMs)) continue;
    out.push({ key: momentKey("exam", id), kind: "exam", startMs, endMs, showFromMs: showFromMs("exam", startMs, endMs), doneAtMs: done, ...(done !== null && realDoneAt(sub) ? { doneReal: true } : {}) });
  }
  if (role === "teacher") {
    for (const p of (sources.projects ?? []).slice(0, 200)) {
      const id = String(p?.id ?? "");
      if (!SAFE_ID.test(id)) continue;
      const dueMs = liveEndMs((p as any)?.dueDate || (p as any)?.closeDate);
      if (!dueMs) continue;
      const rows = latestPerStudent(ofActivity(subs, "project", id));
      const handed = rows.filter((s) => !isInProgressSubmission(s) && !isReturnedSubmission(s));
      const total = Number(sources.enrolled?.[String(p?.courseCode ?? "")] ?? 0);
      if (nowMs < dueMs) {
        out.push({ key: momentKey("handins", id), kind: "handins", startMs: null, endMs: dueMs, showFromMs: dueMs - PROJECT_WINDOW_S * 1000, doneAtMs: null,
          n: handed.length, of: total > 0 ? Math.max(total, handed.length) : null });
      } else if (nowMs < dueMs + GRADING_DAYS * DAY_MS) {
        const waiting = handed.filter(waitingForMark).length;
        const late = Array.isArray((p as any)?.lateAttempts) ? (p as any).lateAttempts.length : 0;
        if (waiting > 0 || late > 0) {
          out.push({ key: momentKey("grading", id), kind: "grading", startMs: null, endMs: dueMs + GRADING_DAYS * DAY_MS, showFromMs: dueMs, doneAtMs: null,
            n: waiting, m: late > 0 ? late : null, cls: 1, queue: true });
        }
      }
    }
    return out.sort(momentOrder).slice(0, MAX_MOMENTS);
  }
  for (const p of (sources.projects ?? []).slice(0, 200)) {
    const id = String(p?.id ?? "");
    if (!SAFE_ID.test(id)) continue;
    const sub = latestSubmission(subs, "project", id);
    const returned = !!sub && isReturnedSubmission(sub);
    const handedIn = !!sub && !returned;
    const closeMs = liveEndMs((p as any)?.closeDate || (p as any)?.dueDate);
    const dueRaw = liveEndMs((p as any)?.dueDate);
    const ext = parseLiveMs(p?.myExtensionUntil);
    const extActive = closeMs > 0 && ext > closeMs && ext > nowMs;
    // The teacher's resubmission window after a return: its own card («أُرجع لك»), which replaces the project's while it runs.
    const until = returned ? parseLiveMs(sub?.returnExceptionUntil) : 0;
    if (returned && until > nowMs) {
      const endMs = Math.max(until, closeMs || 0);
      const backAt = parseLiveMs(sub?.returnedAt) || parseLiveMs(sub?.updatedAt) || nowMs;
      out.push({ key: `returned:${id}:${Math.floor(until / 1000)}`, kind: "returned", startMs: null, endMs, showFromMs: Math.min(nowMs, Math.max(backAt, endMs - PROJECT_WINDOW_S * 1000)), doneAtMs: null });
      continue;
    }
    const endMs = closeMs;
    if (!endMs) continue;
    const done = handedIn ? doneAt(sub) : null;
    // Once the project has closed and the person has a private extension, the extension's card replaces «time is over».
    const alive = done !== null ? done + LINGER_S * 1000 > nowMs : keep(endMs);
    if (alive && !(extActive && done === null && nowMs >= endMs)) {
      out.push({ key: momentKey("project", id), kind: "project", startMs: null, endMs, showFromMs: showFromMs("project", null, endMs), doneAtMs: done, ...(done !== null && realDoneAt(sub) ? { doneReal: true } : {}),
        dueMs: dueRaw > 0 && dueRaw < endMs ? dueRaw : null });
    }
    if (extActive && done === null) {
      out.push({ key: `extension:${id}:${Math.floor(ext / 1000)}`, kind: "extension", startMs: null, endMs: ext, showFromMs: endMs, doneAtMs: null });
    }
  }
  return out.sort(momentOrder).slice(0, MAX_MOMENTS);
}

const momentOrder = (a: Moment, b: Moment) => a.endMs - b.endMs || a.key.localeCompare(b.key);

// MARK: - The calm engine (the kit's `LivePriorityEngine`, ported; the contract file proves both give the same pick)

const classOf = (m: Moment): PriorityClass => m.cls ?? 0;
const rankOf = (m: Moment) => m.rank ?? KIND_RANK[m.kind];
/** A total order: class, then the earlier end (a queue has none and goes last), then the role's rank, then the key. */
export function isBefore(a: Moment, b: Moment): boolean {
  if (classOf(a) !== classOf(b)) return classOf(a) < classOf(b);
  const x = a.queue ? null : a.endMs, y = b.queue ? null : b.endMs;
  if (x !== null && y !== null && x !== y) return x < y;
  if (x !== null && y === null) return true;
  if (x === null && y !== null) return false;
  if (rankOf(a) !== rankOf(b)) return rankOf(a) < rankOf(b);
  if (a.key !== b.key) return a.key < b.key;
  return a.kind < b.kind;
}

export type LivePickResult = { primary: Moment | null; others: Moment[] };
/** Exactly one primary, and the others behind it («و2 غيرها»). `allowing` drops what a device hid or switched off. */
export function pickMoments(moments: Moment[], nowMs: number, allowing: (m: Moment) => boolean = () => true): LivePickResult {
  const current = moments.filter((m) => m.doneAtMs === null && m.showFromMs <= nowMs && nowMs < m.endMs && allowing(m));
  const ordered = [...current].sort((a, b) => (isBefore(a, b) ? -1 : isBefore(b, a) ? 1 : 0));
  return { primary: ordered[0] ?? null, others: ordered.slice(1) };
}

/** The moment a card started now would follow: the engine's pick. */
export function currentMoment(moments: Moment[], nowMs: number): Moment | null {
  return pickMoments(moments, nowMs).primary;
}

/** The next moment whose window has not opened yet. */
export function nextMoment(moments: Moment[], nowMs: number): Moment | null {
  return moments.filter((m) => m.doneAtMs === null && m.showFromMs > nowMs && m.endMs > nowMs).sort((a, b) => a.showFromMs - b.showFromMs)[0] ?? null;
}

// MARK: - State

/**
 * The card's content state. Dates are seconds since 2001 (Swift's default `Date` coding). `kind`, `opens`, `end`, `arabic`
 * and `done` are always present; `due`, `n`, `of`, `m`, `more` and `doneAt` only when they have a value (an older build ignores them).
 */
export type LiveState = {
  kind: LiveKind; opens: number | null; end: number; arabic: boolean; done: boolean;
  due?: number; n?: number; of?: number; m?: number; more?: number;
  /** When the person handed it in (seconds since 2001), on a «handed in» state only: the app's one celebration needs the real time. */
  doneAt?: number;
};

export const appleSeconds = (ms: number) => ms / 1000 - APPLE_EPOCH_S;
const count = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.trunc(v), 99_999) : undefined);

export function liveState(moment: Moment, arabic: boolean, done = false, more = 0): LiveState {
  const state: LiveState = { kind: moment.kind, opens: moment.startMs === null ? null : appleSeconds(moment.startMs), end: appleSeconds(moment.endMs), arabic, done };
  if (moment.dueMs) state.due = appleSeconds(moment.dueMs);
  if (done && moment.doneReal && moment.doneAtMs) state.doneAt = appleSeconds(moment.doneAtMs);
  const n = count(moment.n), of = count(moment.of), m = count(moment.m), others = count(more);
  if (n !== undefined) state.n = n;
  if (of !== undefined) state.of = of;
  if (m !== undefined) state.m = m;
  if (others) state.more = others;
  return state;
}

/**
 * The phase a card is in when its words change without any field changing: an exam that has opened (it said «starts in»), a
 * project past its due date (it was counting to the due date, it now counts to the close). Pushed once, when it changes.
 */
export function momentPhase(m: Moment, nowMs: number): number {
  if (m.kind === "exam") return m.startMs !== null && m.startMs <= nowMs ? 1 : 0;
  if (m.kind === "project") return m.dueMs && m.dueMs <= nowMs ? 1 : 0;
  return 0;
}

// MARK: - What to do with one registered card

export type LivePlan = { event: "update" | "end"; state: LiveState; dismissAtS?: number; follows: string; alert: boolean; opened?: boolean; phase?: number; alertKind?: LiveKind; recycle?: boolean };

/** How long an exam lasts for the alert's purpose (an exam with no opening time counts from the start of its window). */
const examLengthMs = (m: Moment) => m.endMs - (m.startMs ?? m.endMs - WINDOW_MAX_S * 1000);

/** When the ten-minute alert of `moment` falls, or null when it has none: an exam of a student, long enough, not handed in. */
export function alertAtMs(moment: Moment, role: LiveRole): number | null {
  if (role !== "student" || moment.kind !== "exam" || moment.doneAtMs !== null) return null;
  return examLengthMs(moment) >= ALERT_MIN_EXAM_S * 1000 ? moment.endMs - ALERT_BEFORE_S * 1000 : null;
}

/**
 * True when the decisive moment is on for `moment` at `nowMs`: an exam running and inside its last ten minutes (a student's),
 * or a project that was just returned to its student (one alert, when the card first follows it).
 */
export function alertDue(moment: Moment, role: LiveRole, nowMs: number): boolean {
  if (role === "student" && moment.kind === "returned") return moment.doneAtMs === null && nowMs >= moment.showFromMs && nowMs < moment.endMs;
  const at = alertAtMs(moment, role);
  if (at === null || (moment.startMs !== null && moment.startMs > nowMs)) return false;
  return nowMs >= at && nowMs < moment.endMs;
}

/**
 * `followed` is the moment key the card was started for (the phone says it at registration). The card follows the engine's
 * pick among the moments inside their window (the soonest end first, as the app's own does), with exceptions that END it: the
 * person handed it in (it says «handed in» for a while), the time passed (it says so for a while), the moment is gone (deleted,
 * or moved out of the window: at once) and the card is older than eight hours' worth (`cardAgeMs`: recycled, see CARD_LIFE_S).
 */
export function planLive(followed: string, moments: Moment[], arabic: boolean, role: LiveRole, nowMs: number, opts: { cardAgeMs?: number; allowing?: (m: Moment) => boolean } = {}): LivePlan | null {
  const mine = followed ? moments.find((m) => m.key === followed) : undefined;
  const nowS = Math.floor(nowMs / 1000);
  if (mine && mine.doneAtMs !== null) {
    const until = Math.floor(mine.doneAtMs / 1000) + LINGER_S;
    return { event: "end", state: liveState(mine, arabic, true), dismissAtS: Math.max(nowS, until), follows: followed, alert: false };
  }
  const pick = pickMoments(moments, nowMs, opts.allowing);
  const current = pick.primary;
  if (current) {
    const state = liveState(current, arabic, false, pick.others.length);
    const phase = momentPhase(current, nowMs);
    // Eight hours is the system's limit: a card nearing it is ended now and the next is started by the push-to-start token.
    if (opts.cardAgeMs !== undefined && opts.cardAgeMs >= CARD_LIFE_S * 1000) {
      return { event: "end", state, dismissAtS: nowS + RECYCLE_DISMISS_DELAY_S, follows: current.key, alert: false, recycle: true };
    }
    return { event: "update", state, follows: current.key, alert: alertDue(current, role, nowMs), opened: current.kind === "exam" && phase === 1, phase, alertKind: current.kind };
  }
  if (!followed) return null;
  if (mine && mine.endMs <= nowMs) {
    // The time passed and nothing else replaced it: the card says so for a while, then goes.
    return { event: "end", state: liveState(mine, arabic), dismissAtS: Math.max(nowS, Math.floor(mine.endMs / 1000) + LINGER_S), follows: followed, alert: false };
  }
  // Gone: deleted, or moved far away.
  const kind = (followed.split(":")[0] as LiveKind);
  const base: Moment = mine ?? { key: followed, kind: kind in KIND_RANK ? kind : "exam", startMs: null, endMs: nowMs, showFromMs: nowMs, doneAtMs: null };
  return { event: "end", state: liveState(base, arabic), dismissAtS: nowS, follows: followed, alert: false };
}

export type PushRecord = { lastPushHash?: string | null; alertedKey?: string | null; lastOpened?: boolean | null; lastPhase?: number | null };
export type PushDecision = { priority: 5 | 10; hash: string; alert: boolean; opened: boolean; phase: number };

/** `phase` joins the hash only when above zero, so a card that has not changed phase keeps the hash it always had. */
export const stateHash = (event: string, state: LiveState, alert: boolean, phase = 0) =>
  createHash("sha256").update(JSON.stringify(phase > 0 ? { event, state, alert, opened: true, ...(phase > 1 ? { phase } : {}) } : { event, state, alert })).digest("hex");

/**
 * Whether to send `plan` now. The card's own timer runs by itself and its stale date is the end, so an unchanged state is
 * never repeated. Priority 10 (budgeted by the system) goes only to what is decisive and time-bound: the one alert, the
 * moment an exam opens, a changed end, a hand-in and an end. Everything else (a changed count, the «+N» chip, a project crossing
 * its due date, a language) is a silent update at priority 5.
 */
export function decideLive(record: PushRecord, plan: LivePlan, previousEnd: number | null): PushDecision | null {
  const alert = plan.alert && record.alertedKey !== plan.follows;
  const phase = plan.phase ?? (plan.opened ? 1 : 0);
  const hash = stateHash(plan.event, plan.state, alert, phase);
  if (record.lastPushHash === hash) return null;
  const before = record.lastPhase ?? (record.lastOpened ? 1 : 0);
  const justOpened = plan.opened === true && phase > before;
  const important = alert || justOpened || plan.event === "end" || previousEnd === null || previousEnd !== plan.state.end || plan.state.done;
  return { priority: important ? 10 : 5, hash, alert, opened: plan.opened === true, phase };
}

/** The words of the one alert per kind: generic, no name, no title, no course. No sound is requested (nothing is spoken or played). */
export const ALERT_TEXT = {
  ar: { title: "مِراس", body: "باقي 10 دقائق على نهاية الاختبار" },
  en: { title: "Miras", body: "10 minutes left in the exam" },
} as const;
export const RETURNED_ALERT_TEXT = {
  ar: { title: "مِراس", body: "أُعيد إليك تسليمك لتعديله" },
  en: { title: "Miras", body: "A submission was returned to you" },
} as const;

// MARK: - Rule 9 and rule 3: one sound, and not at quiet hours (the kit's `LiveAlertPolicy.verdict`, ported)

export type LiveQuiet = { on: boolean; startMinute: number; endMinute: number };
export type AlertSettings = { mute: string[]; quiet: LiveQuiet; tzOffsetS: number };
export const DEFAULT_ALERT_SETTINGS: AlertSettings = { mute: [], quiet: { on: false, startMinute: 22 * 60, endMinute: 7 * 60 }, tzOffsetS: 0 };
const minuteOfDay = (m: number) => ((m % 1440) + 1440) % 1440;
export function isQuietAt(q: LiveQuiet, nowMs: number, tzOffsetS: number): boolean {
  if (!q.on) return false;
  const s = minuteOfDay(q.startMinute), e = minuteOfDay(q.endMinute);
  if (s === e) return false;
  const local = new Date(nowMs + tzOffsetS * 1000);
  const m = local.getUTCHours() * 60 + local.getUTCMinutes();
  return s < e ? m >= s && m < e : m >= s || m < e;
}
export type AlertVerdict = "alert" | "notDecisive" | "kindMuted" | "quietHours";
export function alertVerdict(input: { kind: LiveKind; settings: AlertSettings; nowMs: number }): AlertVerdict {
  if (!DECISIVE_KINDS.includes(input.kind)) return "notDecisive";
  if (input.settings.mute.includes(input.kind)) return "kindMuted";
  if (isQuietAt(input.settings.quiet, input.nowMs, input.settings.tzOffsetS)) return "quietHours";
  return "alert";
}
/** What a phone sends with its registration: `mute` (kinds whose sound is off), `quiet` («1320-420» minutes, or empty), `tz` (seconds east of UTC). */
export function cleanAlertSettings(input: { mute?: unknown; quiet?: unknown; tz?: unknown }): AlertSettings {
  const mute = (Array.isArray(input.mute) ? input.mute : typeof input.mute === "string" ? input.mute.split(",") : [])
    .map((k) => String(k).trim()).filter((k) => (DECISIVE_KINDS as readonly string[]).includes(k)).slice(0, 8);
  const q = /^(\d{1,4})-(\d{1,4})$/.exec(String(input.quiet ?? ""));
  const quiet: LiveQuiet = q ? { on: true, startMinute: minuteOfDay(+q[1]), endMinute: minuteOfDay(+q[2]) } : { ...DEFAULT_ALERT_SETTINGS.quiet };
  return { mute: [...new Set(mute)], quiet, tzOffsetS: cleanOffset(input.tz) };
}

/** The `aps` dictionary of one Live Activity push (Apple: «Starting and updating Live Activities with push notifications»). */
export function liveActivityAps(
  event: "start" | "update" | "end",
  state: LiveState,
  options: { now?: number; dismissAtS?: number; alert?: boolean; role?: LiveRole; staleAtS?: number } = {},
): Record<string, unknown> {
  const timestamp = Math.floor((options.now ?? Date.now()) / 1000);
  const aps: Record<string, unknown> = { timestamp, event, "content-state": state };
  if (event === "end") {
    aps["dismissal-date"] = options.dismissAtS ?? timestamp;
  } else {
    // The card is «stale» at its end itself; a count goes stale sooner (`staleAtS`) so an old number is drawn as old.
    aps["stale-date"] = Math.max(timestamp + 1, options.staleAtS ?? Math.floor(state.end + APPLE_EPOCH_S));
    aps["relevance-score"] = state.kind === "exam" || state.kind === "returned" ? 90 : state.kind === "project" || state.kind === "extension" ? 60 : 40;
  }
  if (event === "start") {
    aps["attributes-type"] = "MirasLiveAttributes";
    aps.attributes = { role: options.role ?? "student" };
    // iOS 18+: the system then hands the app an update token for the card it started.
    aps["input-push-token"] = 1;
  }
  if (options.alert && (event === "update" || event === "start")) {
    aps.alert = state.kind === "returned" ? (state.arabic ? RETURNED_ALERT_TEXT.ar : RETURNED_ALERT_TEXT.en) : state.arabic ? ALERT_TEXT.ar : ALERT_TEXT.en;
  }
  return aps;
}

/** A count is only as fresh as the last push: it is drawn as old after this long without one (the heartbeat is 30 minutes). */
export const COUNT_STALE_S = 35 * 60;
/** The same count is told again after this long (every heartbeat of a count card is later than this), so it is never drawn as old while the server is looking. */
export const COUNT_REFRESH_S = 9 * 60;
/** A count-only change is held back until this long after the last push (an exam in progress changes the count every few seconds). */
export const COUNT_MIN_GAP_S = 3 * 60;
export const COUNT_KINDS: readonly LiveKind[] = ["handins", "grading", "grades"];
export const hasCounts = (state: LiveState) => state.n !== undefined;
/** The stale date (seconds since 1970) to push with a state: the end, or sooner for a card that carries counts. */
export function staleAtSeconds(state: LiveState, nowMs: number): number {
  const end = Math.floor(state.end + APPLE_EPOCH_S);
  return hasCounts(state) ? Math.min(end, Math.floor(nowMs / 1000) + COUNT_STALE_S) : end;
}

// MARK: - Wake-ups

export type Wake = { at: number; kind: "start" | "open" | "end" | "alert" | "check" | "zone" };

/** The slot a heartbeat lands on: a wake booked twice in the same slot is one task. */
export const HEARTBEAT_SLOT_MS = 10 * 60 * 1000;
/** While a card is up the server looks again about this often (an edit made elsewhere is caught here at the latest). */
export const HEARTBEAT_EVERY_MS = 30 * 60 * 1000;
/** A record with no course code is nobody's: it never reaches a teacher's lock screen. */
export const withCourse = <T extends { courseCode?: unknown }>(rows: T[]): T[] => rows.filter((r) => String(r?.courseCode ?? "").trim() !== "");
/** The heartbeat of a card that carries a count (see COUNT_STALE_S). */
export const COUNT_HEARTBEAT_EVERY_MS = 10 * 60 * 1000;
/** Cloud Tasks books at most 30 days ahead. */
export const MAX_BOOK_AHEAD_MS = 29 * 24 * 3600 * 1000;

/**
 * The moments the server must look again without any write: when the next window opens (for people with a start token), the
 * alert, the opening, the due date and the end of the moment a card follows, and about every 30 minutes while a card is up.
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
      // A project crossing its due date: the card's colour and label change (one silent push).
      if (target.dueMs && target.dueMs > nowMs) wakes.push({ at: target.dueMs + 2000, kind: "zone" });
      if (!target.queue) wakes.push({ at: target.endMs + 2000, kind: "end" });
      const alertAt = alertAtMs(target, opts.role);
      if (alertAt !== null) wakes.push({ at: alertAt + 2000, kind: "alert" });
    }
    // A card that carries a count is stale after 35 minutes: its heartbeat is 10 to 20 minutes, never 30 to 40.
    const counted = (currentMoment(moments, nowMs) ?? next)?.n != null;
    const every = counted ? COUNT_HEARTBEAT_EVERY_MS : HEARTBEAT_EVERY_MS;
    wakes.push({ at: (Math.floor((nowMs + every) / HEARTBEAT_SLOT_MS) + 1) * HEARTBEAT_SLOT_MS, kind: "check" });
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

/** The card kinds the person switched off on the phone («exam,project»): the server neither starts nor keeps a card of them. */
export function cleanOffKinds(value: unknown): LiveKind[] {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return [...new Set(list.map(String))].filter((k): k is LiveKind => Object.hasOwn(KIND_RANK, k));
}

export type RegisterInput = { activityId: unknown; token: unknown; deviceId: unknown; arabic?: unknown; follows?: unknown; mute?: unknown; quiet?: unknown; tz?: unknown; off?: unknown };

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
    settings: cleanAlertSettings(input),
    offKinds: cleanOffKinds(input.off),
  };
}
