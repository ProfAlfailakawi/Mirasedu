import type { MirasFcmData } from "./miras-live-fcm";
import type { LiveFcmResult } from "./miras-live-service";

type Messaging = { send(message: any): Promise<string> };
type Env = Record<string, string | undefined>;

/** Fail-closed, Android-only data sender. It never adds notification text or a link. */
export function createMirasFcmSender(options: { env?: () => Env; messaging?: () => Messaging | null }) {
  const env = options.env ?? (() => process.env);
  const messaging = options.messaging ?? (() => null);
  return {
    configured: () => env().MIRAS_ANDROID_LIVE_FCM === "1" && !!messaging(),
    async send(token: string, data: MirasFcmData, priority: 5 | 10 = 10): Promise<LiveFcmResult> {
      const client = messaging();
      if (env().MIRAS_ANDROID_LIVE_FCM !== "1" || !client) return { ok: false, skipped: true };
      if (!token || !data.liveVersion || !data.liveAction || !data.liveKey) return { ok: false, gone: true, error: "invalid projection" };
      try {
        await client.send({
          token,
          data,
          android: {
            priority: priority === 5 ? "normal" : "high",
            ttl: 90 * 60 * 1000,
            collapseKey: "miras-live",
          },
        });
        return { ok: true };
      } catch (error: any) {
        const code = String(error?.code || "");
        if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") return { ok: false, gone: true };
        return { ok: false, error: code || "send failed" };
      }
    },
  };
}
