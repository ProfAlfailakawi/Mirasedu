/*
 * «الدخول بأبل/قوقل» لا يظهر إلا على جهازٍ عليه حسابٌ مربوط بذلك المزوّد.
 * The device flag lives in localStorage as a JSON array of provider names only.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LINKED_PROVIDERS_STORAGE_KEY,
  addLinkedProvider,
  clearLinkedProviders,
  flagWritesAllowed,
  forgetIfNotLinked,
  readLinkedProviders,
  removeLinkedProvider,
  syncLinkedProvidersFromLinks,
  visibleSignInProviders,
  writeLinkedProviders,
} from "../src/shared/linked-providers-flag";

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => void map.set(key, String(value)),
    removeItem: (key: string) => void map.delete(key),
  };
}

const BOTH_ON = { apple: true, google: true };

test("no flag: no buttons, even when the server enables both providers", () => {
  const storage = memoryStorage();
  assert.deepEqual(readLinkedProviders(storage), []);
  assert.deepEqual(visibleSignInProviders(BOTH_ON, readLinkedProviders(storage)), []);
});

test("flag: only the flagged provider shows, and only if the server enables it", () => {
  const storage = memoryStorage({ [LINKED_PROVIDERS_STORAGE_KEY]: '["google"]' });
  assert.deepEqual(visibleSignInProviders(BOTH_ON, readLinkedProviders(storage)), ["google"]);
  addLinkedProvider("apple", storage);
  assert.deepEqual(visibleSignInProviders(BOTH_ON, readLinkedProviders(storage)), ["apple", "google"]);
  /* server switch off wins over the flag */
  assert.deepEqual(visibleSignInProviders({ apple: false, google: true }, readLinkedProviders(storage)), ["google"]);
  assert.deepEqual(visibleSignInProviders({ apple: false, google: false }, readLinkedProviders(storage)), []);
});

test("unlink removes the button; an empty list clears the key", () => {
  const storage = memoryStorage();
  addLinkedProvider("apple", storage);
  addLinkedProvider("google", storage);
  removeLinkedProvider("apple", storage);
  assert.deepEqual(visibleSignInProviders(BOTH_ON, readLinkedProviders(storage)), ["google"]);
  removeLinkedProvider("google", storage);
  assert.deepEqual(visibleSignInProviders(BOTH_ON, readLinkedProviders(storage)), []);
  assert.equal(storage.map.has(LINKED_PROVIDERS_STORAGE_KEY), false);
});

test("account deletion clears the flag", () => {
  const storage = memoryStorage({ [LINKED_PROVIDERS_STORAGE_KEY]: '["apple","google"]' });
  clearLinkedProviders(storage);
  assert.equal(storage.map.has(LINKED_PROVIDERS_STORAGE_KEY), false);
});

test("the stored value holds provider names only", () => {
  const storage = memoryStorage();
  syncLinkedProvidersFromLinks(
    {
      ok: true,
      data: {
        available: true,
        links: [
          { provider: "google", label: "user@example.com", linkedAt: "2026-12-01T00:00:00Z", lastUsedAt: null, sub: "123", ticket: "t" },
          { provider: "apple", label: "Apple ID", linkedAt: "2026-12-02T00:00:00Z", lastUsedAt: "2026-12-03T00:00:00Z" },
          { provider: "evil", label: "x" },
        ],
      },
    },
    storage,
  );
  const raw = storage.map.get(LINKED_PROVIDERS_STORAGE_KEY)!;
  assert.equal(raw, '["apple","google"]');
  assert.deepEqual(JSON.parse(raw), ["apple", "google"]);
  assert.doesNotMatch(raw, /@|example|123|Apple ID|ticket|sub|label/);
  /* odd inputs are filtered, duplicates collapse, order is fixed */
  writeLinkedProviders(["google", "google", { provider: "apple" }, "x", 1], storage);
  assert.equal(storage.map.get(LINKED_PROVIDERS_STORAGE_KEY), '["google"]');
  /* a tampered value reads as nothing */
  storage.setItem(LINKED_PROVIDERS_STORAGE_KEY, '{"apple":true}');
  assert.deepEqual(readLinkedProviders(storage), []);
  storage.setItem(LINKED_PROVIDERS_STORAGE_KEY, "not json");
  assert.deepEqual(readLinkedProviders(storage), []);
});

test("links list sync: empty list clears; failures, demo and public devices leave the flag alone", () => {
  const storage = memoryStorage({ [LINKED_PROVIDERS_STORAGE_KEY]: '["apple"]' });
  assert.equal(syncLinkedProvidersFromLinks({ ok: false, data: { code: "session-ended" } }, storage), null);
  assert.equal(syncLinkedProvidersFromLinks({ ok: true, data: { available: false, reason: "public-device", links: [] } }, storage), null);
  assert.equal(syncLinkedProvidersFromLinks({ ok: true, data: { available: false, reason: "demo", links: [] } }, storage), null);
  assert.deepEqual(readLinkedProviders(storage), ["apple"]);
  syncLinkedProvidersFromLinks({ ok: true, data: { available: true, links: [] } }, storage);
  assert.equal(storage.map.has(LINKED_PROVIDERS_STORAGE_KEY), false);
});

test("wiring: login buttons, link sheet, login and deletion all go through the flag", () => {
  const component = readFileSync(new URL("../src/components/LinkedSignIn.tsx", import.meta.url), "utf8");
  assert.match(component, /visibleSignInProviders\(switches, linked\)/);
  assert.doesNotMatch(component, /const visible = IDENTITY_PROVIDERS\.filter/);
  assert.match(component, /if \(surface === "none" \|\| !visible\.length\) return null;/);
  assert.match(component, /syncLinkedProvidersFromLinks\(result\)/);
  assert.match(component, /removeLinkedProvider\(provider\)/);
  assert.equal((component.match(/addLinkedProvider\(/g) || []).length >= 4, true);
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.equal((app.match(/void refreshLinkedProvidersFlag\(/g) || []).length, 2);
  assert.match(app, /clearLinkedProviders\(\);\s*await secureLogout\(\);/);
});

test("non-linkable (admin) account: no link rows, one clear sentence, no menu entry", async () => {
  const { identityMessage } = await import("../src/shared/linked-sign-in");
  const { isLinkExcludedSession } = await import("../src/shared/linked-providers-flag");
  assert.equal(
    identityMessage("admin-excluded"),
    "حساب الإدارة محميّ: يدخل بكلمة المرور أو البصمة فقط، ولا يُربط بحساب أبل أو قوقل.",
  );
  assert.equal(isLinkExcludedSession({ role: "admin" }), true);
  assert.equal(isLinkExcludedSession({ role: "teacher" }), false);
  assert.equal(isLinkExcludedSession(null), false);
  const component = readFileSync(new URL("../src/components/LinkedSignIn.tsx", import.meta.url), "utf8");
  /* the excluded branch comes before the provider list, so no rows or faded «ربط» buttons render */
  assert.match(component, /setExcluded\(result\.data\?\.available === false && result\.data\?\.reason === "admin-excluded"\)/);
  const excludedAt = component.indexOf(') : excluded ? (');
  assert.ok(excludedAt > 0 && excludedAt < component.indexOf('<ul className="miras-idp-list">'));
  assert.match(component, /excluded \? \(\s*<p className="miras-idp-muted">\{identityMessage\("admin-excluded"\)\}<\/p>/);
  const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
  assert.match(app, /!isLinkExcludedSession\(teacherSession\)\) \{\s*items\.push\(\{\s*key: "linked-sign-in"/);
});

const DEVICE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15", session: null };
const SEB_UA = { userAgent: "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 SEB/3.4 SafeExamBrowser", session: null };
const sessionWith = (key: string, value: string) => ({ getItem: (k: string) => (k === key ? value : null) });

test("SEB and public-device sessions never write the flag, whoever the caller is", () => {
  assert.equal(flagWritesAllowed(DEVICE), true);
  assert.equal(flagWritesAllowed(SEB_UA), false);
  /* SEB launched without a pass: the user agent alone blocks it (data.sebSession is null there) */
  assert.equal(flagWritesAllowed({ userAgent: "Mozilla/5.0 SafeExamBrowser", session: null }), false);
  assert.equal(flagWritesAllowed({ userAgent: DEVICE.userAgent, session: sessionWith("mirasSebSession", "1") }), false);
  assert.equal(
    flagWritesAllowed({ userAgent: DEVICE.userAgent, session: sessionWith("miras_public_teacher_session_v1", "{\"email\":\"x\"}") }),
    false,
  );
  for (const env of [SEB_UA, { userAgent: DEVICE.userAgent, session: sessionWith("miras_public_teacher_session_v1", "{}") }]) {
    const storage = memoryStorage();
    addLinkedProvider("apple", storage, env);
    syncLinkedProvidersFromLinks({ ok: true, data: { available: true, links: [{ provider: "google" }] } }, storage, env);
    writeLinkedProviders(["google"], storage, env);
    assert.equal(storage.map.has(LINKED_PROVIDERS_STORAGE_KEY), false);
    /* nor do they wipe a flag that belongs to the device's owner */
    const owned = memoryStorage({ [LINKED_PROVIDERS_STORAGE_KEY]: '["apple"]' });
    clearLinkedProviders(owned, env);
    removeLinkedProvider("apple", owned, env);
    assert.equal(owned.map.get(LINKED_PROVIDERS_STORAGE_KEY), '["apple"]');
  }
  /* refreshLinkedProvidersFlag checks the guard before it even calls the server */
  const component = readFileSync(new URL("../src/components/LinkedSignIn.tsx", import.meta.url), "utf8");
  assert.match(component, /refreshLinkedProvidersFlag\(headers: Record<string, string>\) \{\s*\/\*[^*]*\*\/\s*if \(!flagWritesAllowed\(\)\) return;/);
});

test("a dead link (not-linked) removes that provider's button", () => {
  const storage = memoryStorage({ [LINKED_PROVIDERS_STORAGE_KEY]: '["apple","google"]' });
  assert.equal(forgetIfNotLinked("failed", "apple", storage, DEVICE), false);
  assert.equal(forgetIfNotLinked("not-linked", null, storage, DEVICE), false);
  assert.deepEqual(readLinkedProviders(storage), ["apple", "google"]);
  assert.equal(forgetIfNotLinked("not-linked", "apple", storage, DEVICE), true);
  assert.deepEqual(visibleSignInProviders(BOTH_ON, readLinkedProviders(storage)), ["google"]);
  forgetIfNotLinked("not-linked", "google", storage, DEVICE);
  assert.equal(storage.map.has(LINKED_PROVIDERS_STORAGE_KEY), false);
  /* wired in: sheet/outcome result and redeem failure on the buttons, browser return and its redeem */
  const component = readFileSync(new URL("../src/components/LinkedSignIn.tsx", import.meta.url), "utf8");
  assert.match(component, /forgetIfNotLinked\(result\.outcome, provider\)/);
  assert.match(component, /forgetIfNotLinked\(outcomeOf\(redeemed\), provider\)/);
  assert.match(component, /if \(back\.kind === "signin"\) forgetIfNotLinked\(back\.outcome, provider\)/);
  assert.match(component, /forgetIfNotLinked\(outcomeOf\(redeemed\), stored\.provider\)/);
});
