/**
 * «حسابٌ واحد» — اختبار مسارات الربط والدخول بحساب أبل أو قوقل (src/server/identityLinks.ts)
 * على تطبيق Express حقيقي، بمفاتيح RSA محلية بدل مفاتيح المزوّد، وبحسابات ومخزن مزيّفة.
 * لا شبكة ولا قاعدة بيانات: يعمل في CI ومحلياً كما هو.
 */
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, exportJWK, generateKeyPair, createLocalJWKSet, type JWK } from "jose";
import {
  IDENTITY_RATE_LIMITS,
  IDENTITY_ROUTES,
  identityOriginFor,
  linkId,
  providersFromEnv,
  registerIdentityLinkRoutes,
  revokeIdentityLinks,
  subjectHash,
  LINK_ATTEMPT_LIMIT,
  type IdentityAccount,
  type IdentityAccountRef,
  type IdentityLinkRecord,
  type IdentityRateLimits,
  type IdentityStore,
  type ProviderSet,
  type SessionInfo,
} from "../src/server/identityLinks";
import { IDENTITY_OUTCOMES, identityMessage } from "../src/shared/linked-sign-in";

/* ── ما يُرصد في السجلات: لا يظهر فيه رمزٌ ولا معرّف ── */
const logged: string[] = [];
for (const level of ["log", "warn", "error", "info"] as const) {
  const original = console[level].bind(console);
  (console as any)[level] = (...args: any[]) => {
    logged.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
    void original;
  };
}

const GOOGLE_ID = "123456789-abcdefg.apps.googleusercontent.com";
const APPLE_ID = "com.dralfailakawi.miras.signin";
const ADMIN_EMAIL = "ah.alfailakawi@paaet.edu.kw";

const { privateKey, publicKey } = await generateKeyPair("RS256");
const jwk: JWK = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const keys = createLocalJWKSet({ keys: [jwk] });
const other = await generateKeyPair("RS256");

const baseProviders = (): ProviderSet => {
  const set = providersFromEnv({ IDENTITY_GOOGLE_CLIENT_ID: GOOGLE_ID, IDENTITY_APPLE_SERVICES_ID: APPLE_ID });
  set.google!.keys = keys;
  set.apple!.keys = keys;
  return set;
};

type Harness = Awaited<ReturnType<typeof harness>>;
const unlimited = (): IdentityRateLimits =>
  Object.fromEntries(Object.keys(IDENTITY_RATE_LIMITS).map((k) => [k, 100_000])) as IdentityRateLimits;
async function harness(options: { demo?: boolean; production?: boolean; providers?: ProviderSet; limits?: Partial<IdentityRateLimits> | null; env?: Record<string, string> } = {}) {
  const links = new Map<string, IdentityLinkRecord>();
  const revoked = new Map<string, number>();
  const accounts = new Map<string, IdentityAccount>();
  const passwords = new Map<string, string>();
  const audits: any[] = [];
  let passwordChecks = 0;
  let signIns = 0;
  const key = (ref: IdentityAccountRef) => `${ref.role}:${ref.userId}`;
  const addAccount = (ref: IdentityAccountRef, password: string, extra: Partial<IdentityAccount> = {}) => {
    accounts.set(key(ref), { ...ref, name: `اسم ${ref.userId}`, active: true, credentialsChangedAtMs: 0, ...extra });
    passwords.set(key(ref), password);
  };
  const store: IdentityStore = {
    getLink: (id) => links.get(id),
    linksFor: (ref) => [...links.values()].filter((row) => row.role === ref.role && row.userId === ref.userId),
    putLink: (row) => void links.set(row.id, { ...row }),
    deleteLink: (id) => links.delete(id),
    revokedAt: (ref) => revoked.get(key(ref)) || 0,
    markRevoked: (ref, at) => void revoked.set(key(ref), at),
  };
  /* الجلسة في ترويسة الاختبار: x-test-session = JSON */
  const sessionOf = (req: express.Request): SessionInfo | null => {
    const raw = String(req.headers["x-test-session"] || "");
    return raw ? (JSON.parse(raw) as SessionInfo) : null;
  };
  const app = express();
  app.use(express.json());
  const runtime = registerIdentityLinkRoutes(app, {
    store,
    production: options.production ?? false,
    sessionOf,
    findAccount: (ref) => accounts.get(key(ref)) || null,
    verifyPassword: (ref, password) => {
      passwordChecks += 1;
      return passwords.get(key(ref)) === password;
    },
    signIn: (_req, _res, ref) => {
      signIns += 1;
      const account = accounts.get(key(ref))!;
      if (account.name.includes("محجوب")) {
        const err: any = new Error("الجهاز غير مصرح له.");
        err.statusCode = 403;
        throw err;
      }
      return { success: true, role: ref.role, authToken: `session-for-${ref.userId}` };
    },
    isDemoRequest: () => options.demo === true,
    audit: (_req, entry) => void audits.push(entry),
    providers: options.providers ?? baseProviders(),
    env: options.env ?? {},
    limits: options.limits === null ? undefined : options.limits ?? unlimited(),
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, {
      method,
      redirect: "manual",
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text, headers: res.headers };
  };
  return {
    app, server, base, call, store, links, revoked, accounts, audits, runtime, addAccount,
    get passwordChecks() { return passwordChecks; },
    get signIns() { return signIns; },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const sessionHeader = (ref: IdentityAccountRef, extra: Partial<SessionInfo> = {}) => ({
  "x-test-session": JSON.stringify({ ref, issuedAt: Date.now(), publicDeviceSession: false, deviceMismatch: false, ...extra }),
});
const staleSession = (ref: IdentityAccountRef) => sessionHeader(ref, { issuedAt: Date.now() - 60 * 60 * 1000 });

async function idToken(claims: Record<string, unknown>, opts: { key?: any; alg?: string; aud?: string | string[]; iss?: string; iat?: number } = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: opts.alg || "RS256", kid: "k1" })
    .setIssuer(opts.iss ?? "https://accounts.google.com")
    .setAudience(opts.aud ?? GOOGLE_ID)
    .setIssuedAt(opts.iat ?? now)
    .setExpirationTime((opts.iat ?? now) + 3600)
    .sign(opts.key || privateKey);
}

/** يبدأ تدفّقاً من المتصفح ويرجع state وnonce وbind. */
async function startWeb(h: Harness, kind: "signin" | "link", provider = "google", headers: Record<string, string> = {}, body: Record<string, unknown> = {}) {
  const res = await h.call("POST", `/api/auth/identity/${kind}/start`, { provider, ...body }, headers);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const url = new URL(res.json.url);
  return { url, state: url.searchParams.get("state")!, nonce: url.searchParams.get("nonce")!, bind: res.json.bind as string };
}
const complete = (h: Harness, provider: string, body: Record<string, unknown>) =>
  h.call("POST", `/api/auth/identity/${provider}/complete`, body);

const TEACHER: IdentityAccountRef = { role: "teacher", userId: "aa@test.kw" };
const TEACHER_B: IdentityAccountRef = { role: "teacher", userId: "bb@test.kw" };
const ADMIN: IdentityAccountRef = { role: "teacher", userId: ADMIN_EMAIL };
const STUDENT: IdentityAccountRef = { role: "student", userId: "1001" };

/** يربط هوية قوقل (sub) بحساب عبر المسار الكامل في المتصفح. */
async function linkViaWeb(h: Harness, ref: IdentityAccountRef, sub: string, email?: string, password?: string) {
  const flow = await startWeb(h, "link", "google", sessionHeader(ref), password ? { password } : {});
  const token = await idToken({ sub, nonce: flow.nonce, ...(email ? { email, email_verified: true } : {}) });
  const done = await complete(h, "google", { state: flow.state, id_token: token, bind: flow.bind });
  assert.equal(done.status, 200);
  assert.equal(done.json.kind, "link", JSON.stringify(done.json));
  return h.call("POST", "/api/auth/identity/link/confirm", { ticket: done.json.ticket }, sessionHeader(ref));
}
async function signInViaWeb(h: Harness, sub: string, extraClaims: Record<string, unknown> = {}) {
  const flow = await startWeb(h, "signin");
  const token = await idToken({ sub, nonce: flow.nonce, ...extraClaims });
  return complete(h, "google", { state: flow.state, id_token: token, bind: flow.bind });
}

test("messages: every outcome has Arabic text; not-linked says «غير مربوط»", () => {
  for (const outcome of IDENTITY_OUTCOMES) assert.ok(identityMessage(outcome, "google").length > 5, outcome);
  assert.match(identityMessage("not-linked", "google"), /غير مربوط/);
  assert.match(identityMessage("not-linked", "apple"), /غير مربوط/);
});

test("providers: off until configured; malformed IDs are refused", () => {
  assert.deepEqual(providersFromEnv({}), {});
  assert.deepEqual(providersFromEnv({ IDENTITY_GOOGLE_CLIENT_ID: "not-a-client", IDENTITY_APPLE_SERVICES_ID: "nodots" }), {});
  const set = providersFromEnv({ IDENTITY_GOOGLE_CLIENT_ID: GOOGLE_ID, IDENTITY_APPLE_SERVICES_ID: APPLE_ID });
  assert.equal(set.google?.responseType, "id_token");
  assert.equal(set.google?.extraParams.response_mode, "fragment");
  assert.equal(set.apple?.responseType, "code id_token");
  assert.equal(set.apple?.scope, "");
  assert.equal(set.apple?.extraParams.response_mode, "fragment");
});

test("origins: exact allowlist; localhost only outside production", () => {
  assert.equal(identityOriginFor("mirasedu.web.app", { production: true, env: {} }), "https://mirasedu.web.app");
  assert.equal(identityOriginFor("evil.example", { production: true, env: {} }), null);
  assert.equal(identityOriginFor("mirasedu.web.app.evil.example", { production: true, env: {} }), null);
  assert.equal(identityOriginFor("localhost:3000", { production: true, env: {} }), null);
  assert.equal(identityOriginFor("localhost:3000", { production: false, env: {} }), "http://localhost:3000");
  assert.equal(identityOriginFor("meras-320eb.firebaseapp.com", { production: true, env: {} }), null);
  assert.equal(
    identityOriginFor("meras-320eb.firebaseapp.com", { production: true, env: { IDENTITY_EXTRA_ORIGINS: "https://meras-320eb.firebaseapp.com" } }),
    "https://meras-320eb.firebaseapp.com",
  );
  assert.equal(identityOriginFor("bad host", { production: false, env: {} }), null);
});

test("route list is exact: nothing registered under the identity prefix beyond IDENTITY_ROUTES", async () => {
  const h = await harness();
  try {
    const registered = new Set<string>();
    for (const layer of (h.app as any)._router.stack) {
      if (!layer.route) continue;
      for (const method of Object.keys(layer.route.methods)) registered.add(`${method.toUpperCase()} ${layer.route.path}`);
    }
    const expected = new Set(IDENTITY_ROUTES.map(([m, p]) => `${m} ${p}`));
    assert.deepEqual([...registered].sort(), [...expected].sort());
    /* لا شيء بالبادئة وحدها: مسارٌ مجاور غير مسجّل يعطي 404. */
    for (const [method, path] of [["POST", "/api/auth/identity/link"], ["GET", "/api/auth/identity/evil/return"], ["POST", "/api/auth/identity/evil/complete"], ["DELETE", "/api/auth/identity/links/evil"], ["POST", "/api/auth/identity/links/google"]] as const) {
      const res = await h.call(method, path, method === "GET" ? undefined : {});
      assert.equal(res.status, 404, `${method} ${path}`);
    }
  } finally { await h.close(); }
});

test("providers endpoint: on for configured providers on an allowed host; off in demo and in production on localhost", async () => {
  const h = await harness();
  try {
    assert.deepEqual((await h.call("GET", "/api/auth/identity/providers")).json, { apple: true, google: true });
    assert.deepEqual((await h.call("GET", "/api/auth/identity/providers", undefined, { "x-forwarded-host": "evil.example" })).json, { apple: false, google: false });
  } finally { await h.close(); }
  const demo = await harness({ demo: true });
  try {
    assert.deepEqual((await demo.call("GET", "/api/auth/identity/providers")).json, { apple: false, google: false });
    assert.equal((await demo.call("POST", "/api/auth/identity/signin/start", { provider: "google" })).json.code, "demo");
  } finally { await demo.close(); }
  const prod = await harness({ production: true });
  try {
    assert.deepEqual((await prod.call("GET", "/api/auth/identity/providers")).json, { apple: false, google: false });
    assert.deepEqual((await prod.call("GET", "/api/auth/identity/providers", undefined, { "x-forwarded-host": "mirasedu.web.app" })).json, { apple: true, google: true });
  } finally { await prod.close(); }
  const none = await harness({ providers: {} });
  try {
    const res = await none.call("POST", "/api/auth/identity/signin/start", { provider: "google" });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, "unavailable");
  } finally { await none.close(); }
});

test("authorize URLs: Google id_token fragment; Apple code id_token fragment without scopes; exact return URL", async () => {
  const h = await harness();
  try {
    const g = await startWeb(h, "signin", "google", { "x-forwarded-host": "mirasedu.web.app" });
    assert.equal(g.url.origin + g.url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(g.url.searchParams.get("response_type"), "id_token");
    assert.equal(g.url.searchParams.get("response_mode"), "fragment");
    assert.equal(g.url.searchParams.get("scope"), "openid email");
    assert.equal(g.url.searchParams.get("client_id"), GOOGLE_ID);
    assert.equal(g.url.searchParams.get("redirect_uri"), "https://mirasedu.web.app/api/auth/identity/google/return");
    assert.match(g.state, /^[A-Za-z0-9_-]{43}$/);
    assert.match(g.nonce, /^[A-Za-z0-9_-]{43}$/);
    assert.match(g.bind, /^[A-Za-z0-9_-]{43}$/);
    const a = await startWeb(h, "signin", "apple", { "x-forwarded-host": "mirasedu.web.app" });
    assert.equal(a.url.origin + a.url.pathname, "https://appleid.apple.com/auth/authorize");
    assert.equal(a.url.searchParams.get("response_type"), "code id_token");
    assert.equal(a.url.searchParams.get("response_mode"), "fragment");
    assert.equal(a.url.searchParams.has("scope"), false);
    assert.equal(a.url.searchParams.get("client_id"), APPLE_ID);
    assert.equal(a.url.searchParams.get("redirect_uri"), "https://mirasedu.web.app/api/auth/identity/apple/return");
  } finally { await h.close(); }
});

test("an identity that is not linked is refused as «غير مربوط» and creates nothing — even with the admin's email", async () => {
  const h = await harness();
  h.addAccount(ADMIN, "admin-pw");
  try {
    const before = h.accounts.size;
    const res = await signInViaWeb(h, "google-sub-stranger", { email: ADMIN_EMAIL, email_verified: true });
    assert.equal(res.status, 200);
    assert.equal(res.json.redirect, "/?idp=not-linked&provider=google");
    assert.equal(res.json.ticket, undefined);
    assert.equal(h.accounts.size, before);
    assert.equal(h.links.size, 0);
    assert.equal(h.signIns, 0);
    assert.equal(h.audits.at(-1).action, "محاولة دخول مرفوضة");
  } finally { await h.close(); }
});

test("token checks: foreign key, wrong audience, wrong issuer, wrong nonce, HS256, stale token, foreign azp are all refused", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  try {
    const linked = await linkViaWeb(h, TEACHER, "sub-teacher");
    assert.equal(linked.json.outcome, "linked");
    const cases: Array<[string, (nonce: string) => Promise<string>]> = [
      ["foreign key", (nonce) => idToken({ sub: "sub-teacher", nonce }, { key: other.privateKey })],
      ["audience", (nonce) => idToken({ sub: "sub-teacher", nonce }, { aud: "999999-x.apps.googleusercontent.com" })],
      ["issuer", (nonce) => idToken({ sub: "sub-teacher", nonce }, { iss: "https://evil.example" })],
      ["nonce", () => idToken({ sub: "sub-teacher", nonce: "A".repeat(43) })],
      ["hs256", (nonce) => new SignJWT({ sub: "sub-teacher", nonce }).setProtectedHeader({ alg: "HS256" }).setIssuer("https://accounts.google.com").setAudience(GOOGLE_ID).setIssuedAt().setExpirationTime("1h").sign(randomBytes(32))],
      ["stale", (nonce) => idToken({ sub: "sub-teacher", nonce }, { iat: Math.floor(Date.now() / 1000) - 3600 })],
      ["azp", (nonce) => idToken({ sub: "sub-teacher", nonce, azp: "other-client" })],
      ["multi-aud without azp", (nonce) => idToken({ sub: "sub-teacher", nonce }, { aud: [GOOGLE_ID, "other"] })],
    ];
    for (const [name, make] of cases) {
      const flow = await startWeb(h, "signin");
      const res = await complete(h, "google", { state: flow.state, id_token: await make(flow.nonce), bind: flow.bind });
      assert.equal(res.json.redirect, "/?idp=failed&provider=google", name);
      assert.equal(res.json.ticket, undefined, name);
    }
    /* alg:none — صيغةٌ بلا توقيع لا تمرّ حتى فحص الشكل */
    const flow = await startWeb(h, "signin");
    const unsigned = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(JSON.stringify({ sub: "sub-teacher", nonce: flow.nonce })).toString("base64url")}.`;
    const res = await complete(h, "google", { state: flow.state, id_token: unsigned, bind: flow.bind });
    assert.equal(res.json.redirect, "/?idp=failed&provider=google");
    assert.equal(h.signIns, 0);
  } finally { await h.close(); }
});

test("state is single-use and bound to the starting tab (bind); a planted return in another browser completes nothing", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  try {
    await linkViaWeb(h, TEACHER, "sub-teacher");
    const flow = await startWeb(h, "signin");
    const token = await idToken({ sub: "sub-teacher", nonce: flow.nonce });
    const noBind = await complete(h, "google", { state: flow.state, id_token: token });
    assert.equal(noBind.json.redirect, "/?idp=expired&provider=google");
    /* الحالة استُهلكت: حتى بالربط الصحيح لا تُعاد */
    const replay = await complete(h, "google", { state: flow.state, id_token: token, bind: flow.bind });
    assert.equal(replay.json.redirect, "/?idp=expired&provider=google");
    const flow2 = await startWeb(h, "signin");
    const wrongBind = await complete(h, "google", { state: flow2.state, id_token: await idToken({ sub: "sub-teacher", nonce: flow2.nonce }), bind: "B".repeat(43) });
    assert.equal(wrongBind.json.redirect, "/?idp=expired&provider=google");
    /* حالة لمزوّدٍ آخر لا تُكمل */
    const flow3 = await startWeb(h, "signin", "apple");
    const cross = await complete(h, "google", { state: flow3.state, id_token: token, bind: flow3.bind });
    assert.equal(cross.json.redirect, "/?idp=expired&provider=google");
    const cancelled = await startWeb(h, "signin");
    const c = await complete(h, "google", { state: cancelled.state, error: "access_denied", bind: cancelled.bind });
    assert.equal(c.json.redirect, "/?idp=cancelled&provider=google");
    assert.equal(h.signIns, 0);
  } finally { await h.close(); }
});

test("linked sign-in: ticket redeems once into the same payload the passkey login gives", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  try {
    assert.equal((await linkViaWeb(h, TEACHER, "sub-teacher", "aa.person@gmail.com")).json.outcome, "linked");
    const done = await signInViaWeb(h, "sub-teacher");
    assert.equal(done.json.redirect, "/?idp=continue&provider=google");
    assert.equal(done.json.kind, "signin");
    const redeemed = await h.call("POST", "/api/auth/identity/redeem", { ticket: done.json.ticket });
    assert.equal(redeemed.status, 200);
    assert.equal(redeemed.json.authToken, "session-for-aa@test.kw");
    const replay = await h.call("POST", "/api/auth/identity/redeem", { ticket: done.json.ticket });
    assert.equal(replay.status, 400);
    assert.equal(replay.json.code, "expired");
    /* تذكرة دخول لا تؤكّد ربطاً، ولا العكس */
    const another = await signInViaWeb(h, "sub-teacher");
    const wrongKind = await h.call("POST", "/api/auth/identity/link/confirm", { ticket: another.json.ticket }, sessionHeader(TEACHER));
    assert.equal(wrongKind.json.code, "expired");
    const links = await h.call("GET", "/api/auth/identity/links", undefined, sessionHeader(TEACHER));
    assert.equal(links.json.links.length, 1);
    assert.equal(links.json.links[0].label, "aa•••@gmail.com");
    assert.ok(links.json.links[0].lastUsedAt);
  } finally { await h.close(); }
});

test("sign-in gates still apply at redeem (device lock / blocked account)", async () => {
  const h = await harness();
  h.addAccount(STUDENT, "spw", { name: "طالب محجوب" });
  try {
    assert.equal((await linkViaWeb(h, STUDENT, "sub-student", undefined, "spw")).json.outcome, "linked");
    const done = await signInViaWeb(h, "sub-student");
    const redeemed = await h.call("POST", "/api/auth/identity/redeem", { ticket: done.json.ticket });
    assert.equal(redeemed.status, 403);
    assert.match(redeemed.json.error, /الجهاز/);
    h.accounts.get("student:1001")!.active = false;
    const blocked = await signInViaWeb(h, "sub-student");
    assert.equal(blocked.json.redirect, "/?idp=inactive&provider=google");
  } finally { await h.close(); }
});

test("linking: needs the owner's session; students always confirm the password; stale teacher sessions too", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  h.addAccount(STUDENT, "spw");
  try {
    assert.equal((await h.call("POST", "/api/auth/identity/link/start", { provider: "google" })).json.code, "session-ended");
    assert.equal((await h.call("POST", "/api/auth/identity/link/start", { provider: "google" }, sessionHeader(TEACHER, { publicDeviceSession: true }))).json.code, "public-device");
    assert.equal((await h.call("POST", "/api/auth/identity/link/start", { provider: "google" }, sessionHeader(STUDENT, { deviceMismatch: true }))).json.code, "session-ended");
    assert.equal((await h.call("POST", "/api/auth/identity/link/start", { provider: "google" }, sessionHeader(STUDENT))).json.code, "password-required");
    assert.equal((await h.call("POST", "/api/auth/identity/link/start", { provider: "google" }, staleSession(TEACHER))).json.code, "password-required");
    assert.equal((await h.call("POST", "/api/auth/identity/link/start", { provider: "google", password: "nope" }, staleSession(TEACHER))).json.code, "password-wrong");
    const ok = await h.call("POST", "/api/auth/identity/link/start", { provider: "google", password: "spw" }, sessionHeader(STUDENT));
    assert.equal(ok.status, 200);
    assert.ok(ok.json.url && ok.json.bind);
    const fresh = await h.call("POST", "/api/auth/identity/link/start", { provider: "google" }, sessionHeader(TEACHER));
    assert.equal(fresh.status, 200);
  } finally { await h.close(); }
});

test("wrong-password counter is checked and reserved atomically: 12 parallel tries → exactly 5 checked", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  try {
    const results = await Promise.all(
      Array.from({ length: 12 }, () => h.call("POST", "/api/auth/identity/link/start", { provider: "google", password: "wrong" }, staleSession(TEACHER))),
    );
    assert.equal(h.passwordChecks, LINK_ATTEMPT_LIMIT);
    assert.equal(results.filter((r) => r.status === 403).length, LINK_ATTEMPT_LIMIT);
    assert.equal(results.filter((r) => r.status === 429).length, 12 - LINK_ATTEMPT_LIMIT);
    /* حتى الكلمة الصحيحة تُرفض حتى تنقضي الدقيقة */
    const right = await h.call("POST", "/api/auth/identity/link/start", { provider: "google", password: "pw" }, staleSession(TEACHER));
    assert.equal(right.status, 429);
  } finally { await h.close(); }
});

test("link confirm: only the same account's session; one identity → one account; one identity per provider", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  h.addAccount(TEACHER_B, "pw2");
  try {
    /* تذكرة ربطٍ لـA لا يؤكّدها B */
    const flow = await startWeb(h, "link", "google", sessionHeader(TEACHER));
    const done = await complete(h, "google", { state: flow.state, id_token: await idToken({ sub: "sub-1", nonce: flow.nonce }), bind: flow.bind });
    const hijack = await h.call("POST", "/api/auth/identity/link/confirm", { ticket: done.json.ticket }, sessionHeader(TEACHER_B));
    assert.equal(hijack.status, 401);
    assert.equal(h.links.size, 0);
    assert.equal((await linkViaWeb(h, TEACHER, "sub-1")).json.outcome, "linked");
    assert.equal((await linkViaWeb(h, TEACHER, "sub-1")).json.outcome, "already-linked");
    const elsewhere = await linkViaWeb(h, TEACHER_B, "sub-1");
    assert.equal(elsewhere.status, 409);
    assert.equal(elsewhere.json.outcome, "linked-elsewhere");
    const taken = await linkViaWeb(h, TEACHER, "sub-2");
    assert.equal(taken.json.outcome, "provider-taken");
    assert.equal(h.links.size, 1);
    assert.equal(h.links.get(linkId("google", subjectHash("google", "sub-1")))!.userId, TEACHER.userId);
  } finally { await h.close(); }
});

test("revocation: password change drops links; tickets and link flows started before it die with it", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  try {
    await linkViaWeb(h, TEACHER, "sub-1");
    const pending = await signInViaWeb(h, "sub-1");
    const linkFlow = await startWeb(h, "link", "apple", sessionHeader(TEACHER));
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(revokeIdentityLinks(h.store, TEACHER), 1);
    const redeemed = await h.call("POST", "/api/auth/identity/redeem", { ticket: pending.json.ticket });
    assert.equal(redeemed.json.code, "not-linked");
    assert.equal((await signInViaWeb(h, "sub-1")).json.redirect, "/?idp=not-linked&provider=google");
    const appleToken = await idToken({ sub: "apple-sub", nonce: linkFlow.nonce }, { iss: "https://appleid.apple.com", aud: APPLE_ID });
    const done = await complete(h, "apple", { state: linkFlow.state, id_token: appleToken, bind: linkFlow.bind });
    const confirm = await h.call("POST", "/api/auth/identity/link/confirm", { ticket: done.json.ticket }, sessionHeader(TEACHER));
    assert.equal(confirm.json.outcome, "session-ended");
    assert.equal(h.links.size, 0);
    /* بعد الإسقاط يُربط من جديد */
    assert.equal((await linkViaWeb(h, TEACHER, "sub-1")).json.outcome, "linked");
    /* ربطٌ أقدم من آخر تغييرٍ لكلمة مرور الأستاذ ساقط ولو بقي سجلّه */
    h.accounts.get("teacher:aa@test.kw")!.credentialsChangedAtMs = Date.now() + 1000;
    assert.equal((await signInViaWeb(h, "sub-1")).json.redirect, "/?idp=not-linked&provider=google");
    assert.equal((await h.call("GET", "/api/auth/identity/links", undefined, sessionHeader(TEACHER))).json.links.length, 0);
  } finally { await h.close(); }
});

test("unlink removes the door", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  try {
    await linkViaWeb(h, TEACHER, "sub-1");
    const res = await h.call("DELETE", "/api/auth/identity/links/google", undefined, sessionHeader(TEACHER));
    assert.equal(res.json.outcome, "unlinked");
    assert.equal((await h.call("DELETE", "/api/auth/identity/links/google", undefined, sessionHeader(TEACHER))).status, 404);
    assert.equal((await signInViaWeb(h, "sub-1")).json.redirect, "/?idp=not-linked&provider=google");
    assert.equal((await h.call("DELETE", "/api/auth/identity/links/google")).status, 401);
  } finally { await h.close(); }
});

test("iPhone app sheet: PKCE-bound tickets in the fragment of our https done URL", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  try {
    await linkViaWeb(h, TEACHER, "sub-1");
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const host = { "x-forwarded-host": "mirasedu.web.app" };
    const start = await h.call("POST", "/api/auth/identity/signin/start", { provider: "google", native: { challenge } }, host);
    assert.deepEqual(start.json, { native: true });
    assert.equal((await h.call("POST", "/api/auth/identity/signin/start", { provider: "google", native: { challenge: "short" } }, host)).json.code, "expired");
    const sheet = await h.call("GET", `/api/auth/identity/app/start?challenge=${challenge}`, undefined, host);
    assert.equal(sheet.status, 200);
    assert.match(sheet.headers.get("content-security-policy") || "", /script-src 'self'/);
    assert.doesNotMatch(sheet.text, /<script>/);
    const bind = /data-bind="([A-Za-z0-9_-]{43})"/.exec(sheet.text)![1];
    const url = new URL(/data-url="([^"]+)"/.exec(sheet.text)![1].replace(/&amp;/g, "&"));
    assert.equal(url.searchParams.get("redirect_uri"), "https://mirasedu.web.app/api/auth/identity/google/return");
    /* النيّة لمرةٍ واحدة */
    const again = await h.call("GET", `/api/auth/identity/app/start?challenge=${challenge}`, undefined, host);
    assert.equal(again.status, 302);
    assert.equal(again.headers.get("location"), "https://mirasedu.web.app/app-handoff/done#error=expired");
    const done = await complete(h, "google", { state: url.searchParams.get("state"), id_token: await idToken({ sub: "sub-1", nonce: url.searchParams.get("nonce") }), bind });
    const m = /^https:\/\/mirasedu\.web\.app\/app-handoff\/done#code=([A-Za-z0-9_-]{43})$/.exec(done.json.redirect);
    assert.ok(m, done.json.redirect);
    assert.equal(done.json.ticket, undefined);
    const code = m![1];
    assert.equal((await h.call("POST", "/api/auth/identity/redeem", { ticket: code })).json.code, "expired");
    /* التذكرة استُهلكت بالمحاولة السابقة: نعيد التدفّق ونجرّب verifier خاطئاً ثم صحيحاً */
    const run = async () => {
      await h.call("POST", "/api/auth/identity/signin/start", { provider: "google", native: { challenge } }, host);
      const s = await h.call("GET", `/api/auth/identity/app/start?challenge=${challenge}`, undefined, host);
      const b = /data-bind="([A-Za-z0-9_-]{43})"/.exec(s.text)![1];
      const u = new URL(/data-url="([^"]+)"/.exec(s.text)![1].replace(/&amp;/g, "&"));
      const d = await complete(h, "google", { state: u.searchParams.get("state"), id_token: await idToken({ sub: "sub-1", nonce: u.searchParams.get("nonce") }), bind: b });
      return /#code=(.+)$/.exec(d.json.redirect)![1];
    };
    const wrong = await h.call("POST", "/api/auth/identity/redeem", { ticket: await run(), verifier: randomBytes(32).toString("base64url") });
    assert.equal(wrong.json.code, "expired");
    const right = await h.call("POST", "/api/auth/identity/redeem", { ticket: await run(), verifier });
    assert.equal(right.status, 200);
    assert.equal(right.json.authToken, "session-for-aa@test.kw");
    /* خطأٌ في الورقة يعود في «#» أيضاً */
    await h.call("POST", "/api/auth/identity/signin/start", { provider: "google", native: { challenge } }, host);
    const s = await h.call("GET", `/api/auth/identity/app/start?challenge=${challenge}`, undefined, host);
    const u = new URL(/data-url="([^"]+)"/.exec(s.text)![1].replace(/&amp;/g, "&"));
    const b = /data-bind="([A-Za-z0-9_-]{43})"/.exec(s.text)![1];
    const stranger = await complete(h, "google", { state: u.searchParams.get("state"), id_token: await idToken({ sub: "stranger", nonce: u.searchParams.get("nonce") }), bind: b });
    assert.equal(stranger.json.redirect, "https://mirasedu.web.app/app-handoff/done#error=not-linked");
  } finally { await h.close(); }
});

test("iPhone app sheet linking: confirm needs the verifier and the same session", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  h.addAccount(TEACHER_B, "pw2");
  try {
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const start = await h.call("POST", "/api/auth/identity/link/start", { provider: "google", native: { challenge } }, sessionHeader(TEACHER));
    assert.deepEqual(start.json, { native: true });
    const s = await h.call("GET", `/api/auth/identity/app/start?challenge=${challenge}`);
    const b = /data-bind="([A-Za-z0-9_-]{43})"/.exec(s.text)![1];
    const u = new URL(/data-url="([^"]+)"/.exec(s.text)![1].replace(/&amp;/g, "&"));
    const d = await complete(h, "google", { state: u.searchParams.get("state"), id_token: await idToken({ sub: "sub-native", nonce: u.searchParams.get("nonce") }), bind: b });
    const code = /#code=(.+)$/.exec(d.json.redirect)![1];
    const noVerifier = await h.call("POST", "/api/auth/identity/link/confirm", { ticket: code }, sessionHeader(TEACHER));
    assert.equal(noVerifier.json.code, "expired");
    assert.equal(h.links.size, 0);
  } finally { await h.close(); }
});

test("pages: return page and done page load no inline script; scripts never log or keep the token", async () => {
  const h = await harness();
  try {
    const ret = await h.call("GET", "/api/auth/identity/google/return");
    assert.equal(ret.status, 200);
    assert.equal(ret.headers.get("cache-control"), "no-store");
    assert.match(ret.headers.get("content-security-policy") || "", /default-src 'none'; script-src 'self'/);
    assert.doesNotMatch(ret.text, /<script>/);
    assert.equal((await h.call("GET", "/api/auth/identity/evil/return")).status, 404);
    const js = await h.call("GET", "/api/auth/identity/return.js");
    assert.match(js.text, /history\.replaceState/);
    assert.match(js.text, /sessionStorage/);
    assert.doesNotMatch(js.text, /console\./);
    assert.doesNotMatch(js.text, /localStorage/);
    const done = await h.call("GET", "/app-handoff/done");
    assert.equal(done.status, 200);
    assert.doesNotMatch(done.text, /<script/);
  } finally { await h.close(); }
});

test("no token, sub or ticket ever reaches the logs or the audit trail", async () => {
  const h = await harness();
  h.addAccount(TEACHER, "pw");
  try {
    const marker = "sub-SECRET-marker-123";
    await linkViaWeb(h, TEACHER, marker, "secret.person@gmail.com");
    const flow = await startWeb(h, "signin");
    const token = await idToken({ sub: marker, nonce: flow.nonce });
    const done = await complete(h, "google", { state: flow.state, id_token: token, bind: flow.bind });
    await h.call("POST", "/api/auth/identity/redeem", { ticket: done.json.ticket });
    const badFlow = await startWeb(h, "signin");
    const badToken = await idToken({ sub: marker, nonce: badFlow.nonce }, { key: other.privateKey });
    await complete(h, "google", { state: badFlow.state, id_token: badToken, bind: badFlow.bind });
    const haystack = [...logged, ...h.audits.map((a) => JSON.stringify(a))].join("\n");
    for (const secret of [marker, token, badToken, done.json.ticket, flow.state, flow.nonce, flow.bind, "secret.person@gmail.com", subjectHash("google", marker)]) {
      assert.equal(haystack.includes(secret), false, `leaked: ${String(secret).slice(0, 12)}…`);
    }
    /* والسجلّ المخزَّن لا يحمل المعرّف الخام ولا البريد */
    const stored = JSON.stringify([...h.links.values()]);
    assert.equal(stored.includes(marker), false);
    assert.equal(stored.includes("secret.person@gmail.com"), false);
  } finally { await h.close(); }
});

test("admin accounts are password + passkey only: no link start, old links refused", async () => {
  const h = await harness();
  h.addAccount(ADMIN, "admin-pw");
  try {
    /* a link written before the rule (or by hand) */
    h.store.putLink({ id: linkId("google", subjectHash("google", "admin-sub")), provider: "google", subHash: subjectHash("google", "admin-sub"), role: "teacher", userId: ADMIN.userId, label: "x", linkedAt: new Date().toISOString(), linkedAtMs: Date.now() });
    /* the same link would sign in a linkable account… */
    assert.equal((await signInViaWeb(h, "admin-sub")).json.redirect, "/?idp=continue&provider=google");
    h.accounts.get(`teacher:${ADMIN.userId}`)!.linkable = false;
    const start = await h.call("POST", "/api/auth/identity/link/start", { provider: "google" }, sessionHeader(ADMIN));
    assert.equal(start.status, 403);
    assert.equal(start.json.code, "admin-excluded");
    assert.match(start.json.error, /الإدارة/);
    const list = await h.call("GET", "/api/auth/identity/links", undefined, sessionHeader(ADMIN));
    assert.equal(list.json.reason, "admin-excluded");
    assert.equal(list.json.links.length, 0);
    assert.equal((await signInViaWeb(h, "admin-sub")).json.redirect, "/?idp=not-linked&provider=google");
  } finally { await h.close(); }
});

test("rate limits: generous per-route defaults — a 40-student class behind one NAT never sees 429", async () => {
  const h = await harness({ limits: null });
  try {
    for (const route of ["providers", "signinStart", "complete", "redeemFailures", "linkConfirm"] as const)
      assert.ok(IDENTITY_RATE_LIMITS[route] >= 60, route);
    const reads = await Promise.all(Array.from({ length: 40 }, () => h.call("GET", "/api/auth/identity/providers")));
    const starts = await Promise.all(Array.from({ length: 40 }, () => h.call("POST", "/api/auth/identity/signin/start", { provider: "google" })));
    assert.ok(reads.every((r) => r.status === 200));
    assert.ok(starts.every((r) => r.status === 200));
    /* static pages carry no limiter at all */
    for (const path of ["/api/auth/identity/start.js", "/api/auth/identity/return.js", "/app-handoff/done"]) {
      const res = await h.call("GET", path);
      assert.equal(res.status, 200, path);
      assert.equal(res.headers.get("ratelimit-limit") ?? res.headers.get("ratelimit"), null, path);
    }
  } finally { await h.close(); }
});

test("rate limits: each route has its own budget; exhausting one leaves the others open", async () => {
  const h = await harness({ limits: { ...unlimited(), signinStart: 2 } });
  try {
    for (let i = 0; i < 2; i += 1) assert.equal((await h.call("POST", "/api/auth/identity/signin/start", { provider: "google" })).status, 200);
    assert.equal((await h.call("POST", "/api/auth/identity/signin/start", { provider: "google" })).status, 429);
    assert.equal((await h.call("GET", "/api/auth/identity/providers")).status, 200);
    assert.equal((await h.call("POST", "/api/auth/identity/link/start", { provider: "google" })).status, 401);
  } finally { await h.close(); }
});

test("rate limits: /redeem counts failures only", async () => {
  const h = await harness({ limits: { ...unlimited(), redeemFailures: 3 } });
  h.addAccount(TEACHER, "pw");
  try {
    await linkViaWeb(h, TEACHER, "sub-1");
    for (let i = 0; i < 5; i += 1) {
      const done = await signInViaWeb(h, "sub-1");
      assert.equal((await h.call("POST", "/api/auth/identity/redeem", { ticket: done.json.ticket })).status, 200, `success ${i}`);
    }
    for (let i = 0; i < 3; i += 1) assert.equal((await h.call("POST", "/api/auth/identity/redeem", { ticket: "A".repeat(43) })).status, 400);
    assert.equal((await h.call("POST", "/api/auth/identity/redeem", { ticket: "A".repeat(43) })).status, 429);
  } finally { await h.close(); }
});

test("origin check: cross-site browser POSTs are refused; same-origin and allowlisted origins pass", async () => {
  const h = await harness({ production: true, env: { IDENTITY_EXTRA_ORIGINS: "https://meras-320eb.firebaseapp.com" } });
  const host = { "x-forwarded-host": "mirasedu.web.app" };
  try {
    const post = (headers: Record<string, string>) => h.call("POST", "/api/auth/identity/signin/start", { provider: "google" }, { ...host, ...headers });
    assert.equal((await post({ "sec-fetch-site": "same-origin", origin: "https://mirasedu.web.app" })).status, 200);
    assert.equal((await post({ "sec-fetch-site": "same-site", origin: "https://meras-320eb.firebaseapp.com" })).status, 200);
    assert.equal((await post({})).status, 200); // not a browser: nothing to forge
    assert.equal((await post({ "sec-fetch-site": "cross-site", origin: "https://evil.example" })).status, 403);
    assert.equal((await post({ "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal((await post({ origin: "https://evil.example" })).status, 403);
    assert.equal((await post({ origin: "http://localhost:3000" })).status, 403); // no localhost in production
    assert.equal((await post({ origin: "null" })).status, 403);
    for (const [method, path] of [["POST", "/api/auth/identity/google/complete"], ["POST", "/api/auth/identity/redeem"], ["POST", "/api/auth/identity/link/confirm"], ["POST", "/api/auth/identity/link/start"], ["DELETE", "/api/auth/identity/links/google"]] as const) {
      const res = await h.call(method, path, method === "DELETE" ? undefined : {}, { ...host, "sec-fetch-site": "cross-site", origin: "https://evil.example" });
      assert.equal(res.status, 403, `${method} ${path}`);
    }
  } finally { await h.close(); }
});

test("الطالب كالأستاذ: كل كتابة لكلمة مروره تسجّل وقتها، وربطٌ أقدم منها ساقط", async () => {
  const { readFileSync } = await import("node:fs");
  const server = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
  // حساب الطالب في findIdentityAccount يقرأ passwordUpdatedAt بدل الصفر الثابت.
  const studentBlock = server.slice(server.indexOf("function findIdentityAccount("), server.indexOf("function identitySignInUser("));
  assert.match(studentBlock, /student\.passwordUpdatedAt/);
  assert.doesNotMatch(studentBlock.slice(studentBlock.indexOf("const student")), /credentialsChangedAtMs: 0/);
  // كل كتابة لـpasswordHash في سجل طالب (تحديث أو إنشاء) تكتب passwordUpdatedAt بجانبها.
  const studentWrites = [...server.matchAll(/updateStudent\([^)]*?\{[\s\S]{0,200}?passwordHash: hashPasswordSecure[\s\S]{0,120}?\}/g)];
  assert.ok(studentWrites.length >= 2);
  for (const m of studentWrites) assert.match(m[0], /passwordUpdatedAt/);
  for (const marker of ['passwordHash: hashPasswordSecure(String(registrationParams?.password || ""))', 'passwordHash: hashPasswordSecure(crypto.randomBytes(9).toString("base64url"))']) {
    const at = server.indexOf(marker);
    assert.ok(at > 0, marker);
    assert.match(server.slice(at, at + 200), /passwordUpdatedAt/);
  }
});

test("دخول الطالب بأبل أو قوقل يمرّ بقفل الجهاز الصارم نفسه الذي يمرّ به الدخول بالرقم الجامعي", async () => {
  const { readFileSync } = await import("node:fs");
  const server = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
  // 1) الدخول المربوط يُصدر الجلسة عبر responseForPasskeyUser بنوع identity، لا بمسارٍ خاص.
  const signIn = server.slice(server.indexOf("  signIn(req, res, ref, provider) {"), server.indexOf("  audit(req, entry) {"));
  assert.match(signIn, /responseForPasskeyUser\(req, \{ role: ref\.role \}, user, \{\s*kind: "identity"/);
  // 2) في responseForPasskeyUser: فرع الطالب يفحص الإيقاف ثم بصمة الجهاز بالقفل الصارم عند identity،
  //    ويرمي خطأً إن لم يكن الجهاز مصرّحاً (لا جلسة تُصدر).
  const fn = server.slice(server.indexOf("function responseForPasskeyUser("), server.indexOf("function responseForPasskeyUser(") + 6000);
  const student = fn.slice(fn.indexOf("const student = user.raw"));
  assert.match(student, /isAccessBlocked[\s\S]*?statusCode = 403[\s\S]*?throw err/);
  assert.match(student, /validateSessionFingerprint\(\s*req,\s*student,\s*via\.kind === "identity" \? \{ strictLoginSurface: true \} : undefined,?\s*\)/);
  assert.match(student, /if \(!sessionValidation\.isValid && !sebLoginPass\) \{[\s\S]*?throw err;\s*\}/);
  // 3) وهو الفحص نفسه في /api/auth/login.
  const login = server.slice(server.indexOf('app.post("/api/auth/login"'));
  assert.match(login.slice(0, 20000), /validateSessionFingerprint\(req, student, \{\s*strictLoginSurface: true,\s*\}\)/);
});
