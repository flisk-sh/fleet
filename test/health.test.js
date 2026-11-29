import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const get = (path, method = 'GET') => handle(new Request(`https://fleet.flisk.si${path}`, { method }), {}, { providers: [] });

test('GET /health answers {"status":"ok"} as JSON with no key and no database', async () => {
  const res = await get('/health');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toMatch(/^application\/json/);
  expect(res.headers.get('cache-control')).toBe('no-store');
  expect(await res.json()).toEqual({ status: 'ok' });
});

test('HEAD /health is 200 with no body, and a trailing slash works', async () => {
  const head = await get('/health', 'HEAD');
  expect(head.status).toBe(200);
  expect(await head.text()).toBe('');
  expect((await get('/health/')).status).toBe(200);
});
