/**
 * Who may wake the Live Activity dispatch (a Cloud Task, with a Google-signed OIDC token), how the wake-ups are queued,
 * and the «one remote start per device and deadline» ledger. Pure apart from what is injected.
 */

export type TriggerClaims = { email?: string; email_verified?: boolean; aud?: string | string[] };

export type TriggerAuthOptions = {
  /** The one service account every wake-up is signed with. Empty: nobody is let in. */
  serviceAccount: () => string;
  /** Host names this service answers on; the token's audience must be a URL on one of them. */
  audienceHosts: () => string;
  /** Checks signature, issuer and expiry; throws on a token Google did not sign. */
  verify: (idToken: string) => Promise<TriggerClaims | undefined>;
  /** Answers a refused request: the place for a rate limit, which a verified call never meets. */
  refused?: (req: any, res: any, status: 401 | 403) => unknown;
};

const audienceHost = (aud: string) => {
  try {
    const url = new URL(aud);
    return url.protocol === "https:" ? url.host.toLowerCase() : "";
  } catch {
    return "";
  }
};

export function triggerClaimsAllowed(claims: TriggerClaims | undefined, serviceAccount: string, hosts: string): boolean {
  if (!claims || !serviceAccount || claims.email_verified !== true || claims.email !== serviceAccount) return false;
  const allowed = new Set(hosts.toLowerCase().split(/[|,\s]+/).filter(Boolean));
  return [claims.aud ?? []].flat().some((aud) => allowed.has(audienceHost(aud)));
}

export function liveTriggerAuth(options: TriggerAuthOptions) {
  return async (req: { headers: { authorization?: string } }, res: { status: (code: number) => { end: () => unknown } }, next: () => void) => {
    const refuse = (status: 401 | 403) => void (options.refused ? options.refused(req, res, status) : res.status(status).end());
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization || "")?.[1];
    if (!token) return refuse(401);
    let claims: TriggerClaims | undefined;
    try { claims = await options.verify(token); } catch { return refuse(401); }
    if (!triggerClaimsAllowed(claims, options.serviceAccount(), options.audienceHosts())) return refuse(403);
    next();
  };
}

/**
 * Wake-ups arrive in bursts (a student edits a project, a task fires). One caller OWNS the run and awaits it, because on
 * Cloud Run the CPU is only there while a request is open; every other caller only leaves its user id and returns at
 * once, since the owner drains the set again before it finishes. The owner stops at `budgetMs`: users left over are
 * handed to `overflow` (which books a task for each) instead of being held in the open request.
 */
export function wakeQueue(options: {
  run: (userId: string) => Promise<void>;
  /** Pause between two users of one run, and the least time between two runs for the same user. */
  perUserMinMs?: number;
  budgetMs?: number;
  overflow?: (userIds: string[]) => Promise<void>;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  const minGap = options.perUserMinMs ?? 20_000;
  const budget = options.budgetMs ?? 40_000;
  const pending = new Set<string>();
  const lastRun = new Map<string, number>();
  const failures = new Map<string, number>();
  let owner: Promise<void> | null = null;

  async function drain() {
    const started = now();
    while (pending.size) {
      if (now() - started > budget) {
        const rest = [...pending];
        pending.clear();
        await options.overflow?.(rest).catch(() => undefined);
        return;
      }
      const [userId] = pending;
      pending.delete(userId);
      // A user is looked at at most once per gap: a burst of edits is one reading, taken after the last of them.
      if (now() - (lastRun.get(userId) ?? -Infinity) < minGap) {
        await options.overflow?.([userId]).catch(() => undefined);
        continue;
      }
      lastRun.set(userId, now());
      if (lastRun.size > 5000) for (const [key, at] of lastRun) if (now() - at > minGap) lastRun.delete(key);
      try {
        await options.run(userId);
        failures.delete(userId);
      } catch {
        // A failed reading is looked at again later, a few times; after that the next write or heartbeat takes over.
        const n = (failures.get(userId) ?? 0) + 1;
        if (n < 3) { failures.set(userId, n); await options.overflow?.([userId]).catch(() => undefined); }
        else failures.delete(userId);
      }
    }
  }

  return {
    /** Resolves when this caller has nothing left to wait for: after the run it owns, or at once when another caller owns it. */
    wake(userIds: string[]): Promise<void> {
      for (const id of userIds) if (id) pending.add(id);
      if (owner) return Promise.resolve();
      const run = drain().finally(() => { owner = null; });
      // The owner's request awaits `run` and answers for it; nothing else holds it, so a failure must never become an
      // unhandled rejection (that would take the whole process down).
      run.catch(() => undefined);
      owner = run;
      return run;
    },
    get pendingCount() { return pending.size; },
  };
}

export type StartLedger = { id: string; create: (data: Record<string, unknown>) => Promise<unknown>; delete: () => Promise<unknown> };

/**
 * One remote start per device and deadline, across instances: `create` fails with ALREADY_EXISTS (6) when the entry is
 * there. A send that did not go out frees the entry so a later wake tries again.
 */
export async function startOncePerDevice<R extends { sent: boolean }>(ledger: StartLedger, started: Set<string>,
  entry: Record<string, unknown>, send: () => Promise<R>): Promise<R | null> {
  if (started.has(ledger.id)) return null;
  try {
    await ledger.create(entry);
  } catch (error: any) {
    if (error?.code === 6) started.add(ledger.id);
    return null;
  }
  let result: R | null = null;
  try {
    result = await send();
  } finally {
    if (!result?.sent) await ledger.delete();
  }
  if (result.sent) {
    if (started.size > 5000) started.clear();
    started.add(ledger.id);
  }
  return result;
}

/** A small fixed-window counter kept in memory (per instance). */
export class WindowBudget {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  constructor(readonly max: number, readonly windowMs: number = 10 * 60 * 1000, private readonly maxKeys = 20000) {}
  private entry(key: string, now: number) {
    const found = this.hits.get(key);
    if (found && found.resetAt > now) return found;
    if (found) this.hits.delete(key);
    return undefined;
  }
  exhausted(key: string, now = Date.now()): boolean { return (this.entry(key, now)?.count ?? 0) >= this.max; }
  spend(key: string, now = Date.now()): void {
    const found = this.entry(key, now);
    if (found) { found.count += 1; return; }
    if (this.hits.size >= this.maxKeys) {
      for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
      for (const k of this.hits.keys()) {
        if (this.hits.size < this.maxKeys) break;
        this.hits.delete(k);
      }
    }
    this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
  }
}

/**
 * Rate-limit keys for a caller: the last public hop of X-Forwarded-For (the one Cloud Run's front end appended, which a
 * caller cannot forge), after dropping hops added inside Google's network. Behind the Firebase Hosting rewrite that hop
 * is a Hosting edge shared by many people, so it is only a flood backstop.
 */
export function liveClientKey(socketAddress: string, forwardedFor: unknown, normalize: (ip: string) => string = (ip) => ip): string {
  const hops = String(Array.isArray(forwardedFor) ? forwardedFor.join(",") : forwardedFor || "").split(",").map(cleanHop).filter(Boolean);
  const chain = [...hops, cleanHop(socketAddress)].filter(Boolean);
  while (chain.length > 1 && isInternalAddress(chain[chain.length - 1])) chain.pop();
  const lastHop = chain[chain.length - 1] || "-";
  return isIpAddress(lastHop) ? normalize(lastHop) : lastHop;
}

const cleanHop = (hop: unknown) => String(hop || "").trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
const isIpAddress = (text: string) =>
  /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(text) ||
  (text.length <= 45 && text.includes(":") && /^[0-9a-f:.]+$/.test(text));
const isInternalAddress = (ip: string) =>
  /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip) ||
  ip === "::1" || /^f[cd][0-9a-f]{2}:/.test(ip) || /^fe[89ab][0-9a-f]:/.test(ip) || !isIpAddress(ip);
