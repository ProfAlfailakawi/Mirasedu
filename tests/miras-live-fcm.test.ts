import test from "node:test";
import assert from "node:assert/strict";
import { mirasLiveFcmData, validMirasFcmToken } from "../src/server/live/miras-live-fcm";
import type { LiveState } from "../src/server/live/miras-live";
import { createMirasFcmSender } from "../src/server/live/miras-live-fcm-sender";

const state: LiveState = { kind: "exam", opens: 850000000, end: 850003000, arabic: true, done: false, n: 42, of: 50, more: 1 };

test("Miras Android FCM projection contains only bounded numeric state and opaque key", () => {
  const data = mirasLiveFcmData("start", "exam:myOwnOpaqueId", state, 1800000000000);
  assert.ok(data);
  assert.deepEqual(Object.keys(data).sort(), ["liveAction", "liveArabic", "liveDone", "liveEnd", "liveExpiresAt", "liveKind", "liveKey", "liveN", "liveOf", "liveOthers", "liveStart", "liveVersion"].sort());
  assert.equal(data.liveAction, "start");
  assert.equal(data.liveKey, "exam:myOwnOpaqueId");
  for (const forbidden of ["title", "course", "name", "grade", "score", "text", "student"]) assert.equal(data[forbidden], undefined);
  assert.equal(JSON.stringify(data).includes("myOwnOpaqueId"), true);
});

test("Miras Android FCM projection rejects invalid action, mismatched kind, free-text key and out-of-range counts", () => {
  assert.equal(mirasLiveFcmData("start", "exam:one", { ...state, kind: "project" }, 1800000000000), null);
  assert.equal(mirasLiveFcmData("other" as any, "exam:one", state, 1800000000000), null);
  assert.equal(mirasLiveFcmData("update", "exam:secret title", state, 1800000000000), null);
  assert.equal(mirasLiveFcmData("update", "exam:one", { ...state, n: 100000 }, 1800000000000), null);
  assert.equal(mirasLiveFcmData("end", "exam:one", state, 0), null);
});

test("Miras FCM registration token validator accepts opaque bounded tokens only", () => {
  assert.equal(validMirasFcmToken("A".repeat(100)), true);
  assert.equal(validMirasFcmToken("short"), false);
  assert.equal(validMirasFcmToken("A".repeat(90) + " user@example.com"), false);
  assert.equal(validMirasFcmToken("A".repeat(4100)), false);
});

test("Miras FCM sender is disabled by default and emits data-only high-priority payloads when explicitly enabled", async () => {
  let sent: any = null;
  const messaging = { send: async (value: any) => { sent = value; return "message-id"; } };
  let enabled = false;
  const sender = createMirasFcmSender({ env: () => ({ MIRAS_ANDROID_LIVE_FCM: enabled ? "1" : "0" }), messaging: () => messaging });
  const data = mirasLiveFcmData("start", "exam:one", state, 1800000000000)!;
  assert.deepEqual(await sender.send("F".repeat(100), data), { ok: false, skipped: true });
  assert.equal(sent, null);
  enabled = true;
  assert.deepEqual(await sender.send("F".repeat(100), data, 10), { ok: true });
  assert.equal(sent.notification, undefined);
  assert.deepEqual(sent.data, data);
  assert.equal(sent.android.priority, "high");
  assert.equal(sent.android.collapseKey, "miras-live");
});
