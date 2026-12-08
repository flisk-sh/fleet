import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { measured, podlyticsData } from '../src/podlytics.js';
import { PROVIDERS } from '../src/providers/index.js';
import { fakeD1 } from './d1.js';

const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const ORIGIN = 'https://fleet.test';
const NOW = new Date('2026-11-12T12:00:00Z');

function seeded() {
  const DB = fakeD1(SCHEMA);
  const add = (login, at, kind, provider, status, ms) =>
    DB.raw.query('INSERT INTO fleet_calls (login, at, kind, provider, ref, status, ms) VALUES (?, ?, ?, ?, ?, ?, ?)').run(login, at, kind, provider, 'pod_secretref', status, ms);
  const day = '2026-11-12T10:00:00.000Z';
  add('alice', day, 'start', 'daytona', 201, 3000);
  add('bob', day, 'start', 'daytona', 201, 4000);
  add('bob', day, 'start', 'daytona', 502, 900);
  add('alice', day, 'run', 'daytona', 200, 700);
  add('alice', '2026-09-01T00:00:00.000Z', 'start', 'daytona', 201, 99999); // older than 30 days
  return { DB };
}

describe('podlytics', () => {
  test('sums calls over every account, only successful calls count for speed, old calls drop out', async () => {
    const s = await measured(seeded(), NOW);
    expect(s.daytona.start).toEqual({ n: 3, ok: 2, p50: 4000, p90: 4000 });
    expect(s.daytona.run.p50).toBe(700);
    expect(await measured({}, NOW)).toEqual({});
  });

  test('reads at most 2000 rows and asks D1 again only after 6 hours', async () => {
    const env = seeded();
    for (let i = 0; i < 2100; i++) env.DB.raw.query('INSERT INTO fleet_calls (login, at, kind, provider, ref, status, ms) VALUES (?, ?, ?, ?, ?, ?, ?)').run('carol', '2026-11-12T11:00:00.000Z', 'run', 'e2b', 'r', 200, 10);
    const first = await measured(env, NOW);
    expect(first.e2b.run.n).toBe(2000); // the cap: the 2100 newest rows are cut to 2000
    expect(first.daytona).toBeUndefined();
    env.DB.raw.query('DELETE FROM fleet_calls').run();
    expect(await measured(env, new Date(NOW.getTime() + 5 * 3600_000))).toBe(first); // inside 6 hours: no D1 read
    expect(await measured(env, new Date(NOW.getTime() + 7 * 3600_000))).toEqual({}); // after 6 hours: read again
  });

  test('every real provider is charted with a price per size; demo is not', () => {
    const d = podlyticsData(PROVIDERS, {});
    const ids = d.map((p) => p.id);
    for (const id of ['boat', 'daytona', 'e2b', 'isorun']) expect(ids).toContain(id);
    expect(ids).not.toContain('demo');
    expect(new Set(d.map((p) => p.color)).size).toBe(d.length); // every provider has its own colour
    for (const p of d) expect(p.hourly).toHaveLength(5);
    expect(d.find((p) => p.id === 'daytona').working).toBeTruthy();
    expect(d.find((p) => p.id === 'daytona').hourly[4]).toBeNull(); // Daytona stops at 4 vCPU
  });

  test('the page is public, its script parses, and no login or pod id reaches it', async () => {
    const res = await handle(new Request(`${ORIGIN}/podlytics`), seeded(), { providers: PROVIDERS });
    expect(res.status).toBe(200);
    const html = await res.text();
    for (const t of ['aria-current="page"><i></i>podlytics', 'Cost vs size', 'Start time vs cost', 'Starts that worked', '"id":"daytona"']) expect(html).toContain(t);
    for (const secret of ['alice', 'bob', 'secretref', '"id":"demo"']) expect(html).not.toContain(secret);
    for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) expect(() => new Function(m[1])).not.toThrow();
    const home = await (await handle(new Request(`${ORIGIN}/`), {}, { providers: PROVIDERS })).text();
    expect(home).toContain('href="/podlytics"');
  });

  test('the page script defines __name before its code, as wrangler bundles it with __name(...) calls', async () => {
    const html = await (await handle(new Request(`${ORIGIN}/podlytics`), seeded(), { providers: PROVIDERS })).text();
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => t.includes('function client'));
    const shim = script.slice(0, script.indexOf('(function client'));
    expect(shim).toContain('__name');
    expect(new Function(`${shim}; return __name(function x() { return 7; }, "x")();`)()).toBe(7);
  });

  test('on a phone, a right-aligned call time stops short of the START/RUN/STOP label', async () => {
    const html = await (await handle(new Request(`${ORIGIN}/podlytics`), seeded(), { providers: PROVIDERS })).text();
    const phone = html.split('\n').find((l) => l.startsWith('@media (max-width:600px){.kl{display:block}'));
    // The label sits 10px from the right and is about 35px wide, so the value needs more than 45px of room there.
    expect(Number(phone.match(/\.cc em\{padding-right:(\d+)px\}/)?.[1])).toBeGreaterThan(45);
  });

  test('the shared cache entry is keyed by a revision, so a deploy shows without waiting out the six hours', async () => {
    const store = new Map();
    const cache = { match: async (req) => store.get(req.url) ?? null, put: async (req, res) => { store.set(req.url, res); } };
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'caches');
    Object.defineProperty(globalThis, 'caches', { value: { default: cache }, configurable: true });
    try {
      const env = seeded();
      expect((await handle(new Request(`${ORIGIN}/podlytics`), env, { providers: PROVIDERS })).status).toBe(200);
      expect([...store.keys()]).toHaveLength(1);
      expect([...store.keys()][0]).toMatch(/\/podlytics\?rev=[\w-]+$/);
      // The second request reuses the same versioned key instead of writing a second entry.
      expect((await handle(new Request(`${ORIGIN}/podlytics`), env, { providers: PROVIDERS })).status).toBe(200);
      expect(store.size).toBe(1);
    } finally {
      if (saved) Object.defineProperty(globalThis, 'caches', saved);
      else delete globalThis.caches;
    }
  });
});
