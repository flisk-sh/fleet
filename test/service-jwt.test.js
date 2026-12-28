import { beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { actionOf, CALLERS } from '../src/service-callers.js';
import { signServiceJwt } from '../src/service-jwt.js';
import { connectProvider } from '../src/store.js';
import { fakeD1 } from './d1.js';

const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const ORIGIN = 'https://fleet.test';
const KID = '202612210923';
const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
const priv = {};
const pubs = {};
beforeAll(async () => {
  for (const name of ['ship', 'platform', 'learn', 'bot', 'connectors', 'chat-e2e', 'code']) {
    const p = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
    priv[name] = b64u(await crypto.subtle.exportKey('pkcs8', p.privateKey));
    pubs[`FS1_PUB_${name.toUpperCase().replace(/-/g, '_')}_${KID}`] = b64u(await crypto.subtle.exportKey('raw', p.publicKey));
  }
});

let created = 0;
const providers = {
  fake: { label: 'Fake', keyHeader: 'X-Fake-Key', price: () => 0.01, create: async () => ({ id: `p${++created}` }), run: async (key, id, command) => ({ stdout: command, stderr: '', exitCode: 0 }), stop: async () => {} },
};
const env = () => ({ DB: fakeD1(SCHEMA), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's', PROVIDER_KEYS_SECRET: 'p'.repeat(40), ...pubs });
const sign = (iss, action, over = {}) =>
  signServiceJwt({ iss, kid: KID, aud: ORIGIN, login: 'octo', action, why: 'person', ...over }, priv[over.signer || iss], Date.now() / 1000);
const send = (e, method, path, token, body, headers = {}) =>
  handle(new Request(`${ORIGIN}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), e, { providers });
const go = async (e, iss, action, method, path, body, over) => send(e, method, path, await sign(iss, action, over), body);

describe('service JWTs on fleet', () => {
  test('ship connects a provider, then starts, runs and stops a computer', async () => {
    const e = env();
    expect((await go(e, 'ship', 'connect_provider', 'PUT', '/v1/connections/fake', { key: 'provider-key-1234' })).status).toBe(200);
    const { id } = await (await go(e, 'ship', 'pod_create', 'POST', '/v1/pods', { provider: 'fake' })).json();
    expect((await (await go(e, 'ship', 'pod_run', 'POST', `/v1/pods/${id}/run`, { command: 'echo hi' })).json()).stdout).toBe('echo hi');
    expect((await (await go(e, 'ship', 'pod_list', 'GET', '/v1/pods')).json()).pods).toHaveLength(1);
    expect((await go(e, 'ship', 'pod_stop', 'DELETE', `/v1/pods/${id}`, undefined, { why: 'cleanup' })).status).toBe(200);
  });

  test('platform lists and stops a computer, and cannot start or use one', async () => {
    const e = env();
    await connectProvider(e, 'octo', 'fake', 'provider-key-1234');
    const { id } = await (await go(e, 'ship', 'pod_create', 'POST', '/v1/pods', { provider: 'fake' })).json();
    expect((await (await go(e, 'platform', 'pod_list', 'GET', '/v1/pods')).json()).pods).toMatchObject([{ id, status: 'running' }]);
    const connections = await (await go(e, 'platform', 'connections', 'GET', '/v1/connections')).text();
    expect(connections).toContain('fake');
    expect(connections).not.toContain('provider-key-1234');
    for (const [action, method, path, body] of [['pod_create', 'POST', '/v1/pods', { provider: 'fake' }], ['pod_run', 'POST', `/v1/pods/${id}/run`, { command: 'ls' }], ['pod_read_file', 'GET', `/v1/pods/${id}/files?path=a`], ['pod_share', 'POST', `/v1/pods/${id}/public`, {}], ['connect_provider', 'PUT', '/v1/connections/fake', { key: 'provider-key-9999' }], ['disconnect_provider', 'DELETE', '/v1/connections/fake']]) {
      expect((await go(e, 'platform', action, method, path, body)).status).toBe(401);
    }
    expect((await go(e, 'platform', 'pod_stop', 'DELETE', `/v1/pods/${id}`, undefined, { login: 'mallory' })).status).toBe(404);
    expect((await go(e, 'platform', 'pod_stop', 'DELETE', `/v1/pods/${id}`)).status).toBe(200);
    expect((await (await go(e, 'platform', 'pod_list', 'GET', '/v1/pods')).json()).pods[0].status).toBe('stopped');
  });

  test('code gives a person a computer of their own, and cannot read files or reach another person', async () => {
    const e = env();
    expect((await go(e, 'code', 'connect_provider', 'PUT', '/v1/connections/fake', { key: 'provider-key-1234' })).status).toBe(200);
    const { id } = await (await go(e, 'code', 'pod_create', 'POST', '/v1/pods', { provider: 'fake' })).json();
    expect((await go(e, 'code', 'pod_run', 'POST', `/v1/pods/${id}/run`, { command: 'echo hi' })).status).toBe(200);
    expect((await go(e, 'code', 'pod_read_file', 'GET', `/v1/pods/${id}/files?path=a`)).status).toBe(401);
    expect((await go(e, 'code', 'disconnect_provider', 'DELETE', '/v1/connections/fake')).status).toBe(401);
    expect((await go(e, 'code', 'pod_run', 'POST', `/v1/pods/${id}/run`, { command: 'ls' }, { login: 'mallory' })).status).toBe(404);
    expect((await (await go(e, 'code', 'pod_list', 'GET', '/v1/pods', undefined, { login: 'mallory' })).json()).pods).toEqual([]);
    expect((await go(e, 'code', 'pod_stop', 'DELETE', `/v1/pods/${id}`, undefined, { why: 'cleanup' })).status).toBe(200);
  });

  test("bot's computers use its owner's Daytona key, and nobody else gets it", async () => {
    const used = [];
    const daytona = { ...providers.fake, keyHeader: 'X-Daytona-Key', create: async (key) => (used.push(key), { id: `p${++created}` }) };
    const e = { ...env(), BOT_OWNER: 'owner' };
    await connectProvider(e, 'owner', 'daytona', 'owner-daytona-key');
    await connectProvider(e, 'owner', 'e2b', 'owner-e2b-key');
    const start = async (iss, login) =>
      handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${await sign(iss, 'pod_create', { login })}` }, body: '{}' }), e, { providers: { daytona, e2b: { ...daytona, keyHeader: 'X-E2B-Key', price: () => 0.001 } } });
    expect((await start('bot', 'flisk-bot')).status).toBe(201);
    expect((await start('ship', 'flisk-bot')).status).toBe(400);
    expect((await start('ship', 'octo')).status).toBe(400);
    expect(used).toEqual(['owner-daytona-key']);
  });

  test('a copied token cannot start a second computer', async () => {
    const e = env();
    await go(e, 'ship', 'connect_provider', 'PUT', '/v1/connections/fake', { key: 'provider-key-1234' });
    const token = await sign('ship', 'pod_create');
    const before = created;
    const all = await Promise.all([1, 2, 3].map(() => send(e, 'POST', '/v1/pods', token, { provider: 'fake' })));
    expect(all.filter((r) => r.status === 401)).toHaveLength(2);
    expect(created - before).toBe(1);
  });

  test('used tokens are forgotten once they have expired', async () => {
    const e = env();
    e.DB.raw.exec("INSERT INTO fleet_service_tokens VALUES ('old', 1)");
    await go(e, 'ship', 'disconnect_provider', 'DELETE', '/v1/connections/fake');
    expect(e.DB.raw.query('SELECT count(*) AS n FROM fleet_service_tokens').get().n).toBe(1);
  });

  test('a token opens only the route it was signed for', async () => {
    const e = env();
    expect((await go(e, 'ship', 'pod_list', 'POST', '/v1/pods', {})).status).toBe(401);
    expect((await go(e, 'ship', 'pod_list', 'GET', '/v1/connections')).status).toBe(401);
    expect((await go(e, 'ship', 'pod_list', 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(401);
  });

  test('each caller keeps to its list', async () => {
    const e = env();
    expect((await go(e, 'learn', 'pod_list', 'GET', '/v1/pods')).status).toBe(401);
    expect((await go(e, 'connectors', 'connect_provider', 'PUT', '/v1/connections/fake', { key: 'x' }, { why: 'approved' })).status).toBe(401);
    expect((await go(e, 'connectors', 'pod_list', 'GET', '/v1/pods', undefined, { why: 'approved' })).status).toBe(200);
    expect((await go(e, 'bot', 'pod_create', 'POST', '/v1/pods', {})).status).toBe(401);
    expect((await go(e, 'bot', 'pod_create', 'POST', '/v1/pods', {}, { login: 'flisk-bot' })).status).not.toBe(401);
    expect((await go(e, 'chat-e2e', 'pod_create', 'POST', '/v1/pods', {}, { login: 'someone-else' })).status).toBe(401);
    expect((await go(e, 'chat-e2e', 'pod_create', 'POST', '/v1/pods', {}, { login: 'flisk-chat-e2e' })).status).not.toBe(401);
    expect((await go(e, 'chat-e2e', 'connect_provider', 'PUT', '/v1/connections/fake', { key: 'x' }, { login: 'flisk-chat-e2e' })).status).toBe(401);
  });

  test('a cleanup may only stop computers', async () => {
    expect((await go(env(), 'ship', 'pod_create', 'POST', '/v1/pods', {}, { why: 'cleanup' })).status).toBe(401);
  });

  test('one caller cannot sign as another, and a caller without a key is refused', async () => {
    const e = env();
    expect((await go(e, 'ship', 'pod_list', 'GET', '/v1/pods', undefined, { signer: 'bot' })).status).toBe(401);
    delete e[`FS1_PUB_SHIP_${KID}`];
    expect((await go(e, 'ship', 'pod_list', 'GET', '/v1/pods')).status).toBe(401);
  });

  test('the person comes from the token, never from a header, and a bad token never falls back to the old shared secret or the Service scheme', async () => {
    const e = { ...env(), CHAT_SERVICE_SECRET: 'x'.repeat(40) };
    await go(e, 'ship', 'connect_provider', 'PUT', '/v1/connections/fake', { key: 'provider-key-1234' });
    const other = await send(e, 'GET', '/v1/connections', await sign('ship', 'connections', { login: 'mallory' }), undefined, { 'x-on-behalf-of': 'octo' });
    expect((await other.json()).connections).toEqual({});
    const [head, payload] = (await sign('ship', 'connections')).split('.');
    expect((await send(e, 'GET', '/v1/connections', `${head}.${payload}.AAAA`, undefined, { 'x-on-behalf-of': 'octo' })).status).toBe(401);
    expect((await handle(new Request(`${ORIGIN}/v1/connections`, { headers: { authorization: `Service ${'x'.repeat(40)}`, 'x-on-behalf-of': 'octo' } }), e, { providers })).status).toBe(401);
    expect((await handle(new Request(`${ORIGIN}/v1/connections`, { headers: { authorization: 'Service', 'x-on-behalf-of': 'octo' } }), e, { providers })).status).toBe(401);
  });

  test('while a key is being replaced, the old and the new one both work', async () => {
    const e = env();
    const [before, after] = [KID, '202702190923'];
    e[`FS1_PUB_SHIP_${after}`] = pubs[`FS1_PUB_LEARN_${KID}`]; // any second pair will do
    const list = async (kid, signer) => (await go(e, 'ship', 'pod_list', 'GET', '/v1/pods', undefined, { kid, signer })).status;
    expect([await list(before, 'ship'), await list(after, 'learn')]).toEqual([200, 200]);
    expect(await list(after, 'ship')).toBe(401);
    delete e[`FS1_PUB_SHIP_${before}`];
    expect([await list(before, 'ship'), await list(after, 'learn')]).toEqual([401, 200]);
  });

  test('a refusal does not say why', async () => {
    expect(await (await go(env(), 'learn', 'pod_list', 'GET', '/v1/pods')).json()).toEqual({ error: 'service token refused' });
  });

  test('/fs1/check says whether a key works', async () => {
    const e = env();
    const ask = async (over) => (await send(e, 'GET', '/fs1/check', await sign('bot', 'check', { why: 'cleanup', ...over }))).status;
    expect(await ask()).toBe(204);
    expect(await ask({ signer: 'ship' })).toBe(401);
    expect((await send(e, 'GET', '/fs1/check')).status).toBe(401);
  });

  test('every action in a caller list has a route', () => {
    const known = new Set([
      ['POST', '/v1/pods'], ['GET', '/v1/pods'], ['POST', '/v1/pods/a/run'], ['PUT', '/v1/pods/a/files'], ['GET', '/v1/pods/a/files'],
      ['POST', '/v1/pods/a/public'], ['DELETE', '/v1/pods/a'], ['GET', '/v1/connections'], ['PUT', '/v1/connections/a'], ['DELETE', '/v1/connections/a'],
    ].map(([m, p]) => actionOf(m, p)));
    for (const { actions } of Object.values(CALLERS)) for (const a of actions) expect(known.has(a)).toBe(true);
    expect(actionOf('POST', '/mcp')).toBeNull();
  });
});

describe('the GitHub id in a service token (sub_id)', () => {
  const withId = (stored) => {
    const e = env();
    e.DB.raw.query('INSERT INTO fleet_people (login, github_id) VALUES (?, ?)').run('octo', stored);
    return e;
  };
  const list = (e, over) => go(e, 'ship', 'pod_list', 'GET', '/v1/pods', undefined, over);

  test('the stored id is let in', async () => {
    expect((await list(withId(7), { githubId: 7 })).status).toBe(200);
  });

  test('another id is refused, and nothing runs', async () => {
    const e = withId(7);
    expect((await go(e, 'ship', 'connect_provider', 'PUT', '/v1/connections/fake', { key: 'provider-key-1234' }, { githubId: 8 })).status).toBe(401);
    expect(e.DB.raw.query('SELECT count(*) AS n FROM fleet_provider_keys').get().n).toBe(0);
    expect((await list(e, { githubId: 8 })).status).toBe(401);
  });

  test('no id in the token, or none stored, works as before', async () => {
    expect((await list(withId(7))).status).toBe(200);
    expect((await list(withId(null), { githubId: 8 })).status).toBe(200);
    expect((await list(env(), { githubId: 8 })).status).toBe(200);
  });

  test('a token does not fill an empty id: it cannot tell a reused name', async () => {
    const e = withId(null);
    await list(e, { githubId: 8 });
    expect(e.DB.raw.query('SELECT github_id FROM fleet_people').get().github_id).toBeNull();
  });
});
