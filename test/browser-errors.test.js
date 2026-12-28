// A script of a Fleet page that fails in the visitor's browser reaches Flisk Traces (flisk-sh/gel ADR 0098). src/shared/trace.js is GEL's
// shared reporter and is tested there; this holds how Fleet uses it.
import { expect, test } from 'bun:test';
import worker from '../src/index.js';

test('a page loads the reporter, and a report becomes one row without the words of the message', async () => {
  const rows = [], work = [];
  const env = { TRACES_INTAKE: { report: async (row) => (rows.push(row), { ok: true }) } };
  const ctx = { waitUntil: (p) => work.push(p) };
  expect(await (await worker.fetch(new Request('https://fleet.flisk.si/'), {}, ctx)).text()).toContain('<script src="/api/trace.js"></script>');
  const script = await worker.fetch(new Request('https://fleet.flisk.si/api/trace.js'), env, ctx);
  expect(await script.text()).toContain("sendBeacon('/api/trace'");
  expect(script.headers.get('strict-transport-security')).toBeTruthy();
  const body = JSON.stringify({ name: 'TypeError', message: 'privateDraft42 is not a function', file: 'https://fleet.flisk.si/app.js', line: 1, col: 2, page: '/console' });
  const res = await worker.fetch(new Request('https://fleet.flisk.si/api/trace', { method: 'POST', headers: { origin: 'https://fleet.flisk.si', 'content-length': String(body.length) }, body }), env, ctx);
  await Promise.all(work);
  expect(res.status).toBe(204);
  expect(rows.map((r) => [r.route, r.why])).toEqual([['/console', 'browser: TypeError: is not a function']]);
});
