// بطاقة الاختبار/المشروع الحيّة (Live Activity): تسجيل رموز الجهاز، وإيقاظ الموزّع من Cloud Tasks.
// المنطق في ./miras-live-service؛ هنا المسارات وحدها.
import type { Express, Request, RequestHandler, Response } from "express";
import rateLimit from "express-rate-limit";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { liveClientKey, liveTriggerAuth, wakeQueue } from "./live-trigger";
import { LiveError, type MirasLive } from "./miras-live-service";
import type { LiveUser } from "./miras-live";

const WINDOW_MS = 10 * 60 * 1000;
const callerKey = (req: Request) => liveClientKey(String(req.socket?.remoteAddress || req.ip || ""), req.headers["x-forwarded-for"]);
const limiter = (max: number) => rateLimit({
  windowMs: WINDOW_MS, max, standardHeaders: true, legacyHeaders: false, validate: false,
  // The unforgeable last public hop only: a caller-written X-Forwarded-For can never mint a fresh bucket.
  keyGenerator: (req) => callerKey(req as Request), message: { ok: false, error: "Too many requests" },
});

const failure = (error: unknown): { status: number; body: Record<string, unknown> } => {
  if (error instanceof LiveError) {
    if (error.code === "INVALID") return { status: 400, body: { ok: false, error: "Invalid registration" } };
    if (error.code === "FORBIDDEN") return { status: 403, body: { ok: false, error: "Not available" } };
    // The person already has every card allowed: asking again cannot succeed, so this is not a 429.
    if (error.code === "TOO_MANY") return { status: 409, body: { ok: false, error: "Too many registrations", code: "LIVE_ACTIVITY_CAP" } };
  }
  return { status: 503, body: { ok: false, error: "Live Activity unavailable" } };
};

/** A tiny JSON body, read here rather than by the global 50 MB parser's result: anything bigger is refused. */
const small: RequestHandler = (req, res, next) => {
  const body = req.body;
  if (body && typeof body === "object" && JSON.stringify(body).length <= 8 * 1024) return next();
  res.status(413).json({ ok: false, error: "Too large" });
};

const GOOGLE_JWKS = "https://www.googleapis.com/oauth2/v3/certs";

type Deps = {
  live: MirasLive;
  /** The signed-in person (a student or a teacher) as `student:<id>` / `teacher:<email>` (an admin is a teacher of their own courses); null: no valid session. */
  sessionUser: (req: Request) => LiveUser | null;
  /** Demo sessions (a synthetic sandbox) never register a device. */
  isDemo: () => boolean;
  /** The wake-up signer's account and the hosts it may address: env LIVE_TRIGGER_SA / LIVE_EVENTS_HOSTS. */
  env?: () => Record<string, string | undefined>;
  /** Checks a Google ID token's signature, issuer and expiry; replaced in tests. */
  verify?: (idToken: string) => Promise<any>;
  /** Waits until the in-memory database is loaded (a wake can be the request that starts a cold instance). */
  ready?: () => Promise<void>;
  /** Books a wake for people left over when one run has used its time. */
  overflow?: (users: string[]) => Promise<void>;
};

/**
 * Mounted BEFORE the durability guard and every session gate: a Cloud Task and a phone with no page open carry no session.
 * The wake-up (OIDC: one service account, verified e-mail, an audience on this service's own host, refused calls only are
 * rate limited), unregister and remove-start (proof: the token itself), register with a device key, and the two routes that
 * use the page's own session (register, start-token), which verify it themselves.
 */
export function registerMirasLiveRoutes(app: Express, deps: Deps) {
  const env = deps.env ?? (() => process.env);
  const jwks = createRemoteJWKSet(new URL(GOOGLE_JWKS));
  const verify = deps.verify ?? (async (idToken: string) => (await jwtVerify(idToken, jwks, { issuer: ["https://accounts.google.com", "accounts.google.com"] })).payload);
  // Applied to refused calls only: a verified wake-up must never be counted.
  const refusedLimiter = limiter(60);
  // A ceiling on every caller of the wake route, verified or not; far above what Cloud Tasks sends from one source.
  const wakeFloodLimiter = limiter(1000);
  const wakeAuth = liveTriggerAuth({
    serviceAccount: () => String(env().LIVE_TRIGGER_SA || ""),
    audienceHosts: () => String(env().LIVE_EVENTS_HOSTS || ""),
    verify,
    refused: (req, res, status) => refusedLimiter(req, res, () => res.status(status).end()),
  });

  const queue = wakeQueue({
    budgetMs: 20_000,
    run: (user) => deps.live.reconcileUser(user),
    overflow: async (users) => {
      if (deps.overflow) return deps.overflow(users);
      for (const user of users) await deps.live.bookWake(user, { at: Math.ceil((Date.now() + 60_000) / 1000) * 1000, kind: "check" });
    },
  });

  // A Cloud Task posts {userId}. One run is owned by whoever finds none; that request stays open (Cloud Run has CPU only
  // while a request is open). A call that finds a run in progress leaves its user for that run and answers 204 at once.
  app.post("/api/miras-live/wake", wakeFloodLimiter, wakeAuth as unknown as RequestHandler, small, async (req: Request, res: Response) => {
    const raw = typeof req.body?.userId === "string" && req.body.userId.length <= 160 ? req.body.userId : "";
    const user = /^(student|teacher):[^\s]{1,150}$/.test(raw) ? raw : "";
    if (!user) return void res.status(204).end();
    try {
      await deps.ready?.();
      await queue.wake([user]);
      res.status(204).end();
    } catch (error) {
      console.warn("[MirasLive] wake failed:", error);
      res.status(503).end(); // Cloud Tasks delivers again
    }
  });

  const open = limiter(1200);
  app.post("/api/miras-live/unregister", open, small, async (req: Request, res: Response) => {
    try {
      await deps.live.unregisterActivity({ activityId: req.body?.activityId, token: req.body?.token });
      res.json({ ok: true });
    } catch (error) {
      const f = failure(error);
      res.status(f.status).json(f.body);
    }
  });
  app.post("/api/miras-live/start-token/remove", open, small, async (req: Request, res: Response) => {
    try {
      await deps.live.removeStartToken({ deviceId: req.body?.deviceId, token: req.body?.token });
      res.json({ ok: true });
    } catch (error) {
      const f = failure(error);
      res.status(f.status).json(f.body);
    }
  });

  // An activity token from a phone whose page is not open (a card the server started): proved by the device key.
  app.post("/api/miras-live/register-device", open, small, async (req: Request, res: Response) => {
    try {
      await deps.ready?.();
      const who = await deps.live.authorizeDevice(req.body?.deviceId, req.body?.deviceKey);
      if (!who) return void res.status(401).json({ ok: false, error: "Unknown device" });
      await deps.live.registerActivity(who, req.body);
      res.json({ ok: true });
    } catch (error) {
      const f = failure(error);
      res.status(f.status).json(f.body);
    }
  });

  // With the page's own session (the native request travels through the page, see MirasWebTransport in the app).
  const sessioned = (handler: (user: LiveUser, req: Request) => Promise<Record<string, unknown>>): RequestHandler => async (req, res) => {
    if (deps.isDemo()) return void res.status(403).json({ ok: false, error: "Not available in the demo" });
    const user = deps.sessionUser(req);
    if (!user) return void res.status(401).json({ ok: false, error: "Session required" });
    try {
      await deps.ready?.();
      res.json({ ok: true, ...(await handler(user, req)) });
    } catch (error) {
      const f = failure(error);
      res.status(f.status).json(f.body);
    }
  };
  const limit = limiter(600);
  app.post("/api/miras-live/register", limit, small, sessioned(async (user, req) => { await deps.live.registerActivity({ user }, req.body); return {}; }));
  app.post("/api/miras-live/start-token", limit, small, sessioned(async (user, req) => ({ ...(await deps.live.registerStartToken({ user }, req.body)) })));
  // The moments the server holds for the signed-in person (kinds, times, counts and the opaque id of their own exam or project in
  // each key; never a title, a course, a name or a student), so the open app draws the same card
  // the server would push; teachers' counts exist only here. Read only.
  app.get("/api/miras-live/moments", limit, sessioned(async (user) => ({ moments: deps.live.momentsFor(user) })));
}
