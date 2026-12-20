import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { isProbeKey } from '../src/auth.js';
import { fakeD1 } from './d1.js';

const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const KEY = `gelp_${'a1'.repeat(16)}`;
const rpc = (env, key, body) =>
  handle(new Request('https://fleet.test/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }), env);
const envWith = (probe) => ({ DB: fakeD1(SCHEMA), PUBLIC_ORIGIN: 'https://fleet.test', SESSION_SECRET: 's3cret', ...(probe ? { GEL_PROBE_KEY: probe } : {}) });

test("GEL's probe key runs the handshake and tools/list but never calls a tool", async () => {
  const env = envWith(KEY);
  const init = await (await rpc(env, KEY, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json();
  expect(init.result.serverInfo.name).toBe('fleet');
  const list = await (await rpc(env, KEY, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
  expect(list.result.tools.length).toBeGreaterThan(0);
  const called = await (await rpc(env, KEY, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pod_create', arguments: {} } })).json();
  expect(called.error.code).toBe(-32001);
  expect(called.result).toBeUndefined();
});

test('a wrong probe key, or none set on the Worker, gets 401', async () => {
  expect((await rpc(envWith(KEY), `gelp_${'b2'.repeat(16)}`, { jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(401);
  expect((await rpc(envWith(), KEY, { jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(401);
  expect(await isProbeKey({ GEL_PROBE_KEY: 'short' }, new Request('https://x/', { headers: { authorization: 'Bearer short' } }))).toBe(false);
});
