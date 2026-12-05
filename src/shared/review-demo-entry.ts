/**
 * Reviewer demo access for Apple App Review.
 *
 * There is NO visible demo button in the app. A reviewer opens the demo by
 * typing a reserved access code in the login field «الرقم الجامعي» and tapping
 * «متابعة»; the code is documented only in the App Review notes.
 *
 * The code is a SECRET: it lives only on the server, in the environment variable
 * `MIRAS_REVIEW_DEMO_CODE` (mounted on Cloud Run from Secret Manager secret
 * `miras-review-demo-code`). It is never in this repository and never shipped to
 * the browser. The login screen asks `/api/auth/identify/:id`; when the server
 * recognises the code it answers `{ status: "demo" }` and the client opens the
 * isolated demo sandbox (synthetic data, no real account, no real data).
 * When the variable is unset, nothing matches and the demo entry is closed.
 * The server also refuses the code as a real student id (identify, register,
 * addAllowedStudent). Matching is case-insensitive (iOS auto-capitalises).
 *
 * To rotate: add a new secret version, redeploy/update miras-api, update the
 * App Review notes in App Store Connect.
 */

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const EXT_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹";

/** Normalisation: Arabic-Indic / Persian digits to ASCII, whitespace stripped, lower-cased. */
export function normalizeReviewDemoCandidate(value: unknown): string {
  return String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EXT_ARABIC_INDIC.indexOf(d)))
    .replace(/\s+/g, "")
    .toLowerCase();
}

/** A usable reviewer code: long, alphanumeric, never purely numeric (so never a student id). */
export function isWellFormedReviewDemoCode(code: string): boolean {
  return /^[a-z0-9]{12,}$/.test(code) && /[a-z]/.test(code) && !/^\d+$/.test(code);
}

/** Pure matcher: true only when `value` equals `code` after normalisation. */
export function matchesReviewDemoCode(value: unknown, code: unknown): boolean {
  const expected = normalizeReviewDemoCandidate(code);
  if (!isWellFormedReviewDemoCode(expected)) return false;
  return normalizeReviewDemoCandidate(value) === expected;
}

/** Server-side: the configured secret code, or "" when unset (demo entry closed). */
export function configuredReviewDemoCode(): string {
  const env = (globalThis as any).process?.env;
  return normalizeReviewDemoCandidate(env?.MIRAS_REVIEW_DEMO_CODE ?? "");
}

/** Server-side: true only for exactly the configured reviewer access code. */
export function isReviewDemoEntryNumber(value: unknown): boolean {
  return matchesReviewDemoCode(value, configuredReviewDemoCode());
}
