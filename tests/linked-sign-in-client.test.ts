import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  createPkcePair, identitySurface, outcomeOf, parseIdentityReturn, takeStoredTicket,
} from "../src/shared/linked-sign-in-client";
import { IDENTITY_TICKET_STORAGE_KEY } from "../src/shared/linked-sign-in";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
const MAC_APP = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 MirasMac/1.4";

test("buttons appear in browsers and in the iPhone app with the sheet bridge only", () => {
  assert.equal(identitySurface({ userAgent: IPHONE, capacitorNative: false, iosSheetBridge: false }), "web");
  assert.equal(identitySurface({ userAgent: IPHONE, capacitorNative: true, iosSheetBridge: true }), "ios-sheet");
  /* iPhone build older than the sheet, and the Android shell: hidden */
  assert.equal(identitySurface({ userAgent: IPHONE, capacitorNative: true, iosSheetBridge: false }), "none");
  assert.equal(identitySurface({ userAgent: "Android", capacitorNative: true, iosSheetBridge: false }), "none");
  assert.equal(identitySurface({ userAgent: MAC_APP, capacitorNative: false, iosSheetBridge: true }), "none");
  assert.equal(identitySurface({ userAgent: "Mozilla/5.0 SEB/3.0 SafeExamBrowser", capacitorNative: false, iosSheetBridge: false }), "none");
});

test("return parameters: only known outcomes and providers", () => {
  assert.deepEqual(parseIdentityReturn("?idp=not-linked&provider=google"), { outcome: "not-linked", provider: "google", kind: "signin" });
  assert.deepEqual(parseIdentityReturn("?idp=continue&provider=apple&kind=link"), { outcome: "continue", provider: "apple", kind: "link" });
  assert.equal(parseIdentityReturn("?idp=<script>"), null);
  assert.equal(parseIdentityReturn("?x=1"), null);
  assert.equal(parseIdentityReturn("?idp=failed&provider=evil")?.provider, null);
});

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial));
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, String(v)),
  };
}

test("stored ticket is read once and validated", () => {
  const ticket = "A".repeat(43);
  const storage = memoryStorage({ [IDENTITY_TICKET_STORAGE_KEY]: JSON.stringify({ ticket, kind: "link", provider: "google" }) });
  assert.deepEqual(takeStoredTicket(storage), { ticket, kind: "link", provider: "google" });
  assert.equal(takeStoredTicket(storage), null);
  assert.equal(takeStoredTicket(memoryStorage({ [IDENTITY_TICKET_STORAGE_KEY]: JSON.stringify({ ticket: "short", provider: "google" }) })), null);
  assert.equal(takeStoredTicket(memoryStorage({ [IDENTITY_TICKET_STORAGE_KEY]: "{bad" })), null);
  assert.equal(takeStoredTicket(null), null);
});

test("PKCE pair: S256 challenge of a 43-char verifier", async () => {
  const { verifier, challenge } = await createPkcePair();
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(challenge, createHash("sha256").update(verifier).digest("base64url"));
});

test("server replies map to outcomes", () => {
  assert.equal(outcomeOf({ ok: false, status: 403, data: { code: "password-required" } }), "password-required");
  assert.equal(outcomeOf({ ok: true, status: 200, data: { outcome: "linked" } }), "linked");
  assert.equal(outcomeOf({ ok: false, status: 429, data: {} }), "too-many");
  assert.equal(outcomeOf({ ok: false, status: 500, data: { code: "weird" } }), "failed");
});
