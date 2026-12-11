/**
 * Books one Cloud Task that wakes the Live Activity dispatcher for one person at a given time. Free tier: Cloud Tasks'
 * first million operations a month cost nothing, and no Scheduler job or always-on CPU is involved. Without the three
 * environment variables nothing is booked and nothing else changes.
 *
 *   LIVE_WAKE_QUEUE  projects/<project>/locations/<region>/queues/<queue>
 *   LIVE_WAKE_URL    https://<this service>/api/miras-live/wake   (the token's audience)
 *   LIVE_TRIGGER_SA  the service account the task is signed with; the route accepts no other
 */
type Env = Record<string, string | undefined>;

export function createWakeBooker(options: {
  env?: () => Env;
  accessToken: () => Promise<string>;
  fetcher?: typeof fetch;
}) {
  const env = options.env ?? (() => process.env);
  const call = options.fetcher ?? fetch;
  return async function book(name: string, atMs: number, userId: string): Promise<boolean> {
    const queue = env().LIVE_WAKE_QUEUE, url = env().LIVE_WAKE_URL, serviceAccountEmail = env().LIVE_TRIGGER_SA;
    if (!queue || !url || !serviceAccountEmail) return false;
    if (!/^[A-Za-z0-9_-]{1,500}$/.test(name)) return false;
    const response = await call(`https://cloudtasks.googleapis.com/v2/${queue}/tasks`, {
      method: "POST",
      headers: { authorization: `Bearer ${await options.accessToken()}`, "content-type": "application/json" },
      body: JSON.stringify({
        task: {
          name: `${queue}/tasks/${name}`,
          scheduleTime: new Date(atMs).toISOString(),
          httpRequest: {
            url, httpMethod: "POST", headers: { "content-type": "application/json" },
            body: Buffer.from(JSON.stringify({ userId })).toString("base64"),
            oidcToken: { serviceAccountEmail, audience: url },
          },
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    // 409: this slot is already booked (by this or another instance). 400 with ALREADY_EXISTS never happens for a new name.
    return response.ok || response.status === 409;
  };
}
