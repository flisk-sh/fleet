import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { CallCounter } from '../src/counter.js';
import { createKey } from '../src/store.js';
import { fakeD1 } from './d1.js';

const db = new Database(':memory:');
const counter = new CallCounter({ storage: { sql: { exec: (query, ...bindings) => db.query(query).all(...bindings) } } });
let broken = false;
const COUNTER = {
  idFromName: (name) => name,
  get: () => ({
    fetch: async (url, init) => {
      if (broken) throw new Error('counter down');
      return counter.fetch(new Request(url, init));
    },
  }),
};
const env = { DB: fakeD1(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')), PUBLIC_ORIGIN: 'https://fleet.test', SESSION_SECRET: 's3cret', COUNTER };
const { key } = await createKey(env, 'octo', 'ci');

// One request, after everything it left for later has finished.
async function send(path, body, headers = {}) {
  const later = [];
  const response = await handle(
    new Request(`https://fleet.test${path}`, body ? { method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${key}`, ...headers } } : { headers }),
    env,
    { providers: {}, waitUntil: (p) => void later.push(p) },
  );
  await Promise.all(later);
  return response;
}
const made = async () => (await (await send('/api/count')).json()).made;
const call = (name) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } });

describe('tool call count', () => {
  test("counts calls of known tools only, and not GEL's own requests", async () => {
    expect(await made()).toBe(0);
    await send('/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    await send('/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    await send('/mcp', call('no_such_tool'));
    await send('/mcp', call('pod_list'), { 'user-agent': 'gel-mcp-probe/1.0' });
    expect(await made()).toBe(0);
    await send('/mcp', call('pod_list'));
    expect(await made()).toBe(1);
  });

  test('stores a tool name and a number, nothing from the call', () => {
    expect(db.query('SELECT * FROM calls').all()).toEqual([{ tool: 'pod_list', n: 1 }]);
  });

  test('answers the tool call when the counter fails, and does not report zero', async () => {
    broken = true;
    const error = console.error;
    console.error = () => {};
    try {
      const response = await send('/mcp', call('pod_list'));
      expect(response.status).toBe(200);
      expect((await response.json()).result.content[0].type).toBe('text');
      expect((await send('/api/count')).status).toBe(503);
    } finally {
      console.error = error;
      broken = false;
    }
  });
});
