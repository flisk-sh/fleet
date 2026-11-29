import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const req = (url, method = 'GET') => handle(new Request(url, { method }), {}, { providers: [] });

test('http:// gets a 301 to the same path and query on https', async () => {
  const res = await req('http://fleet.flisk.si/docs?lang=nl&x=1');
  expect(res.status).toBe(301);
  expect(res.headers.get('location')).toBe('https://fleet.flisk.si/docs?lang=nl&x=1');
});

test('the root and the API redirect too, and a HEAD gets the same answer', async () => {
  expect(res301(await req('http://fleet.flisk.si/'))).toBe('https://fleet.flisk.si/');
  expect(res301(await req('http://fleet.flisk.si/v1/prices'))).toBe('https://fleet.flisk.si/v1/prices');
  expect(res301(await req('http://fleet.flisk.si/health', 'HEAD'))).toBe('https://fleet.flisk.si/health');
});
const res301 = (r) => (r.status === 301 ? r.headers.get('location') : `status ${r.status}`);

test('https:// is unchanged', async () => {
  const res = await req('https://fleet.flisk.si/health');
  expect(res.status).toBe(200);
  expect(res.headers.get('location')).toBeNull();
});

test('local development hosts stay on http', async () => {
  for (const host of ['localhost:8787', '127.0.0.1:8787', '[::1]:8787', 'fleet.localhost', 'fleet.test']) {
    expect((await req(`http://${host}/health`)).status).toBe(200);
  }
});
