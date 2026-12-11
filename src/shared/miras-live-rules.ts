/**
 * Pure rules shared by the page (Android card, src/native-live.ts) and the server's Live Activity dispatcher
 * (src/server/live/miras-live.ts): how a stated date becomes a moment, and how a submission is read. No browser, no
 * server and no Firestore here, so both sides run the same lines. The iPhone app has the same rules in Swift
 * (MirasTime / MirasActivity in apple/ios/App/App/Screens/Logic/MirasLogic.swift).
 */

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00(?::00(?:\.000)?)?(?:Z|\+00:00)?)?$/;
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;
const RETURNED = ["معاد للطالب", "معاد لك", "returned", "return", "reopened"];

export const latin = (s: unknown) =>
  String(s ?? "").trim().replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) >= 0x06f0 ? c.charCodeAt(0) - 0x06f0 : c.charCodeAt(0) - 0x0660));

export function dayMs(y: number, m: number, d: number, h: number, mi = 0, s = 0, ms = 0): number {
  const t = Date.UTC(y, m - 1, d, h, mi, s, ms);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d ? t : 0;
}

export function parseLiveMs(raw: unknown): number {
  const t = latin(raw);
  if (!t) return 0;
  const local = LOCAL.exec(t);
  if (local) return dayMs(+local[1], +local[2], +local[3], +local[4] - 3, +local[5], +(local[6] || 0));
  const v = Date.parse(t);
  return Number.isFinite(v) ? v : 0;
}
/** When an activity opens: a bare date opens at midnight Kuwait time. */
export function liveStartMs(raw: unknown): number {
  const m = DAY_ONLY.exec(latin(raw));
  return m ? dayMs(+m[1], +m[2], +m[3], -3) : parseLiveMs(raw);
}
/** When a deadline passes: a bare date runs to 23:59:59.999 Kuwait time. */
export function liveEndMs(raw: unknown): number {
  const m = DAY_ONLY.exec(latin(raw));
  return m ? dayMs(+m[1], +m[2], +m[3], 20, 59, 59, 999) : parseLiveMs(raw);
}

export const isReturnedSubmission = (s: any) => {
  const status = String(s?.status ?? "").trim();
  if (RETURNED.includes(status.toLowerCase()) || RETURNED.includes(status)) return true;
  return !status && (!!String(s?.returnedAt ?? "").trim() || String(s?.returnNote ?? "").includes("إرجاع"));
};

/** The exam is being sat right now (the row the proctored page writes when it opens): the card steps aside, the page owns the screen. */
export const isInProgressSubmission = (s: any) => String(s?.status ?? "").includes("قيد الحل");

export function latestSubmission(subs: any[], kind: string, id: string): any | null {
  let best: any = null;
  let bestAt = -Infinity;
  for (const s of subs) {
    if (String(s?.kind ?? "").toLowerCase() !== kind || String(s?.activityId ?? "") !== id) continue;
    const at = parseLiveMs(s?.updatedAt) || 0;
    if (!best || at >= bestAt) { best = s; bestAt = at; }
  }
  return best;
}

export const SAFE_ID = /^[A-Za-z0-9._:-]{1,100}$/;
