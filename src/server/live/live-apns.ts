/**
 * APNs sender of the Live Activity pushes (start, update, end). The older alert sender of this server
 * (`sendApnsToToken` in server.ts) is untouched. Same environment as it:
 *
 *   APNS_KEY_P8      the .p8 key (\\n accepted for line breaks)
 *   APNS_KEY_ID      key id
 *   APNS_TEAM_ID     team id
 *   APNS_BUNDLE_ID   the app's bundle id (default com.dralfailakawi.miras); the Live Activity topic is `<id>.push-type.liveactivity`
 *   APNS_ENV         `sandbox` for a developer build, anything else is production (TestFlight, App Store)
 *
 * Without the three key variables nothing is sent and nothing fails. A token Apple calls dead (410, BadDeviceToken,
 * Unregistered, DeviceTokenNotForTopic) is reported as `gone` so its registration is dropped. No key is written here.
 */
import { createHash, sign as signBytes } from "node:crypto";
import http2 from "node:http2";
import { glanceApns } from "./widget-glance";

export const APNS_PRODUCTION_ORIGIN = "https://api.push.apple.com";
export const APNS_SANDBOX_ORIGIN = "https://api.sandbox.push.apple.com";
export const APNS_JWT_REFRESH_SECONDS = 40 * 60;
const APNS_TIMEOUT_MS = 10_000;
export const APNS_TOKEN_PATTERN = /^[0-9a-fA-F]{64,200}$/;

export interface ApnsConfig { key: string; keyId: string; teamId: string; topic: string; origin: string }
type Env = Record<string, string | undefined>;

export function apnsConfigFromEnv(env: Env = process.env): ApnsConfig | null {
  const key = String(env.APNS_KEY_P8 || "").replace(/\\n/g, "\n").trim();
  const keyId = String(env.APNS_KEY_ID || "").trim();
  const teamId = String(env.APNS_TEAM_ID || "").trim();
  const topic = String(env.APNS_BUNDLE_ID || "com.dralfailakawi.miras").trim();
  if (!key || !keyId || !teamId || !topic) return null;
  return { key, keyId, teamId, topic, origin: String(env.APNS_ENV || "").trim().toLowerCase() === "sandbox" ? APNS_SANDBOX_ORIGIN : APNS_PRODUCTION_ORIGIN };
}

const b64url = (data: string | Uint8Array): string => Buffer.from(data).toString("base64url");

export function apnsProviderToken(config: Pick<ApnsConfig, "key" | "keyId" | "teamId">, nowSeconds: number): string {
  const head = `${b64url(JSON.stringify({ alg: "ES256", kid: config.keyId }))}.${b64url(JSON.stringify({ iss: config.teamId, iat: nowSeconds }))}`;
  const signature = signBytes("sha256", Buffer.from(head), { key: config.key, dsaEncoding: "ieee-p1363" });
  return `${head}.${b64url(signature)}`;
}

export interface ApnsResult {
  ok: boolean;
  /** 410 or BadDeviceToken/Unregistered/DeviceTokenNotForTopic: the token is dead and is dropped. */
  gone: boolean;
  status: number;
  /** Nothing was sent because the environment is not configured. */
  skipped?: boolean;
  error?: string;
}

export interface ApnsRequestLike {
  on(event: string, listener: (...args: any[]) => void): unknown;
  setEncoding?(encoding: string): unknown;
  end(body?: string): unknown;
}
export interface ApnsClientLike {
  request(headers: Record<string, string>): ApnsRequestLike;
  on(event: string, listener: (...args: any[]) => void): unknown;
  close(): unknown;
}
export type ApnsConnect = (origin: string) => ApnsClientLike;

export interface LiveSenderOptions { env?: () => Env; connect?: ApnsConnect; now?: () => number; timeoutMs?: number }

const DEAD_REASONS = /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/i;

export function createLiveSender(options: LiveSenderOptions = {}) {
  const readEnv = options.env || (() => process.env);
  const connect: ApnsConnect = options.connect || ((origin) => http2.connect(origin) as unknown as ApnsClientLike);
  const clock = options.now || Date.now;
  const timeoutMs = options.timeoutMs ?? APNS_TIMEOUT_MS;
  let cached: { jwt: string; issuedAt: number; seed: string } | null = null;

  const providerToken = (config: ApnsConfig): string => {
    const nowSeconds = Math.floor(clock() / 1000);
    const seed = `${config.keyId}|${config.teamId}|${createHash("sha256").update(config.key).digest("hex")}`;
    if (cached && cached.seed === seed && nowSeconds - cached.issuedAt < APNS_JWT_REFRESH_SECONDS) return cached.jwt;
    const jwt = apnsProviderToken(config, nowSeconds);
    cached = { jwt, issuedAt: nowSeconds, seed };
    return jwt;
  };

  const deliver = (config: ApnsConfig, token: string, extra: Record<string, string>, body: string): Promise<ApnsResult> => {
    let jwt: string;
    try { jwt = providerToken(config); }
    catch (error: any) { return Promise.resolve({ ok: false, gone: false, status: 0, error: `key: ${String(error?.message || error)}` }); }
    return new Promise<ApnsResult>((resolve) => {
      let settled = false;
      let client: ApnsClientLike | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (result: ApnsResult) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        try { client?.close(); } catch { /* already closed */ }
        resolve(result);
      };
      try {
        client = connect(config.origin);
        client.on("error", (error: any) => finish({ ok: false, gone: false, status: 0, error: `conn: ${String(error?.message || error)}` }));
        timer = setTimeout(() => finish({ ok: false, gone: false, status: 0, error: "timeout" }), timeoutMs);
        const request = client.request({
          ":method": "POST",
          ":path": `/3/device/${token.toLowerCase()}`,
          authorization: `bearer ${jwt}`,
          ...extra,
          "content-type": "application/json",
        });
        let status = 0;
        let text = "";
        request.on("response", (headers: Record<string, any>) => { status = Number(headers?.[":status"] || 0); });
        request.setEncoding?.("utf8");
        request.on("data", (chunk: string) => { text += chunk; });
        request.on("end", () => {
          if (status === 200) { finish({ ok: true, gone: false, status }); return; }
          let reason = "";
          try { reason = String(JSON.parse(text).reason || ""); } catch { reason = text.slice(0, 120); }
          finish({ ok: false, gone: status === 410 || DEAD_REASONS.test(reason), status, error: reason || undefined });
        });
        request.on("error", (error: any) => finish({ ok: false, gone: false, status: 0, error: `req: ${String(error?.message || error)}` }));
        request.end(body);
      } catch (error: any) {
        finish({ ok: false, gone: false, status: 0, error: String(error?.message || error) });
      }
    });
  };

  return {
    configured: (): boolean => apnsConfigFromEnv(readEnv()) !== null,
    /** A Home Screen widget refresh (./widget-glance): it carries no data, it only says «ask again». */
    sendWidgetRefresh(kind: "widgets" | "background", token: string): Promise<ApnsResult> {
      const config = apnsConfigFromEnv(readEnv());
      if (!config) return Promise.resolve({ ok: false, gone: false, status: 0, skipped: true });
      if (!/^[0-9a-f]{16,400}$/.test(token)) return Promise.resolve({ ok: false, gone: true, status: 0, error: "bad token" });
      const { headers, body } = glanceApns(kind, config.topic);
      return deliver(config, token, { ...headers, "apns-expiration": String(Math.floor(clock() / 1000) + 3600) }, body);
    },
    /**
     * A Live Activity push (start, update or end): its own topic and push type. A start is worth delivering late (a phone
     * briefly offline); an update is replaced by the next one, so it expires at once.
     */
    sendLiveActivity(token: string, aps: Record<string, unknown>, extra: { priority?: 5 | 10 } = {}): Promise<ApnsResult> {
      const config = apnsConfigFromEnv(readEnv());
      if (!config) return Promise.resolve({ ok: false, gone: false, status: 0, skipped: true });
      if (!APNS_TOKEN_PATTERN.test(token)) return Promise.resolve({ ok: false, gone: true, status: 0, error: "bad token" });
      const nowSeconds = Math.floor(clock() / 1000);
      return deliver(config, token, {
        "apns-topic": `${config.topic}.push-type.liveactivity`,
        "apns-push-type": "liveactivity",
        "apns-priority": String(extra.priority === 5 ? 5 : 10),
        "apns-expiration": aps.event === "start" ? String(nowSeconds + 3600) : "0",
      }, JSON.stringify({ aps }));
    },
  };
}

export type LiveSender = ReturnType<typeof createLiveSender>;
