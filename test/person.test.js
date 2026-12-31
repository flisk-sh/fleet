// A person downloads or deletes what fleet keeps about them, asked by account.flisk.si (flisk-sh/connectors ADR 0136).
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { signServiceJwt } from '../src/service-jwt.js';
import { connectProvider } from '../src/store.js';
import { fakeD1 } from './d1.js';

const ORIGIN = 'https://fleet.flisk.si';
const KID = '202612221642';
const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
async function pair() {
  const p = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  return { priv: b64u(await crypto.subtle.exportKey('pkcs8', p.privateKey)), pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)) };
}
const account = await pair();
const ALICE = { login: 'alice', githubId: 42 };
const AT = '2026-12-01T00:00:00.000Z';

const quiet = [];
beforeEach(() => quiet.push(...['log', 'warn', 'error'].map((m) => spyOn(console, m).mockImplementation(() => {}))));
afterEach(() => quiet.splice(0).forEach((s) => s.mockRestore()));

function start({ stop = async () => {}, github = () => new Response('{}', { status: 500 }) } = {}) {
  const stopped = [];
  const provider = (label) => ({ label, keyHeader: `X-${label}-Key`, price: () => 0.01, stop: async (key, id) => { stopped.push([label, key, id]); await stop(id); } });
  const providers = { e2b: provider('E2B'), boat: provider('Boat'), demo: { ...provider('Demo'), demo: true } };
  const env = { DB: fakeD1(SCHEMA), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's', PROVIDER_KEYS_SECRET: 'p'.repeat(40), [`FS1_PUB_ACCOUNT_${KID}`]: account.pub };
  const ask = async (method, { who = ALICE, key = account.priv, iss = 'account', action, path = '/person-data', why = 'person', token } = {}) => {
    const jwt = token ?? await signServiceJwt({ iss, kid: KID, aud: ORIGIN, ...who, action: action ?? (method === 'GET' ? 'person_read' : 'person_delete'), why }, key, Date.now() / 1000);
    return handle(new Request(ORIGIN + path, { method, headers: { authorization: `Bearer ${jwt}` } }), env, { providers, fetchImpl: async (url) => github(String(url)) });
  };
  return { env, ask, stopped };
}
const run = (env, sql, ...args) => env.DB.raw.query(sql).run(...args);
const pod = (env, login, provider, ref, over = {}) => run(env, 'INSERT INTO fleet_pods (login, ref, provider, cpu, ram, started, stopped, gone) VALUES (?, ?, ?, 2, 4, ?, ?, ?)', login, ref, provider, AT, over.stopped ?? null, over.gone ?? null);

// Something in every table. id null: rows from before fleet kept the GitHub id.
async function fill(env, login, id) {
  run(env, 'INSERT INTO fleet_keys (hash, id, login, name, hint, created) VALUES (?, ?, ?, ?, ?, ?)', `HASH-${login}`, 'i', login, `${login}-key`, 'fleet_ab…1234', AT);
  await connectProvider(env, login, 'e2b', `PROVIDER-KEY-${login}`);
  run(env, 'UPDATE fleet_provider_keys SET created = ? WHERE login = ?', AT, login);
  pod(env, login, 'e2b', `pod_e2b_${login}-open`);
  pod(env, login, 'e2b', `pod_e2b_${login}-old`, { stopped: AT });
  pod(env, login, 'demo', `pod_demo_${login}`);
  run(env, "INSERT INTO fleet_calls (login, at, kind, status, ms, detail) VALUES (?, ?, 'run', 200, 5, ?)", login, AT, `echo ${login}`);
  run(env, 'INSERT INTO fleet_limits (login, pods_per_day, max_cpu, max_ram, lifetime_min, updated) VALUES (?, 5, 2, 4, 60, ?)', login, AT);
  run(env, "INSERT INTO fleet_prefs (login, default_provider, updated) VALUES (?, 'e2b', ?)", login, AT);
  run(env, "INSERT INTO fleet_pod_projects (login, ref, project) VALUES (?, ?, 'prj-12345678')", login, `e2b-${login}`);
  run(env, 'INSERT INTO fleet_people (login, github_id, checked) VALUES (?, ?, ?)', login, id, id && AT);
}
const TABLES = ['fleet_keys', 'fleet_provider_keys', 'fleet_pods', 'fleet_calls', 'fleet_limits', 'fleet_prefs', 'fleet_people', 'fleet_grants', 'fleet_agent_keys', 'fleet_agent_starts', 'fleet_pod_projects'];
const dump = (env) => Object.fromEntries(TABLES.map((t) => [t, env.DB.raw.query(`SELECT * FROM ${t} ORDER BY 1, 2`).all()]));

test('every table with a login is part of this test and of the deletion', () => {
  const tables = [...SCHEMA.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g)].filter(([, , cols]) => /^\s*login /m.test(cols)).map(([, name]) => name);
  expect(tables.sort()).toEqual([...TABLES].sort());
});

test('a download holds everything of this person, nothing of another, and no key', async () => {
  const { env, ask } = start();
  await fill(env, 'alice', 42);
  await fill(env, 'bob', 7);
  const res = await ask('GET');
  expect(res.status).toBe(200);
  const text = await res.text();
  const { service, data } = JSON.parse(text);
  expect(service).toBe('fleet');
  expect(data.fleet_keys[0].name).toBe('alice-key');
  expect(data.connected_providers).toEqual([{ provider: 'e2b', created: AT }]);
  expect(data.computers.length).toBe(3);
  expect(data.calls[0].detail).toBe('echo alice');
  expect(data.limits[0].pods_per_day).toBe(5);
  expect(data.default_provider[0].default_provider).toBe('e2b');
  for (const never of ['bob', 'HASH', 'PROVIDER-KEY', 'sealed']) expect(text).not.toContain(never);
});

test('a deletion stops the open computers, deletes every row, and touches nobody else', async () => {
  const { env, ask, stopped } = start();
  await fill(env, 'bob', 7);
  const bob = dump(env);
  await fill(env, 'alice', 42);
  await fill(env, 'alice-new', 42); // the same account after a new name
  const res = await ask('DELETE');
  expect(res.status).toBe(200);
  const { status, stays } = await res.json();
  expect(status).toBe('completed');
  expect(dump(env)).toEqual(bob);
  expect(stopped.sort()).toEqual([['E2B', 'PROVIDER-KEY-alice', 'alice-open'], ['E2B', 'PROVIDER-KEY-alice-new', 'alice-new-open']]);
  expect(stays.map((s) => s.what)).toEqual(['Your key for E2B', "Copies in our provider's backups"]);
  expect((await ask('DELETE')).status).toBe(200); // again, without harm
});

test('a computer that cannot be stopped: nothing is deleted', async () => {
  const { env, ask } = start({ stop: async () => { throw new Error('no answer'); } });
  await fill(env, 'alice', 42);
  const before = dump(env);
  expect((await ask('DELETE')).status).toBe(502);
  expect(dump(env)).toEqual(before);
});

test('a computer that is gone already counts as stopped', async () => {
  const { env, ask } = start({ stop: async () => { throw Object.assign(new Error('gone'), { status: 404 }); } });
  await fill(env, 'alice', 42);
  expect((await (await ask('DELETE')).json()).status).toBe('completed');
});

test('a computer fleet has no key for is named, so the person can look', async () => {
  const { env, ask, stopped } = start();
  await fill(env, 'alice', 42);
  pod(env, 'alice', 'boat', 'pod_boat_xyz');
  const { status, stays } = await (await ask('DELETE')).json();
  expect(status).toBe('completed');
  expect(stopped.length).toBe(1);
  expect(stays[0].what).toBe('A computer at Boat, if still running: pod_boat_xyz');
});

test('many computers are stopped in rounds, and nothing is deleted before the last one', async () => {
  const { env, ask, stopped } = start();
  await fill(env, 'alice', 42);
  for (let i = 0; i < 34; i++) pod(env, 'alice', 'e2b', `pod_e2b_n${i}`);
  expect((await (await ask('DELETE')).json()).status).toBe('in_progress');
  expect(stopped.length).toBe(30);
  expect(dump(env).fleet_keys.length).toBe(1);
  expect((await (await ask('DELETE')).json()).status).toBe('completed');
  expect(stopped.length).toBe(35);
});

test('rows without an id: taken when GitHub says they are this person\'s, else the call fails', async () => {
  const user = (id, created_at) => () => Response.json({ id, created_at });
  const good = start({ github: user(42, '2015-01-01T00:00:00Z') });
  await fill(good.env, 'alice', null);
  expect((await (await good.ask('GET')).json()).data.computers.length).toBe(3);
  expect((await (await good.ask('DELETE')).json()).status).toBe('completed');
  expect(dump(good.env).fleet_pods).toEqual([]);
  for (const github of [user(43, '2015-01-01T00:00:00Z'), user(42, '2026-12-20T00:00:00Z'), undefined]) {
    const { env, ask } = start({ github });
    await fill(env, 'alice', null);
    const rows = () => ({ ...dump(env), fleet_people: null }); // that GitHub was asked is noted there
    const before = rows();
    expect((await ask('GET')).status).toBe(502);
    expect((await ask('DELETE')).status).toBe(502);
    expect(rows()).toEqual(before);
  }
});

test('the name belongs to another account now: its rows stay shut', async () => {
  const { env, ask } = start();
  await fill(env, 'alice', 7);
  const before = dump(env);
  expect((await (await ask('GET')).json()).data.computers).toEqual([]);
  expect((await ask('DELETE')).status).toBe(200);
  expect(dump(env)).toEqual(before);
});

test('only account gets in, with the right action, for one use, and at most 20 people an hour', async () => {
  const { env, ask } = start();
  await fill(env, 'alice', 42);
  const before = dump(env);
  expect((await handle(new Request(`${ORIGIN}/person-data`), env)).status).toBe(401);
  const many = async () => (await handle(new Request(`${ORIGIN}/person-data?check=limit`), env)).json();
  expect(await many()).toEqual({ service: 'fleet', many: false });
  for (const bad of [{ key: (await pair()).priv }, { iss: 'chat' }, { action: 'person_read' }, { why: 'cleanup' }]) expect((await ask('DELETE', bad)).status).toBe(401);
  expect((await ask('DELETE', { who: { login: 'alice' } })).status).toBe(403);
  expect((await ask('GET', { path: '/v1/pods', action: 'pod_list' })).status).toBe(401); // account opens nothing else
  const token = await signServiceJwt({ iss: 'account', kid: KID, aud: ORIGIN, login: 'zed', githubId: 99, action: 'person_delete', why: 'person' }, account.priv, Date.now() / 1000);
  expect((await ask('DELETE', { token })).status).toBe(200);
  expect((await ask('DELETE', { token })).status).toBe(401);
  for (let i = 1; i < 20; i++) expect((await ask('DELETE', { who: { login: `u${i}`, githubId: 1000 + i } })).status).toBe(200);
  expect((await ask('DELETE')).status).toBe(429);
  expect(await many()).toEqual({ service: 'fleet', many: true }); // what GEL asks, to tell the owner
  expect(dump(env)).toEqual(before);
});

test('flisk-sh/secrets can test a new key of account', async () => {
  const { ask } = start();
  expect((await ask('GET', { path: '/fs1/check', action: 'check', why: 'cleanup' })).status).toBe(204);
  expect((await ask('GET', { path: '/fs1/check', action: 'check', why: 'cleanup', key: (await pair()).priv })).status).toBe(401);
});
