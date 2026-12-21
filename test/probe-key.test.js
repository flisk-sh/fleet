import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const KEY = `gelp_${'a1'.repeat(16)}`;
const rpc = (key, body) =>
  handle(new Request('https://fleet.flisk.si/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) }), { GEL_PROBE_KEY: KEY }, { providers: [] });

test("GEL's probe key runs the handshake and lists tools", async () => {
  const d = await (await rpc(KEY, { method: 'server/discover' })).json();
  expect(d.result.supportedVersions).toContain('2026-07-28');
  const i = await (await rpc(KEY, { method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json();
  expect(i.result.serverInfo).toBeTruthy();
  const l = await (await rpc(KEY, { method: 'tools/list' })).json();
  expect(l.result.tools.length).toBeGreaterThan(0);
});

test('the probe key never calls a tool, and another key is refused', async () => {
  const c = await (await rpc(KEY, { method: 'tools/call', params: { name: 'pod_list', arguments: {} } })).json();
  expect(c.error.code).toBe(-32001);
  expect((await rpc(`gelp_${'b2'.repeat(16)}`, { method: 'tools/list' })).status).toBe(401);
});

test('a GET with the probe key answers 405, as the directory checks expect', async () => {
  const res = await handle(new Request('https://fleet.flisk.si/mcp', { headers: { authorization: `Bearer ${KEY}` } }), { GEL_PROBE_KEY: KEY }, { providers: [] });
  expect(res.status).toBe(405);
});
