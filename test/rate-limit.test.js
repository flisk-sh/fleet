import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { minuteLimitState, rateHeaders } from '../src/limit.js';

// The Cache API stand-in: a Map that hands back the stored count the way caches.default does.
class FakeCache {
  constructor() { this.counts = new Map(); }
  async match(url) {
    const count = this.counts.get(url);
    return count === undefined ? null : new Response(String(count));
  }
  async put(url, res) { this.counts.set(url, Number(await res.text())); }
}

test('minuteLimitState counts a call, reports the remainder and flips to over', async () => {
  const cache = new FakeCache();
  const now = 1_000;
  const first = await minuteLimitState('alice', { cache, now, limit: 2 });
  expect(first).toEqual({ over: false, limit: 2, remaining: 1, reset: 59 });
  const second = await minuteLimitState('alice', { cache, now, limit: 2 });
  expect(second.remaining).toBe(0);
  const third = await minuteLimitState('alice', { cache, now, limit: 2 });
  expect(third.over).toBe(true);
  expect(third.remaining).toBe(0);
  const other = await minuteLimitState('bob', { cache, now, limit: 2 });
  expect(other.over).toBe(false);
});

test('a read-only look does not spend a call', async () => {
  const cache = new FakeCache();
  const now = 1_000;
  await minuteLimitState('alice', { cache, now, limit: 2 });
  const look = await minuteLimitState('alice', { cache, now, limit: 2, increment: false });
  expect(look.remaining).toBe(1);
  const after = await minuteLimitState('alice', { cache, now, limit: 2 });
  expect(after.remaining).toBe(0);
});

test('reset is the seconds until the minute turns over', async () => {
  const cache = new FakeCache();
  expect((await minuteLimitState('a', { cache, now: 30_500 })).reset).toBe(30);
  expect((await minuteLimitState('b', { cache, now: 0 })).reset).toBe(60);
});

test('rateHeaders carries the RateLimit value and the X-RateLimit names', () => {
  const headers = rateHeaders({ limit: 120, remaining: 7, reset: 42 });
  expect(headers.ratelimit).toBe('limit=120, remaining=7, reset=42');
  expect(headers['ratelimit-limit']).toBe('120');
  expect(headers['ratelimit-remaining']).toBe('7');
  expect(headers['ratelimit-reset']).toBe('42');
  expect(headers['x-ratelimit-limit']).toBe('120');
  expect(headers['x-ratelimit-remaining']).toBe('7');
  expect(headers['x-ratelimit-reset']).toBe('42');
});

test('/v1/prices answers with rate-limit headers', async () => {
  const res = await handle(new Request('https://fleet.flisk.si/v1/prices'), { LIMIT_CACHE: new FakeCache() }, { providers: [] });
  expect(res.status).toBe(200);
  expect(res.headers.get('ratelimit-limit')).toBe('120');
  expect(res.headers.get('ratelimit-remaining')).toBe('119');
  expect(res.headers.get('ratelimit-reset')).toMatch(/^\d+$/);
  expect(res.headers.get('x-ratelimit-remaining')).toBe('119');
});

test('/v1/prices answers 429 with Retry-After once the shared minute budget is spent', async () => {
  const cache = new FakeCache();
  const now = Date.now();
  for (let i = 0; i < 120; i++) await minuteLimitState('public', { cache, now });
  const res = await handle(new Request('https://fleet.flisk.si/v1/prices'), { LIMIT_CACHE: cache }, { providers: [] });
  expect(res.status).toBe(429);
  expect(res.headers.get('retry-after')).toMatch(/^\d+$/);
  expect(res.headers.get('ratelimit-remaining')).toBe('0');
  expect((await res.json()).error).toMatch(/too many requests/);
});

test('the docs page carries the rate-limit and versioning policy', async () => {
  const res = await handle(new Request('https://fleet.flisk.si/docs'), {}, { providers: [] });
  const body = await res.text();
  expect(body).toContain('RateLimit-Remaining');
  expect(body).toContain('Retry-After');
  expect(body).toContain('Versioning and deprecation');
  expect(body).toContain('Deprecation');
  expect(body).toContain('Sunset');
});
