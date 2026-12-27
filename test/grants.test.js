// An agent gets access with one click of a person and no copied secret (src/grants.js, docs/adr/agent-access.md).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { LIMITS, readLink } from '../src/grants.js';
import { PROVIDERS } from '../src/providers/index.js';
import { hideSecrets } from '../src/redact.js';
import { accessForKey, connectProvider, createKey, setLimits } from '../src/store.js';
import { fakeD1 } from './d1.js';
import { makeSession } from './session.js';

const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const ORIGIN = 'https://fleet.test';
const PRICE = 0.166;

function world({ fail = null, hardStop = true, during = null, stopFails = null } = {}) {
  const env = { DB: fakeD1(SCHEMA), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret', PROVIDER_KEYS_SECRET: 'x'.repeat(40) };
  const did = { created: [], ran: [], stopped: [] };
  const make = (label, extra) => ({
    label, keyHeader: `X-${label}-Key`, price: () => PRICE, ...extra,
    create: async (key, size) => { did.created.push({ key, size }); await during?.(); if (fail) throw new Error(fail); return { id: `sb${did.created.length}~pod-token~` }; },
    run: async (key, id, command) => { did.ran.push(command); return { stdout: 'ok', stderr: '', exitCode: 0 }; },
    stop: async (key, id) => { if (stopFails) throw Object.assign(new Error(stopFails), { status: Number(/\d+/.exec(stopFails)?.[0]) }); did.stopped.push(id); },
  });
  const providers = { e2b: make('E2B', { hardStop }), idle: make('Idle', {}) };
  const send = (method, path, { token, body, headers = {} } = {}) => handle(new Request(`${ORIGIN}${path}`, {
    method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, { providers });
  const api = async (...a) => { const r = await send(...a); return { status: r.status, body: await r.json(), headers: r.headers }; };
  const person = async (login = 'octo', id = 7) => {
    const cookie = (await makeSession(env, login, Date.now(), id)).split(';')[0];
    return (method, path, form, headers = {}) => handle(new Request(`${ORIGIN}${path}`, {
      method, redirect: 'manual', headers: { cookie, origin: ORIGIN, ...(form && { 'content-type': 'application/x-www-form-urlencoded' }), ...headers }, body: form ? new URLSearchParams(form).toString() : undefined,
    }), env, { providers });
  };
  const rows = (t) => env.DB.raw.query(`SELECT * FROM ${t}`).all();
  return { env, did, api, send, person, rows };
}
const rOf = (link) => new URL(link.verification_uri_complete).searchParams.get('r');

async function approved(w, { ask = { name: 'claude' }, form = {}, login = 'octo', id = 7, key = true } = {}) {
  if (!w.rows('fleet_provider_keys').some((r) => r.login === login && r.provider === 'e2b')) await connectProvider(w.env, login, 'e2b', 'e2b_provider_key_1');
  const { body: link } = await w.api('POST', '/v1/link', { body: ask });
  const page = await (await w.person(login, id))('POST', '/console/link', { r: rOf(link), decision: 'approve', days: '7', usd_per_day: '1', ...form });
  const got = await w.api('POST', '/v1/link/token', { body: { device_code: link.device_code } });
  const child = key && got.body.grant_token ? (await w.api('POST', '/v1/agent-keys', { token: got.body.grant_token, body: {} })).body : null;
  return { link, page, got, grant: got.body.grant_token, key: child?.key, keyId: child?.id };
}

describe('the link', () => {
  test('from nothing to a stopped computer, and the person copies nothing', async () => {
    const w = world();
    const first = await w.api('POST', '/v1/pods', { body: {} });
    expect(first.status).toBe(401);
    expect(first.body).toMatchObject({ code: 'no_key', next: { method: 'POST', url: `${ORIGIN}/v1/link` } });
    const a = await approved(w);
    expect(a.page.status).toBe(200);
    expect(await a.page.text()).toContain('There is nothing to copy');
    expect(a.got.body).toMatchObject({ approved_by: 'octo', limits: { usd_per_day: 1, open_pods: 2 } });
    const pod = await w.api('POST', '/v1/pods', { token: a.key, body: {} });
    expect(pod.status).toBe(201);
    expect(pod.body).toMatchObject({ provider: 'e2b', paid_by: 'octo' });
    expect(w.did.created[0]).toEqual({ key: 'e2b_provider_key_1', size: expect.objectContaining({ cpu: 2, ram: 4, ttl: 1800 }) });
    expect((await w.api('POST', `/v1/pods/${encodeURIComponent(pod.body.id)}/run`, { token: a.key, body: { command: 'uname' } })).body.stdout).toBe('ok');
    expect((await w.api('DELETE', `/v1/pods/${encodeURIComponent(pod.body.id)}`, { token: a.key })).body).toEqual({ stopped: true });
    expect((await w.api('DELETE', `/v1/agent-keys/${a.keyId}`, { token: a.key })).status).toBe(200);
    expect((await w.api('GET', '/v1/pods', { token: a.key })).body.code).toBe('key_ended');
  });
  test('asking stores nothing, and waits until somebody approves', async () => {
    const w = world();
    const { body } = await w.api('POST', '/v1/link', { body: { name: 'x' } });
    expect(w.rows('fleet_grants')).toEqual([]);
    expect((await w.api('POST', '/v1/link/token', { body: { device_code: body.device_code } })).body.code).toBe('authorization_pending');
    expect(body.verification_uri_complete).not.toContain(body.device_code.split('.')[0]);
  });
  test('a link that was changed, is old or was used is refused', async () => {
    const w = world();
    const a = await approved(w);
    const me = await w.person();
    await connectProvider(w.env, 'mallory', 'e2b', 'e2b_provider_key_2');
    const again = await (await w.person('mallory', 9))('POST', '/console/link', { r: rOf(a.link), decision: 'approve', days: '7', usd_per_day: '1' });
    expect(await again.text()).toContain('used already');
    const r = rOf(a.link), parts = r.split('.');
    const richer = `${parts[0]}.${btoa(JSON.stringify({ ...JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))), u: 5 })).replace(/=+$/, '')}.${parts[2]}`;
    expect(await (await me('GET', `/console?section=link&r=${richer}`)).text()).toContain('This link has ended');
    expect((await w.api('POST', '/v1/link/token', { body: { device_code: a.link.device_code } })).body.code).toBe('invalid_grant'); // collected once
    expect((await w.api('POST', '/v1/link/token', { body: { device_code: `fld_${'0'.repeat(64)}.${r}` } })).body.code).toBe('invalid_grant'); // somebody who saw only the link
  });
  test('denied gives nothing', async () => {
    const w = world();
    const a = await approved(w, { form: { decision: 'deny' } });
    expect(a.got.body.code).toBe('access_denied');
  });
  test('a link for one person cannot be approved by another', async () => {
    const w = world();
    const a = await approved(w, { ask: { name: 'x', for: 'alice' }, login: 'mallory', id: 9 });
    expect(await a.page.text()).toContain('This link is for alice');
    expect(a.got.body.code).toBe('authorization_pending');
  });
  test('a link for one person waits a day for them, an open one 10 minutes', async () => {
    const w = world();
    const named = (await w.api('POST', '/v1/link', { body: { for: 'octo' } })).body, open = (await w.api('POST', '/v1/link', { body: {} })).body;
    expect([named.expires_in, open.expires_in]).toEqual([86400, 600]);
    const after = (link, s) => readLink(w.env, rOf(link), Date.now() + s * 1000);
    expect(await after(named, 86340)).toMatchObject({ only: 'octo' });
    expect(await after(named, 86460)).toBeNull();
    expect(await after(open, 540)).toMatchObject({ only: null });
    expect(await after(open, 660)).toBeNull();
  });
  test('without a session, or from another site, nothing is approved', async () => {
    const w = world();
    await connectProvider(w.env, 'octo', 'e2b', 'e2b_provider_key_1');
    const { body: link } = await w.api('POST', '/v1/link', { body: {} });
    const form = { r: rOf(link), decision: 'approve', days: '7', usd_per_day: '1' };
    expect((await w.send('POST', '/console/link', { headers: { origin: ORIGIN } })).status).toBe(401);
    expect((await (await w.person())('POST', '/console/link', form, { origin: 'https://evil.example' })).status).toBe(403);
    expect(w.rows('fleet_grants')).toEqual([]);
  });
  test('the page runs no script, cannot be framed, shows who pays, and escapes', async () => {
    const w = world();
    await connectProvider(w.env, 'octo', 'e2b', 'e2b_provider_key_1');
    const { body: link } = await w.api('POST', '/v1/link', { body: { name: 'claude' } });
    const res = await (await w.person())('GET', `/console?section=link&r=${rOf(link)}`);
    const csp = res.headers.get('content-security-policy'), html = await res.text();
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('script-src');
    expect(html).not.toContain('<script');
    for (const part of ['spend on your E2B account', link.user_code, 'nobody checked', 'Approve only if you started this agent yourself']) expect(html).toContain(part);
    expect((await w.api('POST', '/v1/link', { body: { name: '<b>x' } })).status).toBe(400);
  });
  test('with no account that an agent can use there is no Approve button', async () => {
    const w = world({ hardStop: false });
    const a = await approved(w);
    expect(await a.page.text()).toContain('Connect E2B first');
    expect(await (await (await w.person())('GET', `/console?section=link&r=${rOf(a.link)}`)).text()).not.toContain('value="approve"');
  });
  test('the longest link survives the sign-in', async () => {
    const w = world();
    const { body } = await w.api('POST', '/v1/link', { body: { name: 'n'.repeat(40), for: 'f'.repeat(39), days: 30, usd_per_day: 5 } });
    const path = body.verification_uri_complete.slice(ORIGIN.length);
    expect(path.length).toBeLessThan(600);
    const res = await handle(new Request(body.verification_uri_complete), w.env, {});
    expect(decodeURIComponent(res.headers.get('location').split('next=')[1])).toBe(path);
  });
  test.each([[{ days: 31 }], [{ usd_per_day: 6 }], [{ usd_per_day: 0.5 }], [{ days: '7' }]])('%p is refused', async (more) => {
    expect((await world().api('POST', '/v1/link', { body: { name: 'x', ...more } })).body.code).toBe('bad_limits');
  });
  test.each([[null], [0], [['alice']], [true], ['a/b']])('for: %p is refused, never ignored', async (who) => {
    expect((await world().api('POST', '/v1/link', { body: { for: who } })).body.code).toBe('bad_for');
  });
  test('only JSON, so a form on another site cannot ask', async () => {
    const res = await handle(new Request(`${ORIGIN}/v1/link`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }), world().env, {});
    expect(res.status).toBe(415);
  });
});

describe('the budget', () => {
  test('starts at the same moment cannot pass the open pods', async () => {
    const w = world();
    const { key } = await approved(w);
    const all = await Promise.all(Array.from({ length: 10 }, () => w.api('POST', '/v1/pods', { token: key, body: {} })));
    expect(all.filter((r) => r.status === 201).length).toBe(LIMITS.open);
    expect(all.find((r) => r.status !== 201).body.code).toBe('too_many_open');
    expect(w.did.created.length).toBe(LIMITS.open);
  });
  test('the money of a day ends it, over all keys, and a stop gives back what was not used', async () => {
    const w = world();
    const a = await approved(w);
    const second = (await w.api('POST', '/v1/agent-keys', { token: a.grant, body: {} })).body.key;
    const full = Math.ceil((PRICE * 1e6 * 30) / 60);
    const pod = await w.api('POST', '/v1/pods', { token: a.key, body: { cpu: 1, ram: 1 } });
    expect(w.rows('fleet_agent_starts')[0].cost_micro).toBe(full); // one size, one price, whatever was asked
    await w.api('DELETE', `/v1/pods/${encodeURIComponent(pod.body.id)}`, { token: a.key });
    expect(w.rows('fleet_agent_starts')[0].cost_micro).toBe(Math.ceil(full / 30));
    w.env.DB.raw.query('UPDATE fleet_agent_starts SET cost_micro = 950000').run();
    const over = await w.api('POST', '/v1/pods', { token: second, body: {} });
    expect([over.status, over.body.code]).toEqual([402, 'budget_reached']);
    expect((await w.api('GET', '/v1/grant', { token: a.grant })).body).toMatchObject({ used_today_usd: 0.95, open_pods: 0 });
  });
  test('a clear no gives the money back, anything unclear keeps it', async () => {
    for (const [fail, cost] of [['HTTP 401: bad key', 0], ['HTTP 502: hm', 83000], ['timeout', 83000]]) {
      const w = world({ fail });
      const { key } = await approved(w);
      expect((await w.api('POST', '/v1/pods', { token: key, body: {} })).status).toBe(502);
      expect(w.rows('fleet_agent_starts')[0].cost_micro, fail).toBe(cost);
    }
  });
  test('a pod that the provider does not know keeps its whole cost, and a stop with the own key of the person counts', async () => {
    const lost = world({ stopFails: 'HTTP 404: not found' });
    const a = await approved(lost);
    const at = (p) => `/v1/pods/${encodeURIComponent(p.body.id)}`;
    await lost.api('DELETE', at(await lost.api('POST', '/v1/pods', { token: a.key, body: {} })), { token: a.key });
    expect(lost.rows('fleet_agent_starts')[0]).toMatchObject({ cost_micro: 83000, stopped: expect.any(String) });
    const w = world();
    const b = await approved(w);
    const { key: own } = await createKey(w.env, 'octo', 'mine');
    await w.api('DELETE', at(await w.api('POST', '/v1/pods', { token: b.key, body: {} })), { token: own });
    expect((await w.api('GET', '/v1/grant', { token: b.grant })).body.open_pods).toBe(0);
  });
  test('refused starts cost nothing and end after a day\'s number, and the own limit of the person holds', async () => {
    const w = world({ fail: 'HTTP 429: slow' });
    const { key } = await approved(w);
    w.env.DB.raw.query(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200) INSERT INTO fleet_agent_starts SELECT 's' || i, (SELECT id FROM fleet_grants), 'k', 'octo', NULL, 'e2b', 0, (SELECT created FROM fleet_grants), '2020', '2020' FROM n`).run();
    const over = await w.api('POST', '/v1/pods', { token: key, body: {} });
    expect(over.body.code).toBe('too_many_starts');
    expect(Number(over.headers.get('retry-after'))).toBeGreaterThan(0);
    await setLimits(w.env, 'octo', { podsPerDay: 5, maxCpu: 1, maxRam: 1, lifetimeMin: 60 });
    expect((await w.api('POST', '/v1/pods', { token: key, body: {} })).body.code).toBe('over_own_limit');
  });
  test('five agents at most, also when they are approved at the same moment', async () => {
    const w = world();
    await connectProvider(w.env, 'octo', 'e2b', 'e2b_provider_key_1');
    const links = await Promise.all(Array.from({ length: 8 }, () => w.api('POST', '/v1/link', { body: {} })));
    const me = await w.person();
    const said = await Promise.all(links.map(async (l) => (await me('POST', '/console/link', { r: rOf(l.body), decision: 'approve', days: '7', usd_per_day: '1' })).status));
    expect(said.filter((x) => x === 200).length).toBe(LIMITS.liveGrants);
  });
  test('every provider with hardStop has a price for the size, and none that must not have it does', () => {
    expect(Object.entries(PROVIDERS).filter(([, p]) => p.hardStop).map(([n]) => n)).toEqual(['e2b']);
    expect(PROVIDERS.e2b.price(LIMITS.size)).toBeGreaterThan(0);
  });
});

describe('what an agent key cannot do', () => {
  test('see or touch another pod of the same person, over HTTP and MCP', async () => {
    const w = world();
    const a = await approved(w), b = await approved(w);
    const pod = (await w.api('POST', '/v1/pods', { token: a.key, body: {} })).body.id;
    const at = `/v1/pods/${encodeURIComponent(pod)}`;
    expect((await w.api('GET', '/v1/pods', { token: b.key })).body.pods).toEqual([]);
    expect((await w.api('GET', '/v1/pods', { token: a.key })).body.pods.length).toBe(1);
    for (const [m, p, body] of [['POST', `${at}/run`, { command: 'id' }], ['GET', `${at}/files?path=x`], ['GET', `${at}/history`], ['DELETE', at]]) expect((await w.api(m, p, { token: b.key, body })).status, `${m} ${p}`).toBe(404);
    const mcp = (token, name, args) => w.api('POST', '/mcp', { token, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } }).then((r) => JSON.parse(r.body.result.content[0].text));
    expect((await mcp(b.key, 'pod_run', { id: pod, command: 'id' })).error).toBe('no such pod');
    expect((await mcp(b.key, 'pod_list', {})).pods).toEqual([]);
    expect((await mcp(a.key, 'pod_create', { public: true })).code).toBe('not_for_agents');
    expect(w.did.ran).toEqual([]);
  });
  test('make keys, open a port, send a provider key, connect a provider or pick an unmarked one', async () => {
    const w = world();
    await connectProvider(w.env, 'octo', 'idle', 'idle_provider_key');
    const { key, grant } = await approved(w);
    const pod = encodeURIComponent((await w.api('POST', '/v1/pods', { token: key, body: {} })).body.id);
    expect((await w.api('POST', '/v1/agent-keys', { token: key, body: {} })).status).toBe(403);
    expect((await w.api('POST', `/v1/pods/${pod}/public`, { token: key, body: { port: 80 } })).status).toBe(403);
    expect((await w.api('POST', '/v1/pods', { token: key, body: {}, headers: { 'X-E2B-Key': 'mine' } })).body.code).toBe('no_provider_headers');
    expect((await w.api('PUT', '/v1/connections/e2b', { token: key, body: { key: 'x' } })).status).toBe(403);
    expect((await w.api('POST', '/v1/pods', { token: key, body: { provider: 'idle' } })).body.code).toBe('provider_not_for_agents');
    expect((await w.api('POST', '/v1/pods', { token: key, body: { cpu: 8 } })).body.code).toBe('too_big');
    expect((await w.api('POST', '/v1/pods', { token: grant, body: {} })).body.code).toBe('agent_key_needed');
    expect((await w.api('POST', '/mcp', { token: grant, body: {} })).status).toBe(403);
  });
  test('outlive its time, its grant, or a rollback to a Fleet that does not know it', async () => {
    const w = world();
    const { key, grant } = await approved(w);
    expect(await accessForKey(w.env, key)).toBeNull();
    expect(await accessForKey(w.env, grant)).toBeNull();
    w.env.DB.raw.query("UPDATE fleet_agent_keys SET expires = '2020-01-01T00:00:00.000Z'").run();
    expect((await w.api('GET', '/v1/pods', { token: key })).status).toBe(401);
    w.env.DB.raw.query("UPDATE fleet_grants SET ends = '2020-01-01T00:00:00.000Z'").run();
    expect((await w.api('GET', '/v1/grant', { token: grant })).body.code).toBe('grant_ended');
  });
  test('be made without end: ten live ones, and ending them does not reset the day', async () => {
    const w = world();
    const { grant } = await approved(w, { key: false });
    const made = await Promise.all(Array.from({ length: 14 }, () => w.api('POST', '/v1/agent-keys', { token: grant, body: {} })));
    expect(made.filter((r) => r.status === 201).length).toBe(LIMITS.liveKeys);
    // Ten live keys: wait until the first one ends.
    const wait = Number(made.find((r) => r.status === 429).headers.get('retry-after'));
    expect(wait).toBeGreaterThan(LIMITS.keyMin * 60 - 30);
    expect(wait).toBeLessThanOrEqual(LIMITS.keyMin * 60);
    w.env.DB.raw.query("UPDATE fleet_agent_keys SET expires = '2020-01-01T00:00:00.000Z'").run();
    w.env.DB.raw.query(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 40) INSERT INTO fleet_agent_keys SELECT 'h' || i, 'i' || i, (SELECT id FROM fleet_grants), 'octo', 'x', (SELECT created FROM fleet_grants), '2020' FROM n`).run();
    const over = await w.api('POST', '/v1/agent-keys', { token: grant, body: {} });
    expect(over.body.code).toBe('too_many_keys');
    expect(Math.abs(Number(over.headers.get('retry-after')) - (864e5 - (Date.now() % 864e5)) / 1000)).toBeLessThan(5);
  });
});

describe('ending it', () => {
  test('the person ends it in the Console: the keys stop and the pods are stopped', async () => {
    const w = world();
    const { key } = await approved(w);
    await w.api('POST', '/v1/pods', { token: key, body: {} });
    const me = await w.person();
    expect(await (await me('GET', '/console?section=keys')).text()).toContain('End access');
    const id = w.rows('fleet_grants')[0].id;
    expect((await (await w.person('mallory', 9))('POST', `/console/agents/${id}/end`, {})).status).toBe(200);
    expect((await w.api('GET', '/v1/pods', { token: key })).status).toBe(200); // somebody else's click did nothing
    expect(await (await me('POST', `/console/agents/${id}/end`, {})).text()).toContain('has no access any more');
    expect((await w.api('GET', '/v1/pods', { token: key })).status).toBe(401);
    expect(w.did.stopped).toEqual(['sb1']);
  });
  test('a computer that was still starting when the access ended is stopped, and the agent never gets its id', async () => {
    for (const how of ['console', 'agent']) {
      let ended;
      const w = world({ during: () => ended() });
      const { key, grant } = await approved(w);
      let page;
      ended = async () => {
        if (how === 'agent') page = JSON.stringify((await w.api('DELETE', '/v1/grant', { token: grant })).body);
        else page = await (await (await w.person())('POST', `/console/agents/${w.rows('fleet_grants')[0].id}/end`, {})).text();
      };
      const r = await w.api('POST', '/v1/pods', { token: key, body: {} });
      expect([r.status, r.body.code], how).toEqual([409, 'grant_ended']);
      expect(JSON.stringify(r.body)).not.toContain('pod-token');
      expect(w.did.stopped, how).toEqual(['sb1~pod-token~']);
      expect(page).toMatch(/was still starting|one_was_starting_until/);
    }
  });
  test('a double click on Approve, or Back and Deny, says what is true', async () => {
    const w = world();
    const a = await approved(w);
    const deny = await (await w.person())('POST', '/console/link', { r: rOf(a.link), decision: 'deny' });
    expect(await deny.text()).toContain('goes on by itself');
    expect((await w.api('GET', '/v1/grant', { token: a.grant })).status).toBe(200);
  });
  test('no pod outlives its grant', async () => {
    const w = world();
    const { key } = await approved(w);
    w.env.DB.raw.query('UPDATE fleet_grants SET ends = ?').run(new Date(Date.now() + 5.5 * 60_000).toISOString());
    expect((await w.api('POST', '/v1/pods', { token: key, body: {} })).status).toBe(201);
    expect(w.did.created[0].size.ttl).toBe(300);
  });
  test('no secret is kept: only hashes', async () => {
    const w = world();
    const a = await approved(w);
    const all = JSON.stringify(['fleet_grants', 'fleet_agent_keys', 'fleet_agent_starts', 'fleet_calls', 'fleet_pods'].map(w.rows));
    for (const s of [a.key, a.grant, a.link.device_code.split('.')[0], 'pod-token']) expect(all).not.toContain(s);
    for (const t of [a.key, a.grant, a.link.device_code]) expect(hideSecrets(`echo ${t} > k`)).not.toContain(t.slice(0, 30));
  });
});
