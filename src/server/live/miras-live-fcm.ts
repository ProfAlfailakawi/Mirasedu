import type { LiveState } from "./miras-live";

export type MirasFcmAction = "start" | "update" | "end";
export type MirasFcmData = Record<string, string>;

/** Data-only Android projection. Keep this allowlist closed: no titles, courses, people, grades, or free text. */
export function mirasLiveFcmData(action: MirasFcmAction, key: string, state: LiveState, expiresAtMs: number): MirasFcmData | null {
  if (!/^(exam|project|returned|extension|handins|grading|grades):[A-Za-z0-9._:-]{1,100}$/.test(key)) return null;
  if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= 0 || !["start", "update", "end"].includes(action)) return null;
  if (state.kind !== key.slice(0, key.indexOf(":")) || !Number.isFinite(state.end)) return null;
  const data: MirasFcmData = {
    liveVersion: "1", liveAction: action, liveKind: state.kind, liveKey: key,
    liveExpiresAt: String(Math.floor(expiresAtMs)), liveEnd: String(Math.round(state.end + 978307200)),
    liveArabic: state.arabic ? "1" : "0", liveDone: state.done ? "1" : "0",
  };
  if (state.opens !== null && Number.isFinite(state.opens)) data.liveStart = String(Math.round(state.opens + 978307200));
  if (state.due !== undefined && Number.isFinite(state.due)) data.liveDue = String(Math.round(state.due + 978307200));
  if (state.doneAt !== undefined && Number.isFinite(state.doneAt)) data.liveDoneAt = String(Math.round(state.doneAt + 978307200));
  for (const [field, value] of [["liveN", state.n], ["liveOf", state.of], ["liveM", state.m], ["liveOthers", state.more]] as const) {
    if (value !== undefined) {
      if (!Number.isInteger(value) || value < 0 || value > 99_999) return null;
      data[field] = String(value);
    }
  }
  return Object.keys(data).length <= 15 && JSON.stringify(data).length <= 3500 ? data : null;
}

export function validMirasFcmToken(value: unknown): value is string {
  return typeof value === "string" && value.length >= 80 && value.length <= 4096 && /^[A-Za-z0-9_:-]+$/.test(value);
}
