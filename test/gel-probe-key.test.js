import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const KEY = `gelp_${'a1'.repeat(16)}`;
const env = { GEL_PROBE_KEY: KEY, PUBLIC_ORIGIN: 'https://fleet.test' };
const rpc = (key, method, e = env) =>
  handle(new Request('https://fleet.test/mcp', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: { name: 'pod_list', arguments: {} } }),
  }), e);

test('the GEL probe key opens the MCP handshake and tools/list', async () => {
  const init = await rpc(KEY, 'initialize');
  expect(init.status).toBe(200);
  expect((await init.json()).result.serverInfo).toBeTruthy();
  const list = await rpc(KEY, 'tools/list');
  expect(list.status).toBe(200);
  expect((await list.json()).result.tools.length).toBeGreaterThan(0);
});

test('the GEL probe key never calls a tool', async () => {
  const call = await rpc(KEY, 'tools/call');
  expect(call.status).toBe(403);
  expect(JSON.stringify(await call.json())).not.toContain('pods');
});

test('a wrong probe key, or none set on the Worker, gets the usual 401', async () => {
  expect((await rpc(`gelp_${'b2'.repeat(16)}`, 'tools/list')).status).toBe(401);
  expect((await rpc(KEY, 'tools/list', { PUBLIC_ORIGIN: 'https://fleet.test' })).status).toBe(401);
});
