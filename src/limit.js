// Rate limits that cost no storage writes: a counter per login per minute in Cloudflare's Cache API.
// Counts are per data centre and not exact, which is enough to stop one agent in a loop from using up
// the account's 100,000 requests a day (shared by every Flisk site on the Workers Free plan).
export const PER_MINUTE = 120;
export const PODS_PER_DAY = 300;

// The state of an account's minute counter after this call, unless increment is false (a read-only look).
// reset is the whole seconds until the counter turns over, which is what Retry-After and RateLimit-Reset carry.
export async function minuteLimitState(login, { cache = globalThis.caches?.default, now = Date.now(), limit = PER_MINUTE, increment = true } = {}) {
  const reset = Math.max(1, Math.ceil((60000 - (now % 60000)) / 1000));
  if (!cache) return { over: false, limit, remaining: limit, reset };
  const url = `https://fleet-limit.invalid/${encodeURIComponent(login)}/${Math.floor(now / 60000)}`;
  try {
    const hit = await cache.match(url);
    const count = hit ? Number(await hit.text()) || 0 : 0;
    if (count >= limit) return { over: true, limit, remaining: 0, reset };
    if (increment) await cache.put(url, new Response(String(count + 1), { headers: { 'cache-control': 'max-age=120' } }));
    return { over: false, limit, remaining: Math.max(0, limit - count - (increment ? 1 : 0)), reset };
  } catch {}
  return { over: false, limit, remaining: limit, reset };
}

/** Whole seconds until the daily limits start again at 00:00 UTC, for Retry-After. */
export const untilMidnight = (now = Date.now()) => Math.max(1, Math.ceil((864e5 - (now % 864e5)) / 1000));

// Headers an agent reads to slow down before it is stopped: the RFC 9331-style RateLimit combined value,
// the same three numbers under the older X-RateLimit- names, and nothing else. A 429 adds Retry-After.
export function rateHeaders({ limit, remaining, reset }) {
  const values = { limit: String(limit), remaining: String(remaining), reset: String(reset) };
  return {
    ratelimit: `limit=${values.limit}, remaining=${values.remaining}, reset=${values.reset}`,
    'ratelimit-limit': values.limit,
    'ratelimit-remaining': values.remaining,
    'ratelimit-reset': values.reset,
    'x-ratelimit-limit': values.limit,
    'x-ratelimit-remaining': values.remaining,
    'x-ratelimit-reset': values.reset,
  };
}

export async function overMinuteLimit(login, opts = {}) {
  return (await minuteLimitState(login, opts)).over;
}
