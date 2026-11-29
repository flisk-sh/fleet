import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { TOOLS } from '../src/mcp.js';
import { SERVER_CARD_PATHS } from '../src/server-card.js';

const get = (path, method = 'GET', env = {}) => handle(new Request(`https://fleet.flisk.si${path}`, { method }), env, { providers: [] });

test('both well-known paths answer the same JSON with no key', async () => {
  const [a, b] = await Promise.all(SERVER_CARD_PATHS.map((p) => get(p)));
  expect(a.status).toBe(200);
  expect(a.headers.get('content-type')).toMatch(/^application\/json/);
  expect(a.headers.get('access-control-allow-origin')).toBe('*');
  expect(await a.text()).toBe(await b.text());
});

test('the card names Fleet, points at /mcp and asks for the fleet key as a Bearer header', async () => {
  const card = await (await get('/.well-known/mcp-server-card.json')).json();
  expect(card.title).toBe('Fleet');
  expect(card.name).toBe('si.flisk/fleet');
  expect(card.websiteUrl).toBe('https://fleet.flisk.si/');
  expect(card.remotes).toHaveLength(1);
  expect(card.remotes[0].type).toBe('streamable-http');
  expect(card.remotes[0].url).toBe('https://fleet.flisk.si/mcp');
  const auth = card.remotes[0].headers.find((h) => h.name === 'Authorization');
  expect(auth.value).toStartWith('Bearer ');
  expect(auth.isSecret).toBe(true);
});

test('the card lists exactly the tools the server registers, with their annotations', async () => {
  const card = await (await get('/.well-known/mcp-server-card.json')).json();
  expect(card.tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
  for (const t of card.tools) expect(t.annotations).toEqual(TOOLS.find((x) => x.name === t.name).annotations);
});

test('the card version is the one initialize reports', async () => {
  const card = await (await get('/.well-known/mcp-server-card.json')).json();
  const init = await handle(new Request('https://fleet.flisk.si/mcp', { method: 'POST', body: '{}' }), {}, { providers: [] });
  expect(init.status).toBe(401); // /mcp needs a key; the card must not
  const { handleMcp } = await import('../src/mcp.js');
  const res = await handleMcp({ id: 1, method: 'initialize', params: {} }, {}, {}, {});
  expect(card.version).toBe(res.result.serverInfo.version);
});

test('HEAD works and PUBLIC_ORIGIN sets the host', async () => {
  expect((await get('/.well-known/mcp-server-card.json', 'HEAD')).status).toBe(200);
  const card = await (await get('/.well-known/mcp-server-card.json', 'GET', { PUBLIC_ORIGIN: 'https://fleet.example.test' })).json();
  expect(card.remotes[0].url).toBe('https://fleet.example.test/mcp');
});
