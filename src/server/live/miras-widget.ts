/**
 * Miras's half of the Home Screen widgets (apple/GlanceKit, ./widget-glance.ts): whose reading a key opens, what it says, and
 * who is told that it changed.
 *
 * Read only. The reading is made of the same moments as the Live Activity card (./miras-live), from the server's in-memory
 * database: kinds, times, course codes and names, and for a teacher how many submissions wait for marking. Never a title, a
 * grade, a score, a question, an answer, an integrity flag or a person's name.
 *
 * It costs no new database read per change and none per widget refresh while a key is in this instance's memory. The only
 * unknown-key work is one document read, behind the route's limit; nothing unauthenticated writes.
 * WIDGET_GLANCE=off stops the reading, WIDGET_PUSH=off stops the pushes.
 */
import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { liveClientKey } from "./live-trigger";
import {
  createGlance, createOwnerDispatch, glanceBearer, glanceHash, glanceSha, validGlanceKey,
  type GlancePushResult, type GlanceRecord, type GlanceStore,
} from "./widget-glance";
import { liveMoments, waitingForMark, type LiveSources, type LiveUser } from "./miras-live";
import type { LivePerson } from "./miras-live-service";

export const WIDGET_KEY_COLLECTION = "mirasWidgetKeys";
export const MAX_ITEMS = 30;
const MAX_COURSES = 20;
/** A key another instance withdrew stops being answered here after this long at most (the phone erased it at once). */
const CACHE_MS = 10 * 60 * 1000;
const HOLDERS_MS = 30 * 60 * 1000;

export type WidgetItem = { id: string; kind: "exam" | "project"; course: string; end: number; start?: number; due?: number; state?: "returned" | "extended" };
export type WidgetReading = { role: "student" | "teacher"; items: WidgetItem[]; waiting: number; courses: { code: string; name: string }[] };

export type WidgetPerson = NonNullable<LivePerson>;
export type CourseName = (code: string) => string;

const seconds = (ms: number) => Math.floor(ms / 1000);
const RANK = { returned: 3, extension: 2, project: 1, exam: 1 } as const;

/** The person's own reading. Same moments, windows and ends as the card: the two never disagree. */
export function widgetReading(person: WidgetPerson, nowMs: number, courseName: CourseName = () => ""): WidgetReading {
  const sources: LiveSources = person.sources;
  const courseOf = new Map<string, string>();
  for (const e of sources.exams ?? []) courseOf.set(`exam:${String(e?.id ?? "")}`, String(e?.courseCode ?? ""));
  for (const p of sources.projects ?? []) courseOf.set(`project:${String(p?.id ?? "")}`, String(p?.courseCode ?? ""));
  const best = new Map<string, { rank: number; item: WidgetItem }>();
  for (const m of liveMoments(sources, person.role, nowMs)) {
    const kind = m.kind === "exam" ? "exam" : m.kind === "project" || m.kind === "returned" || m.kind === "extension" || m.kind === "handins" ? "project" : null;
    if (!kind || m.doneAtMs !== null || m.endMs <= nowMs) continue;
    const raw = m.key.split(":")[1] ?? "";
    const id = `${kind}:${raw}`;
    const rank = RANK[m.kind as keyof typeof RANK] ?? 1;
    if ((best.get(id)?.rank ?? 0) >= rank) continue;
    const item: WidgetItem = { id, kind, course: courseOf.get(id) ?? "", end: seconds(m.endMs) };
    if (m.startMs !== null) item.start = seconds(m.startMs);
    if (m.dueMs) item.due = seconds(m.dueMs);
    if (m.kind === "returned") item.state = "returned";
    if (m.kind === "extension") item.state = "extended";
    best.set(id, { rank, item });
  }
  const items = [...best.values()].map((b) => b.item).sort((a, b) => a.end - b.end || a.id.localeCompare(b.id)).slice(0, MAX_ITEMS);
  const waiting = person.role === "teacher"
    ? (sources.submissions ?? []).filter((s) => String(s?.kind ?? "") !== "" && waitingForMark(s)).length
    : 0;
  const codes = [...new Set([...items.map((i) => i.course), ...person.courses].filter(Boolean))].sort();
  const courses = codes.map((code) => ({ code, name: courseName(code).slice(0, 60) || code })).slice(0, MAX_COURSES);
  return { role: person.role, items, waiting: Math.min(waiting, 9999), courses };
}

/** A moment that should not wait the ordinary gap between two refreshes: something given back, or ending within two hours. */
export const urgentReading = (r: WidgetReading, nowMs: number) => r.items.some((i) => i.state === "returned" || i.end * 1000 - nowMs < 2 * 3600_000);

export function firestoreWidgetStore(db: () => any | null): GlanceStore & { all(): Promise<Array<{ id: string; record: GlanceRecord }>> } {
  const col = () => {
    const at = db();
    if (!at) throw new Error("GLANCE_STORAGE_UNAVAILABLE");
    return at.collection(WIDGET_KEY_COLLECTION);
  };
  const rows = (snap: any) => snap.docs.map((d: any) => ({ id: d.id, record: d.data() as GlanceRecord }));
  return {
    get: async (id) => { const snap = await col().doc(id).get(); return snap.exists ? snap.data() : null; },
    set: async (id, value) => { await col().doc(id).set(value); },
    patch: async (id, value) => {
      try { await col().doc(id).update(value); } catch (error: any) { if (error?.code !== 5) throw error; } // 5: withdrawn meanwhile
    },
    remove: async (id) => { await col().doc(id).delete(); },
    byOwner: async (owner) => rows(await col().where("owner", "==", owner).limit(50).get()),
    all: async () => rows(await col().limit(5000).get()),
  };
}

export type WidgetDeps = {
  store: GlanceStore & { all(): Promise<Array<{ id: string; record: GlanceRecord }>> };
  /** From memory, no database read. Null: no such person any more (or no longer allowed). */
  person: (user: LiveUser) => LivePerson;
  courseName?: CourseName;
  /** Resolves when the in-memory database is loaded; rejects when it cannot be. */
  ready?: () => Promise<void>;
  send: (kind: "widgets" | "background", token: string) => Promise<GlancePushResult>;
  now?: () => number;
  env?: () => Record<string, string | undefined>;
  log?: (message: string, detail?: unknown) => void;
};

export function createMirasWidget(deps: WidgetDeps) {
  const now = deps.now ?? Date.now;
  const env = deps.env ?? (() => process.env);
  const log = deps.log ?? (() => undefined);
  const base = deps.store;

  /** Records seen lately, so a widget refresh costs no read. This instance's own writes keep it in step. */
  const cache = new Map<string, { record: GlanceRecord; at: number }>();
  const remember = (id: string, record: GlanceRecord) => {
    if (cache.size > 5000) cache.clear();
    cache.set(id, { record, at: now() });
  };
  /** Who holds a key: read once, then every half hour, only when something changed. */
  let index: Map<string, GlanceRecord> | null = null;
  let indexAt = 0;
  async function holders() {
    if (!index || now() - indexAt > HOLDERS_MS) {
      index = new Map((await base.all()).map((e) => [e.id, e.record]));
      indexAt = now();
    }
    return index;
  }
  const store: GlanceStore = {
    async get(id) {
      const hit = cache.get(id);
      if (hit && now() - hit.at < CACHE_MS) return hit.record;
      cache.delete(id);
      const record = await base.get(id);
      if (record) remember(id, record);
      return record;
    },
    async set(id, value) { await base.set(id, value); remember(id, value); index?.set(id, value); },
    async patch(id, value) {
      await base.patch(id, value);
      const hit = cache.get(id);
      if (hit) hit.record = { ...hit.record, ...value };
      const known = index?.get(id);
      if (known) index!.set(id, { ...known, ...value });
    },
    async remove(id) { await base.remove(id); cache.delete(id); index?.delete(id); },
    byOwner: (owner) => base.byOwner(owner),
  };

  const read = async (record: Pick<GlanceRecord, "owner">) => {
    await deps.ready?.();
    const person = deps.person(record.owner);
    return person ? widgetReading(person, now(), deps.courseName) : ("refused" as const);
  };
  const switches = { readingOn: () => env().WIDGET_GLANCE !== "off", pushOn: () => env().WIDGET_PUSH !== "off" };
  const glance = createGlance({ store, send: deps.send, now, read, ...switches });
  // The same rules, over the list already in memory: telling people about a change never queries for their keys.
  const notifier = createGlance({
    store: { ...store, byOwner: async (owner) => [...(await holders())].filter(([, r]) => r.owner === owner).map(([id, record]) => ({ id, record })) },
    send: deps.send, now, read, ...switches,
  });

  const users = new Set<LiveUser>();
  const codes = new Set<string>();
  const urgent = new Set<LiveUser>();
  const dispatch = createOwnerDispatch({
    owners: async () => [...new Set([...(await holders()).values()].map((r) => r.owner))],
    changed: async (owner) => {
      const result = await notifier.changed(owner, { urgent: urgent.has(owner) });
      if (result === "deferred") users.add(owner); // Held back by the gap: looked at again with the next change.
      return result;
    },
    now,
  });

  function hashes(wanted: Set<string>): Map<string, string> {
    const named = new Set(users), courses = new Set(codes);
    users.clear();
    codes.clear();
    const out = new Map<string, string>();
    for (const owner of wanted) {
      if (!named.has(owner) && !courses.size) continue;
      const person = deps.person(owner);
      if (!person) continue;
      if (!named.has(owner) && !person.courses.some((c) => courses.has(c))) continue;
      const reading = widgetReading(person, now(), deps.courseName);
      if (urgentReading(reading, now())) urgent.add(owner); else urgent.delete(owner);
      out.set(owner, glanceHash(reading));
    }
    return out;
  }

  return {
    /** The caller has proved who this is with their own session. */
    async enroll(owner: LiveUser, body: any) {
      await deps.ready?.();
      if (!deps.person(owner)) return { status: 403 };
      const answer = await glance.enroll({ key: body?.key, owner, language: body?.language, deviceId: body?.deviceId, device: body?.device });
      if (answer.status === 200) dispatch.add(owner);
      return answer;
    },
    snapshot: (key: string, input: { known?: unknown; push?: unknown }) => glance.snapshot(key, input),
    /** Deletes only a key that exists: a made-up one costs a read at most, never a write. */
    async revoke(key: string) {
      if (validGlanceKey(key) && (await store.get(glanceSha(key)))) await store.remove(glanceSha(key));
      return { status: 200, body: { ok: true } };
    },
    /** An exam, project or submission was saved. Never throws, and nothing that matters waits for it. */
    async noteChanged(change: { users?: LiveUser[]; courseCodes?: string[] }) {
      try {
        if (!switches.readingOn() || !switches.pushOn()) return;
        for (const u of change.users ?? []) if (u && users.size < 500) users.add(u);
        for (const c of change.courseCodes ?? []) if (c && codes.size < 100) codes.add(c);
        await dispatch.run(hashes);
      } catch (error) {
        log("widget change not sent", error);
      }
    },
  };
}
export type MirasWidget = ReturnType<typeof createMirasWidget>;

type RouteDeps = { widget: MirasWidget; sessionUser: (req: Request) => LiveUser | null; isDemo: () => boolean };

/** Mounted beside the Live Activity routes, before the session and durability gates: a widget carries no session. */
export function registerMirasWidgetRoutes(app: Express, deps: RouteDeps) {
  const limit = (max: number) => rateLimit({
    windowMs: 10 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, validate: false,
    keyGenerator: (req) => liveClientKey(String(req.socket?.remoteAddress || req.ip || ""), req.headers["x-forwarded-for"]),
    message: { ok: false, error: "Too many requests" },
  });
  const run = async (res: Response, work: () => Promise<{ status: number; body?: object }>) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const answer = await work();
      if (answer.body) res.status(answer.status).json(answer.body); else res.status(answer.status).end();
    } catch (error) {
      console.warn("[MirasWidget] request failed:", error instanceof Error ? error.message : "unknown");
      res.status(503).end();
    }
  };
  // A campus shares one address: far above what the system asks of the widgets behind it.
  const reads = limit(1200), writes = limit(300);
  app.post("/api/widget/snapshot", reads, (req, res) => {
    const key = glanceBearer(req.headers.authorization);
    if (!key) return void res.status(401).end();
    void run(res, () => deps.widget.snapshot(key, { known: req.body?.known, push: req.body?.push }));
  });
  app.post("/api/widget/revoke", writes, (req, res) => void run(res, () => deps.widget.revoke(glanceBearer(req.headers.authorization))));
  app.post("/api/widget/enroll", writes, (req, res) => {
    if (deps.isDemo()) return void res.status(403).end();
    const user = deps.sessionUser(req);
    if (!user) return void res.status(401).end();
    void run(res, () => deps.widget.enroll(user, req.body));
  });
}
