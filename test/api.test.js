import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { createKey } from '../src/store.js';
import { makeSession } from './session.js';

import { readFileSync } from 'node:fs';
import { fakeD1 } from './d1.js';
const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const db = () => fakeD1(SCHEMA);
// Everything fleet stored, as one string, to check that no secret ever lands there.
const dump = (env) => JSON.stringify([env.DB.raw.query('SELECT * FROM fleet_keys').all(), env.DB.raw.query('SELECT * FROM fleet_pods').all()]);
const podsOf = (env, login) => env.DB.raw.query('SELECT * FROM fleet_pods WHERE login = ? ORDER BY n DESC').all(login).map((r) => ({ ...r, movedFrom: JSON.parse(r.moved_from), failedStart: r.failed_start ? JSON.parse(r.failed_start) : undefined }));
const provider = (name, price, fail = false) => ({
  label: name,
  keyHeader: `X-${name}-Key`,
  price: () => price,
  create: async () => {
    if (fail) throw new Error('down');
    return { id: 'one~secret-token~' };
  },
  run: async (key, id, command) => ({ stdout: `${command}\n`, stderr: '', exitCode: 0 }),
  stop: async () => {},
});
const providers = { cheap: provider('cheap', 0.01, true), mid: provider('mid', 0.05) };
const ORIGIN = 'https://fleet.test';

async function setup() {
  const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
  const { key } = await createKey(env, 'octo', 'ci');
  const req = (method, path, body, headers = {}) =>
    handle(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { authorization: `Bearer ${key}`, 'X-cheap-Key': 'c', 'X-mid-Key': 'm', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
      { providers },
    );
  const cookie = (await makeSession(env, 'octo')).split(';')[0];
  const page = (method, path, form, extra = {}) =>
    handle(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { cookie, origin: ORIGIN, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...extra },
        body: form ? new URLSearchParams(form).toString() : undefined,
        redirect: 'manual',
      }),
      env,
      { providers },
    );
  return { env, key, req, page };
}

describe('HTTP API', () => {
  test('home page and prices need no key, and the page sends security headers', async () => {
    const home = await handle(new Request(`${ORIGIN}/`), {}, { providers });
    expect(home.status).toBe(200);
    expect(home.headers.get('x-frame-options')).toBe('DENY');
    expect(home.headers.get('content-security-policy')).toContain('frame-ancestors https://analytics.flisk.si');
    expect(await home.text()).toContain('One API for every agent pod');
    const prices = await handle(new Request(`${ORIGIN}/v1/prices`), {}, { providers });
    expect((await prices.json()).prices.map((p) => p.provider)).toEqual(['cheap', 'mid']);
  });
  test('no fleet key is a 401', async () => {
    const r = await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST' }), { DB: db() }, { providers });
    expect(r.status).toBe(401);
  });
  test('create falls back, run and stop work, and pod facts are kept without the token', async () => {
    const { env, req } = await setup();
    const made = await req('POST', '/v1/pods', {});
    expect(made.status).toBe(201);
    const pod = await made.json();
    expect(pod).toMatchObject({ id: 'pod_mid_one~secret-token~', provider: 'mid', failed: [{ provider: 'cheap', error: 'down' }] });
    expect(await (await req('POST', `/v1/pods/${pod.id}/run`, { command: 'echo hi' })).json()).toEqual({ stdout: 'echo hi\n', stderr: '', exitCode: 0 });
    expect(await (await req('DELETE', `/v1/pods/${pod.id}`)).json()).toEqual({ stopped: true });
    const stored = podsOf(env, 'octo');
    expect(stored[0]).toMatchObject({ ref: 'pod_mid_one', provider: 'mid', movedFrom: ['cheap'] });
    expect(stored[0].stopped).toBeTruthy();
    expect(dump(env)).not.toContain('secret-token');
  });
  test('bad JSON and unknown routes', async () => {
    const { env, key, req } = await setup();
    const bad = await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: '{' }), env, { providers });
    expect(bad.status).toBe(400);
    expect((await req('GET', '/v1/nope')).status).toBe(404);
  });
});

describe('cabinet', () => {
  test('without a session the console sends you to sign in', async () => {
    const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
    const r = await handle(new Request(`${ORIGIN}/console`, { redirect: 'manual' }), env, { providers });
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/auth/start?next=%2Fconsole');
  });
  test('a forged or expired cookie is not a session', async () => {
    const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
    const forged = await handle(new Request(`${ORIGIN}/console`, { headers: { cookie: '__Host-flisk_fleet=octo.9999999999999.bad' }, redirect: 'manual' }), env, { providers });
    expect(forged.status).toBe(303);
    const old = (await makeSession(env, 'octo', Date.now() - 8 * 86400_000)).split(';')[0];
    const expired = await handle(new Request(`${ORIGIN}/console`, { headers: { cookie: old }, redirect: 'manual' }), env, { providers });
    expect(expired.status).toBe(303);
  });
  test('every section renders', async () => {
    const { page } = await setup();
    for (const [section, text] of [
      ['overview', 'Started today'],
      ['pods', 'Start your first pod'],
      ['keys', 'Create key'],
      ['providers', 'X-mid-Key'],
      ['docs', 'SKILL.md'],
      ['start', 'Set up your'],
      ['activity', 'No calls yet'],
      ['limits', 'Save limits'],
    ]) {
      const r = await page('GET', `/console?section=${section}`);
      expect(r.status).toBe(200);
      expect(await r.text()).toContain(text);
    }
  });
  test('the console loads Flisk Sans and its CSP allows it', async () => {
    const { page } = await setup();
    const r = await page('GET', '/console');
    expect(await r.text()).toContain('<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=2">');
    const csp = r.headers.get('content-security-policy');
    expect(csp).toMatch(/style-src [^;]*https:\/\/flisk\.si/);
    expect(csp).toMatch(/font-src [^;]*https:\/\/raw\.githubusercontent\.com/);
  });
  test('create a second key: both work, the new one is shown once', async () => {
    const { env, key, page, req } = await setup();
    const r = await page('POST', '/console/keys', { name: 'laptop' });
    const body = await r.text();
    const second = /fleet_[a-f0-9]{48}/.exec(body)[0];
    expect(body).toContain("Copy it now");
    const call = (k) => handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${k}`, 'X-mid-Key': 'm' }, body: '{}' }), env, { providers });
    expect((await call(key)).status).toBe(201);
    expect((await call(second)).status).toBe(201);
    expect(await (await page('GET', '/console?section=keys')).text()).not.toContain(second);
    expect((await req('GET', '/v1/nope')).status).toBe(404);
  });
  test('revoke stops a key working', async () => {
    const { env, key, page } = await setup();
    const id = env.DB.raw.query("SELECT id FROM fleet_keys WHERE login = 'octo'").get().id;
    expect((await page('POST', `/console/keys/${id}/revoke`)).status).toBe(200);
    const r = await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: '{}' }), env, { providers });
    expect(r.status).toBe(401);
  });
  test('ten keys at most', async () => {
    const { page } = await setup();
    for (let i = 0; i < 9; i++) await page('POST', '/console/keys', { name: `k${i}` });
    expect(await (await page('POST', '/console/keys', { name: 'eleven' })).text()).toContain('Revoke one first');
  });
  test('no page hands a key to another site', async () => {
    const { page } = await setup();
    const back = 'https://practice.flisk.si/labs/10-local-model/';
    expect((await page('GET', `/console/lab-key?return=${encodeURIComponent(back)}`)).status).toBe(404);
    const res = await page('POST', '/console/lab-key', { return: back });
    expect(res.status).toBe(404);
    expect(res.headers.get('location')).toBeNull();
  });
  test('forms from another site are refused', async () => {
    const { page } = await setup();
    expect((await page('POST', '/console/keys', { name: 'x' }, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await page('POST', '/auth/signout', null, { origin: 'https://evil.test' })).status).toBe(403);
  });
});

describe('dogfood run 3 fixes', () => {
  test('a start that fails on every provider shows up, with each provider\'s answer', async () => {
    const { env, req, page } = await setup();
    const r = await req('POST', '/v1/pods', {}, { 'X-mid-Key': '' });
    expect(r.status).toBe(502);
    const stored = podsOf(env, 'octo');
    expect(stored[0].failedStart).toEqual([{ provider: 'cheap', error: 'down' }]);
    expect(await (await page('GET', '/console?section=pods')).text()).toContain('start failed: cheap: down');
    expect(await (await page('GET', '/console')).text()).toMatch(/<b>1<\/b><span>Failed starts today/);
  });
  test('sign-in comes back to the page you asked for, and only to our own pages', async () => {
    const { safeNext } = await import('../src/index.js');
    expect(safeNext('/console?section=try')).toBe('/console?section=try');
    for (const bad of ['//evil.test', 'https://evil.test', '/console/../x', '/consolex', '', null]) expect(safeNext(bad)).toBe('/console');
    const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret', DEV_LOGIN: 'octo' };
    const r = await handle(new Request(`${ORIGIN}/auth/start?next=%2Fconsole%3Fsection%3Dtry`, { redirect: 'manual' }), env, { providers });
    expect(r.headers.get('location')).toBe('/console?section=try');
  });
  test('a pod older than an hour that fleet never saw stop counts as likely stopped', async () => {
    const { podStatus, summarize } = await import('../src/store.js');
    const now = new Date('2026-11-12T12:00:00Z');
    const young = { started: '2026-11-12T11:30:00Z' };
    const old = { started: '2026-11-12T10:00:00Z' };
    expect(podStatus(young, now)).toBe('running');
    expect(podStatus(old, now)).toBe('likely-stopped');
    expect(summarize([young, old], now).running).toBe(1);
  });
});

describe('free-plan guards and demo pods', () => {
  test('more than 120 calls a minute from one account gets 429', async () => {
    const { env, req } = await setup();
    const store = new Map();
    env.LIMIT_CACHE = { match: async (u) => (store.has(u) ? new Response(store.get(u)) : undefined), put: async (u, r) => void store.set(u, await r.text()) };
    for (let i = 0; i < 120; i++) await req('GET', '/v1/nope');
    const r = await req('GET', '/v1/nope');
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
  });
  test('the daily pod cap answers 429 without starting anything', async () => {
    const { env, req } = await setup();
    const day = new Date().toISOString();
    const insert = env.DB.raw.prepare("INSERT INTO fleet_pods (ref, login, started, moved_from) VALUES (?, 'octo', ?, '[]')");
    for (let i = 0; i < 300; i++) insert.run(`pod_${i}`, day);
    const r = await req('POST', '/v1/pods', {});
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await r.json()).error).toContain('daily pod limit');
  });
  test('the demo provider is never in the price table', async () => {
    const { PROVIDERS } = await import('../src/providers/index.js');
    const r = await handle(new Request(`${ORIGIN}/v1/prices`), {}, { providers: PROVIDERS });
    expect((await r.json()).prices.map((p) => p.provider)).not.toContain('demo');
  });
  test('a demo pod starts, runs, stops, and dies after its time to live', async () => {
    const demo = (await import('../src/providers/demo.js')).default;
    const { id } = await demo.create('ttl=5');
    expect((await demo.run('k', id, 'echo hello')).stdout).toStartWith('hello\n[demo pod');
    await demo.stop('k', id);
    const old = `${(Date.now() - 1000).toString(36)}-x`;
    await expect(demo.run('k', old, 'ls')).rejects.toThrow('expired');
    await expect(demo.stop('k', old)).rejects.toThrow('expired');
  });
  test('try a pod with the demo needs no key', async () => {
    const { PROVIDERS } = await import('../src/providers/index.js');
    const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
    const cookie = (await makeSession(env, 'octo')).split(';')[0];
    const r = await handle(
      new Request(`${ORIGIN}/console/try`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ provider: 'demo', command: 'echo hi' }) }),
      env,
      { providers: PROVIDERS },
    );
    expect(r.status).toBe(200);
    expect((await r.json()).stdout).toStartWith('hi\n');
  });
});

describe('screens from the owner: get started, catalog, usage, limits, pricing, docs', () => {
  test('public docs, pricing and SKILL.md need no key', async () => {
    const { PROVIDERS } = await import('../src/providers/index.js');
    const get = (p) => handle(new Request(`${ORIGIN}${p}`), {}, { providers: PROVIDERS });
    const docs = await (await get('/docs')).text();
    for (const t of ['Start a pod', 'Run a command', 'Stop a pod', 'data-tab="ts"', 'claude mcp add']) expect(docs).toContain(t);
    const pricing = await (await get('/pricing')).text();
    expect(pricing).toContain('What a month of pods costs');
    expect(pricing).toContain('"id":"daytona"');
    expect(pricing).not.toContain('"id":"demo"');
    const skill = await get('/SKILL.md');
    expect(skill.headers.get('content-type')).toContain('text/markdown');
    expect(await skill.text()).toStartWith('---\nname: fleet');
    for (const p of ['/docs', '/pricing']) {
      const html = await (await get(p)).text();
      for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) expect(() => new Function(m[1])).not.toThrow();
    }
  });
  test('a brand-new account lands on Get started; with a key it lands on Overview', async () => {
    const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
    const cookie = (await makeSession(env, 'newbie')).split(';')[0];
    const fresh = await (await handle(new Request(`${ORIGIN}/console`, { headers: { cookie } }), env, { providers })).text();
    expect(fresh).toContain('Set up your');
    const { page } = await setup();
    expect(await (await page('GET', '/console')).text()).toContain('Started today');
  });
  test('the catalog has a card and badges per provider', async () => {
    const { PROVIDERS } = await import('../src/providers/index.js');
    const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
    const cookie = (await makeSession(env, 'octo')).split(';')[0];
    const html = await (await handle(new Request(`${ORIGIN}/console?section=providers`, { headers: { cookie } }), env, { providers: PROVIDERS })).text();
    expect((html.match(/class="pcard"/g) || []).length).toBe(Object.values(PROVIDERS).filter((p) => !p.demo).length);
    expect(html).toContain('$200 credit');
    expect(html).toContain('No card needed');
  });
  test('every start, run and stop goes to the usage log, failures too', async () => {
    const { env, req, page } = await setup();
    const pod = await (await req('POST', '/v1/pods', {})).json();
    await req('POST', `/v1/pods/${pod.id}/run`, { command: 'ls' });
    await req('DELETE', `/v1/pods/${pod.id}`);
    await req('POST', '/v1/pods', {}, { 'X-mid-Key': '' });
    const rows = env.DB.raw.query("SELECT kind, status, provider, ref FROM fleet_calls WHERE login = 'octo' ORDER BY n").all();
    expect(rows.map((r) => `${r.kind}:${r.status}`)).toEqual(['start:201', 'run:200', 'stop:200', 'start:502']);
    expect(rows[0]).toMatchObject({ provider: 'mid', ref: 'pod_mid_one' });
    expect(env.DB.raw.query("SELECT error FROM fleet_calls WHERE status = 502").get().error).toBe('no provider could start a pod: cheap down');
    expect(JSON.stringify(rows)).not.toContain('secret-token');
    const usage = await (await page('GET', '/console?section=usage')).text();
    expect(usage).toContain('pod_mid_one');
    const errors = await (await page('GET', '/console?section=usage&only=errors')).text();
    expect(errors).toContain('502');
    expect(errors).not.toContain('>201<');
  });
  test('old usage addresses still work: the list is Activity, and /usage leads to Platform', async () => {
    const { page } = await setup();
    expect(await (await page('GET', '/console?section=usage')).text()).toContain('Activity');
    const res = await page('GET', '/usage');
    expect([res.status, res.headers.get('location')]).toEqual([303, 'https://platform.flisk.si/usage']);
  });
  test('the pod list says when fleet noticed that a pod was gone', async () => {
    const { req } = await setup();
    const pod = await (await req('POST', '/v1/pods', {})).json();
    const first = async () => (await (await req('GET', '/v1/pods')).json()).pods[0];
    expect(await first()).toMatchObject({ status: 'running', stopped: null, gone: null });
    const original = providers.mid.run;
    providers.mid.run = async () => { throw Object.assign(new Error('HTTP 404: not found'), { status: 404 }); };
    try {
      expect((await req('POST', `/v1/pods/${pod.id}/run`, { command: 'ls' })).status).toBe(410);
    } finally {
      providers.mid.run = original;
    }
    const seen = await first();
    expect(seen).toMatchObject({ status: 'gone', stopped: null });
    expect(Date.parse(seen.gone)).toBeGreaterThanOrEqual(Date.parse(seen.started));
  });
  test('own limits: saved, checked, and enforced on new pods', async () => {
    const { env, req, page } = await setup();
    const bad = await (await page('POST', '/console/limits', { podsPerDay: '0', maxCpu: '2', maxRam: '4', lifetimeMin: '30' })).text();
    expect(bad).toContain('podsPerDay must be');
    const ok = await (await page('POST', '/console/limits', { podsPerDay: '1', maxCpu: '2', maxRam: '4', lifetimeMin: '30' })).text();
    expect(ok).toContain('Saved');
    expect((await req('POST', '/v1/pods', { cpu: 4, ram: 4 })).status).toBe(400);
    const sizes = [];
    const original = providers.mid.create;
    providers.mid.create = async (key, size) => (sizes.push(size), { id: 'one' });
    try {
      expect((await req('POST', '/v1/pods', { cpu: 2, ram: 4 })).status).toBe(201);
      expect(sizes[0].ttl).toBe(1800);
      const capped = await req('POST', '/v1/pods', { cpu: 2, ram: 4 });
      expect(capped.status).toBe(429);
    } finally {
      providers.mid.create = original;
    }
  });
});

test('with waitUntil, the usage log is written after the answer and still lands', async () => {
  const { env, key } = await setup();
  const later = [];
  const r = await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'X-mid-Key': 'm' }, body: '{}' }), env, { providers, waitUntil: (p) => later.push(p) });
  expect(r.status).toBe(201);
  expect(later).toHaveLength(1);
  await Promise.all(later);
  expect(env.DB.raw.query("SELECT kind, status FROM fleet_calls").all()).toEqual([{ kind: 'start', status: 201 }]);
});

describe('connect button for the browser extension', () => {
  test('the Providers page carries the extension hand-off, same-origin only, and the paste form stays', async () => {
    const base = await setup();
    base.env.PROVIDER_KEYS_SECRET = 'x'.repeat(40);
    const html = await (await base.page('GET', '/console?section=providers')).text();
    expect(html).toContain('data-ext="mid"');
    expect(html).toContain('flisk-connect:request');
    expect(html).toContain('e.origin!==location.origin');
    expect(html).toContain('name="f_key"');
  });
});

describe('connect a provider once', () => {
  const SECRET = 'x'.repeat(40);
  async function connectedSetup() {
    const base = await setup();
    base.env.PROVIDER_KEYS_SECRET = SECRET;
    return base;
  }
  test('the key is stored encrypted, shows only its last 4 characters, and pod calls use it', async () => {
    const { env, key, page } = await connectedSetup();
    const used = [];
    const original = providers.mid.create;
    providers.mid.create = async (k) => (used.push(k), { id: 'one' });
    try {
      const r = await (await page('POST', '/console/providers/mid/connect', { key: 'mid-secret-key-1234' })).text();
      expect(r).toContain('mid connected');
      expect(r).toContain('key ending 1234');
      expect(dump(env)).not.toContain('mid-secret-key-1234');
      const call = await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: '{"provider":"mid"}' }), env, { providers });
      expect(call.status).toBe(201);
      expect(used).toEqual(['mid-secret-key-1234']);
      await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'X-mid-Key': 'from-header' }, body: '{"provider":"mid"}' }), env, { providers });
      expect(used[1]).toBe('from-header');
    } finally {
      providers.mid.create = original;
    }
  });
  test('disconnect deletes the key', async () => {
    const { env, key, page } = await connectedSetup();
    await page('POST', '/console/providers/mid/connect', { key: 'mid-secret-key-1234' });
    expect(await (await page('POST', '/console/providers/mid/disconnect')).text()).toContain('mid disconnected');
    expect(env.DB.raw.query('SELECT COUNT(*) AS c FROM fleet_provider_keys').get().c).toBe(0);
    const call = await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: '{"provider":"mid"}' }), env, { providers });
    expect(call.status).toBe(400);
  });
  test('a key that does not look like one is refused; no secret means no connect', async () => {
    const { page } = await connectedSetup();
    expect(await (await page('POST', '/console/providers/mid/connect', { key: 'a b' })).text()).toContain('does not look like an API key');
    const plain = await setup();
    expect(await (await plain.page('POST', '/console/providers/mid/connect', { key: 'mid-secret-key-1234' })).text()).toContain('not set up');
    expect(await (await plain.page('GET', '/console?section=providers')).text()).not.toContain('class="conn"');
  });
  test('a key sealed with another secret is skipped, not crashed on', async () => {
    const { env, key, page } = await connectedSetup();
    await page('POST', '/console/providers/mid/connect', { key: 'mid-secret-key-1234' });
    env.PROVIDER_KEYS_SECRET = 'y'.repeat(40);
    const call = await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: '{"provider":"mid"}' }), env, { providers });
    expect(call.status).toBe(400);
  });
  test('try a pod picks a connected provider first, not the demo', async () => {
    const { env, page } = await connectedSetup();
    await page('POST', '/console/providers/mid/connect', { key: 'mid-secret-key-1234' });
    const html = await (await page('GET', '/console?section=try')).text();
    expect(html).toContain('const C=["mid"]');
    expect(html).toContain("$('prov').value=C[0]");
  });
  test('provider picker: default saved, shown, preselected in Try, and refused for an unconnected provider', async () => {
    const { env, page } = await connectedSetup();
    let html = await (await page('GET', '/console?section=providers')).text();
    expect(html).toContain('the cheapest provider you have connected');
    expect(await (await page('POST', '/console/default', { provider: 'mid' })).text()).toContain('Pick Demo or a provider you have connected');
    expect(env.DB.raw.query('SELECT COUNT(*) AS c FROM fleet_prefs').get().c).toBe(0);
    await page('POST', '/console/providers/mid/connect', { key: 'mid-secret-key-1234' });
    html = await (await page('POST', '/console/default', { provider: 'mid' })).text();
    expect(html).toContain('Your pods now start on');
    expect(html).toMatch(/id="prov-now">mid</);
    expect(env.DB.raw.query('SELECT default_provider AS d FROM fleet_prefs').get().d).toBe('mid');
    const t = await (await page('GET', '/console?section=try')).text();
    expect(t).toMatch(/<option value="mid" selected>/);
    // POST /v1/pods without provider/order honors the saved default over a cheaper connected provider (#185)
    await page('POST', '/console/providers/cheap/connect', { key: 'cheap-secret-key-1234' });
    const k = await (await page('POST', '/console/keys', { name: 'def-test' })).text();
    const token = /fleet_[A-Za-z0-9_-]+/.exec(k)[0];
    const started = await handle(new Request(`${ORIGIN}/v1/pods`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ cpu: 1, ram: 1 }),
    }), env, { providers });
    expect(started.status).toBe(201);
    expect((await started.json()).provider).toBe('mid');
  });
  test('try a pod uses the connected key when none is pasted', async () => {
    const { env, page } = await connectedSetup();
    await page('POST', '/console/providers/mid/connect', { key: 'mid-secret-key-1234' });
    const cookie = (await makeSession(env, 'octo')).split(';')[0];
    const r = await handle(new Request(`${ORIGIN}/console/try`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ provider: 'mid', command: 'echo hi' }) }), env, { providers });
    expect(r.status).toBe(200);
  });
});

describe('try a pod', () => {
  test('starts, runs, stops, times each step, and keeps no key', async () => {
    const { env, page } = await setup();
    const r = await handle(
      new Request(`${ORIGIN}/console/try`, {
        method: 'POST',
        headers: { cookie: (await makeSession(env, 'octo')).split(';')[0], origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'mid', key: 'my-provider-key', command: 'echo hi' }),
      }),
      env,
      { providers },
    );
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d).toMatchObject({ pod: 'pod_mid_one', provider: 'mid', stdout: 'echo hi\n', exitCode: 0, stopError: null });
    for (const k of ['createMs', 'runMs', 'stopMs', 'totalMs']) expect(typeof d[k]).toBe('number');
    expect(dump(env)).not.toContain('my-provider-key');
    expect(podsOf(env, 'octo')[0].stopped).toBeTruthy();
    expect(await (await page('GET', '/console?section=try')).text()).toContain('Start pod');
  });
  test('needs a key, a known provider and our own origin', async () => {
    const { env } = await setup();
    const cookie = (await makeSession(env, 'octo')).split(';')[0];
    const post = (body, origin = ORIGIN) =>
      handle(new Request(`${ORIGIN}/console/try`, { method: 'POST', headers: { cookie, origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { providers });
    expect((await post({ provider: 'mid' })).status).toBe(400);
    expect((await post({ provider: 'zzz', key: 'k' })).status).toBe(400);
    expect((await post({ provider: 'mid', key: 'k' }, 'https://evil.test')).status).toBe(403);
    const down = await post({ provider: 'cheap', key: 'k' });
    expect(down.status).toBe(502);
    expect((await down.json()).failed[0].provider).toBe('cheap');
  });
});

describe('MCP', () => {
  test('lists the tools and creates a pod', async () => {
    const { req } = await setup();
    const list = await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json();
    expect(list.result.tools.map((t) => t.name)).toEqual(['pod_create', 'pod_run', 'pod_write_file', 'pod_read_file', 'pod_list', 'pod_stop', 'provider_add']);
    const call = await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'pod_create', arguments: {} } })).json();
    expect(call.result.isError).toBe(false);
    expect(JSON.parse(call.result.content[0].text).provider).toBe('mid');
    const bad = await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pod_run', arguments: { id: 'x', command: 'ls' } } })).json();
    expect(bad.result.isError).toBe(true);
  });
  test('tools/list marks read-only and destructive tools', async () => {
    const { req } = await setup();
    const list = await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).json();
    const by = Object.fromEntries(list.result.tools.map((t) => [t.name, t.annotations]));
    expect(by.pod_list.readOnlyHint).toBe(true);
    expect(by.pod_read_file.readOnlyHint).toBe(true);
    expect(by.pod_stop.destructiveHint).toBe(true);
    expect(by.pod_create.openWorldHint).toBe(true);
    expect(by.pod_run.openWorldHint).toBe(true);
    for (const n of ['pod_create', 'pod_run', 'pod_write_file', 'pod_stop']) expect(by[n].readOnlyHint).toBe(false);
  });
  test('a read-only key sees only the read tools and gets an error from pod_run', async () => {
    const { env, req } = await setup();
    const ro = (await createKey(env, 'octo', 'monitor', 'read')).key;
    const as = { authorization: `Bearer ${ro}` };
    const list = await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, as)).json();
    expect(list.result.tools.map((t) => t.name)).toEqual(['pod_read_file', 'pod_list', 'provider_add']);
    for (const name of ['pod_run', 'pod_create', 'pod_write_file', 'pod_stop']) {
      const r = await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: { id: 'pod_mid_x', command: 'ls', path: '/a', content: 'x' } } }, as)).json();
      expect(r.error.message).toContain('read-only');
    }
    const ok = await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pod_list', arguments: {} } }, as)).json();
    expect(ok.result.isError).toBe(false);
  });
  test("another login cannot run, read, write, expose or stop a pod it does not own", async () => {
    const { env, req } = await setup();
    const pod = await (await req('POST', '/v1/pods', {})).json();
    const other = (await createKey(env, 'mallory', 'x')).key;
    const as = { authorization: `Bearer ${other}` };
    const gone = (r) => expect(r.status).toBe(404);
    gone(await req('POST', `/v1/pods/${pod.id}/run`, { command: 'id' }, as));
    gone(await req('GET', `/v1/pods/${pod.id}/files?path=/etc/passwd`, undefined, as));
    gone(await req('PUT', `/v1/pods/${pod.id}/files`, { path: '/a', content: 'x' }, as));
    gone(await req('POST', `/v1/pods/${pod.id}/public`, { port: 3000 }, as));
    gone(await req('DELETE', `/v1/pods/${pod.id}`, undefined, as));
    expect((await req('POST', `/v1/pods/${pod.id}/run`, { command: 'id' })).status).toBe(200);
  });
  test('the MCP tools refuse a pod another login owns, and still work for the owner', async () => {
    const { env, req } = await setup();
    const pod = await (await req('POST', '/v1/pods', {})).json();
    const as = { authorization: `Bearer ${(await createKey(env, 'mallory', 'x')).key}` };
    const call = async (name, args, h) => (await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { id: pod.id, ...args } } }, h)).json()).result;
    for (const [name, args] of [['pod_run', { command: 'id' }], ['pod_read_file', { path: '/a' }], ['pod_write_file', { path: '/a', content: 'x' }], ['pod_stop', {}]]) {
      const r = await call(name, args, as);
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toContain('no such pod');
    }
    expect((await call('pod_run', { command: 'id' })).isError).toBe(false);
    expect((await call('pod_stop', {})).isError).toBe(false);
  });
  test('the owner can stop a pod twice and a pod id that was never recorded is 404', async () => {
    const { req } = await setup();
    const pod = await (await req('POST', '/v1/pods', {})).json();
    expect((await req('DELETE', `/v1/pods/${pod.id}`)).status).toBe(200);
    expect((await req('DELETE', `/v1/pods/${pod.id}`)).status).toBe(200);
    expect((await req('POST', '/v1/pods/pod_mid_never/run', { command: 'ls' })).status).toBe(404);
  });
  test('a read-only key is refused on the write routes of the HTTP API but can list pods', async () => {
    const { env, req } = await setup();
    const ro = (await createKey(env, 'octo', 'monitor', 'read')).key;
    const as = { authorization: `Bearer ${ro}` };
    expect((await req('GET', '/v1/pods', undefined, as)).status).toBe(200);
    expect((await req('POST', '/v1/pods', {}, as)).status).toBe(403);
    expect((await req('POST', '/v1/pods/pod_mid_x/run', { command: 'ls' }, as)).status).toBe(403);
    expect((await req('PUT', '/v1/pods/pod_mid_x/files', { path: '/a', content: 'x' }, as)).status).toBe(403);
    expect((await req('POST', '/v1/pods/pod_mid_x/public', { port: 3000 }, as)).status).toBe(403);
    expect((await req('DELETE', '/v1/pods/pod_mid_x', undefined, as)).status).toBe(403);
    expect((await req('POST', '/v1/pods', {})).status).toBe(201);
  });
  test('the cabinet makes a read-only key', async () => {
    const { env, page } = await setup();
    await page('POST', '/console/keys', { name: 'monitor', scope: 'read' });
    expect(env.DB.raw.query("SELECT scope FROM fleet_keys WHERE name = 'monitor'").get().scope).toBe('read');
  });
  test('initialize and notification', async () => {
    const { req } = await setup();
    const init = await (await req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })).json();
    expect(init.result.serverInfo.name).toBe('fleet');
    expect((await req('POST', '/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
  });
});

describe('pod history', () => {
  test('a command shows in the API and the cabinet with its exit code, and a file shows its path', async () => {
    const { req, page } = await setup();
    const pod = await (await req('POST', '/v1/pods', {})).json();
    const long = `echo ${'x'.repeat(300)}`;
    expect((await req('POST', `/v1/pods/${pod.id}/run`, { command: 'ls -la /srv', env: { TOKEN: 'sekret' } })).status).toBe(200);
    await req('POST', `/v1/pods/${pod.id}/run`, { command: long });
    await req('PUT', `/v1/pods/${pod.id}/files`, { path: '/srv/a.txt', content: 'hi' });
    const h = await (await req('GET', `/v1/pods/${pod.id}/history`)).json();
    expect(h.history.map((c) => c.tool)).toEqual(['write', 'run', 'run', 'start']);
    expect(h.history.find((c) => c.detail === 'ls -la /srv')).toMatchObject({ tool: 'run', exitCode: 0, status: 200 });
    expect(h.history.find((c) => c.tool === 'run' && c.detail.startsWith('echo x')).detail).toHaveLength(200);
    expect(h.history.find((c) => c.tool === 'write').detail).toBe('/srv/a.txt');
    expect(JSON.stringify(h)).not.toContain('sekret');
    const ref = pod.id.split('~')[0];
    const html = await (await page('GET', `/console?section=pods&pod=${encodeURIComponent(ref)}`)).text();
    expect(html).toContain('ls -la /srv');
    expect(html).toContain('Pod history');
  });
  test('the usage log still works on a database made before detail existed', async () => {
    const { env, req } = await setup();
    env.DB.raw.exec('DROP INDEX fleet_calls_login_ref; ALTER TABLE fleet_calls DROP COLUMN detail; ALTER TABLE fleet_calls DROP COLUMN exit_code;');
    const pod = await (await req('POST', '/v1/pods', {})).json();
    await req('POST', `/v1/pods/${pod.id}/run`, { command: 'ls' });
    expect(env.DB.raw.query("SELECT COUNT(*) AS c FROM fleet_calls WHERE kind = 'run'").get().c).toBe(1);
  });
  test('another account sees nothing of this pod', async () => {
    const { env, req } = await setup();
    const pod = await (await req('POST', '/v1/pods', {})).json();
    await req('POST', `/v1/pods/${pod.id}/run`, { command: 'whoami' });
    const other = (await createKey(env, 'someone', 'x')).key;
    const h = await (await req('GET', `/v1/pods/${pod.id}/history`, undefined, { authorization: `Bearer ${other}` })).json();
    expect(h.history).toEqual([]);
  });
});

test('every inline page script parses', async () => {
  const { page } = await setup();
  for (const section of ['start', 'overview', 'pods', 'activity', 'usage', 'keys', 'try', 'providers', 'limits', 'docs']) {
    const html = await (await page('GET', `/console?section=${section}`)).text();
    for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) expect(() => new Function(m[1])).not.toThrow();
  }
});

const { PROVIDERS: ALL_PROVIDERS } = await import('../src/providers/index.js');

describe('provider status', () => {
  // Both come from each provider's own file: `working: 'YYYY-MM-DD'` (set only after scripts/real-check.mjs passed) and `blocked: { kind, note }`.
  const WORKING = Object.fromEntries(Object.entries(ALL_PROVIDERS).filter(([, p]) => p.working).map(([k, p]) => [k, p.working]));
  const BLOCKED = Object.fromEntries(Object.entries(ALL_PROVIDERS).filter(([, p]) => p.blocked).map(([k, p]) => [k, p.blocked.kind]));
  const LABEL = { down: 'Provider down', card: 'Needs a card', invite: 'Invite only' };
  test('every provider is working, blocked (with the reason) or untested, on the home page, the API and the cabinet', async () => {
    const { PROVIDERS } = await import('../src/providers/index.js');
    const { priceTable } = await import('../src/route.js');
    const table = priceTable(PROVIDERS);
    for (const p of table) {
      if (WORKING[p.provider]) expect(p).toMatchObject({ status: 'working', stateLabel: 'Working', tested: WORKING[p.provider] });
      else if (BLOCKED[p.provider]) {
        expect(p).toMatchObject({ status: 'blocked', stateLabel: LABEL[BLOCKED[p.provider]] });
        expect(p.blocker.length).toBeGreaterThan(20);
      } else expect(p).toMatchObject({ status: 'untested', stateLabel: 'Untested' });
      if (!WORKING[p.provider]) expect(p.help).toMatch(/^https:\/\/github\.com\/flisk-sh\/fleet\/issues\/\d+$/);
    }
    const n = { working: Object.keys(WORKING).length, blocked: Object.keys(BLOCKED).length };
    n.untested = table.length - n.working - n.blocked;
    const home = await (await handle(new Request(`${ORIGIN}/`), {}, { providers: PROVIDERS })).text();
    expect(home).toContain(`${n.working} working · ${n.untested} untested · ${n.blocked} blocked`);
    expect(home).not.toMatch(/coming soon/i);
    // the list of providers holds each one once, in the group of its state, and a blocked one says why
    const list = home.slice(home.indexOf('<div class="dir">'), home.indexOf('<section id="race">'));
    for (const k of ['working', 'untested', 'blocked']) {
      const group = list.slice(list.indexOf(`<div class="${k}">`)).split('</ul>')[0];
      expect(group.match(/<li /g)).toHaveLength(n[k]);
      for (const p of table.filter((x) => x.status === k)) expect(group).toContain(`<b>${p.label}</b>`);
    }
    expect(list.match(/class="st blocked"/g)).toHaveLength(n.blocked);
    // the example route only ever shows a working provider starting the pod
    const winner = home.match(/class="pod ok"[^>]*>[^]*?<b>([^<]*)<\/b>/)[1];
    expect(Object.keys(WORKING).map((k) => PROVIDERS[k].label)).toContain(winner);
    const cab = await (await handle(new Request(`${ORIGIN}/console?section=providers`, { headers: { cookie: (await makeSession({ SESSION_SECRET: 's3cret', PUBLIC_ORIGIN: ORIGIN }, 'octo')).split(';')[0] } }), { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret', PROVIDER_KEYS_SECRET: 'x'.repeat(40) }, { providers: PROVIDERS })).text();
    expect(cab).not.toMatch(/coming soon/i);
    expect(cab).toContain('Working now');
    const card = (label) => cab.slice(cab.indexOf(`<b>${label}</b>`), cab.indexOf('</article>', cab.indexOf(`<b>${label}</b>`)));
    expect(card('Hopx')).toContain('error 526');
    expect(card('Hopx')).toContain('Provider down');
    expect(card('Runloop')).toContain('Invite only');
    expect(card('LangSmith Sandboxes')).toContain('waits for a test on a real account');
    expect(card('Morph')).toContain('Needs a card');
    // Blaxel asks for its two parts, Vercel for three, a plain provider for one key
    expect(card('Blaxel').match(/name="f_/g)).toHaveLength(2);
    expect(card('Blaxel')).toContain('name="f_workspace"');
    expect(card('Vercel').match(/name="f_/g)).toHaveLength(3);
    expect(card('Hopx').match(/name="f_/g)).toHaveLength(1);
  });
  test('connecting Blaxel in the cabinet joins workspace and key into one saved credential', async () => {
    const { PROVIDERS } = await import('../src/providers/index.js');
    const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret', PROVIDER_KEYS_SECRET: 'x'.repeat(40) };
    const cookie = (await makeSession(env, 'octo')).split(';')[0];
    const post = (path, form) => handle(new Request(`${ORIGIN}${path}`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() }), env, { providers: PROVIDERS });
    expect(await (await post('/console/providers/blaxel/connect', { f_workspace: '', f_key: 'bl_abcdefgh' })).text()).toContain('Workspace is required');
    expect(await (await post('/console/providers/blaxel/connect', { f_workspace: 'my-ws', f_key: 'bl_abcdefgh' })).text()).toContain('Blaxel connected');
    const { connectedKeys } = await import('../src/store.js');
    expect((await connectedKeys(env, 'octo')).blaxel).toBe('my-ws:bl_abcdefgh');
    // the old single-input form field still works for providers with one key
    expect(await (await post('/console/providers/hopx/connect', { key: 'hopx_abcdefgh' })).text()).toContain('Hopx connected');
  });
});

describe('search and link previews', () => {
  const get = (path, headers = {}) => handle(new Request(`${ORIGIN}${path}`, { headers }), {}, { providers });
  const PUBLIC = ['/', '/docs', '/pricing', '/podlytics'];

  test('every public page has icons, a canonical URL, Open Graph and Twitter tags and one description', async () => {
    for (const path of PUBLIC) {
      const html = await (await get(path)).text();
      const url = `https://fleet.flisk.si${path}`;
      expect(html, path).toContain(`<link rel="canonical" href="${url}">`);
      expect(html, path).toContain('<link rel="icon" href="/favicon.ico"');
      expect(html, path).toContain('<link rel="icon" href="/icon.svg" type="image/svg+xml">');
      expect(html, path).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
      expect(html, path).toContain('<meta property="og:image" content="https://fleet.flisk.si/og.png">');
      expect(html, path).toContain('<meta name="twitter:card" content="summary_large_image">');
      expect(html.match(/<meta name="description"/g), path).toHaveLength(1);
      expect(html.match(/<title>/g), path).toHaveLength(1);
      expect(html, path).not.toContain('noindex');
    }
  });
  test('the home page says what fleet is in JSON-LD, valid JSON', async () => {
    const html = await (await get('/')).text();
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)[1]);
    expect(ld).toMatchObject({ '@type': 'SoftwareApplication', name: 'fleet', isAccessibleForFree: true, license: 'https://opensource.org/licenses/MIT' });
  });
  test('the error page and the cabinet are kept out of search but still get the icon', async () => {
    const nf = await (await get('/nothing-here')).text();
    expect(nf).toContain('noindex');
    expect(nf).toContain('/icon.svg');
    const env = { DB: db(), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
    const cookie = (await makeSession(env, 'octo')).split(';')[0];
    const cab = await (await handle(new Request(`${ORIGIN}/console`, { headers: { cookie } }), env, { providers })).text();
    expect(cab).toContain('noindex');
    expect(cab).toContain('/apple-touch-icon.png');
  });
  test('sitemap lists the public pages, robots.txt allows them and names the sitemap', async () => {
    const sm = await get('/sitemap.xml');
    expect(sm.headers.get('content-type')).toContain('xml');
    const xml = await sm.text();
    for (const path of PUBLIC) expect(xml).toContain(`<loc>https://fleet.flisk.si${path}</loc>`);
    expect(xml).not.toContain('/console');
    const robots = await (await get('/robots.txt')).text();
    expect(robots).toContain('Sitemap: https://fleet.flisk.si/sitemap.xml');
    for (const a of ['Allow: /$', 'Allow: /docs', 'Allow: /pricing', 'Allow: /og.png', 'Allow: /favicon.ico', 'Disallow: /\n']) expect(robots).toContain(a);
  });
  test('llms.txt is a plain-text map of the site', async () => {
    const r = await get('/llms.txt');
    expect(r.headers.get('content-type')).toContain('text/plain');
    const t = await r.text();
    expect(t).toMatch(/^# fleet\n\n> /);
    for (const l of ['/docs', '/SKILL.md', '/pricing']) expect(t).toContain(`https://fleet.flisk.si${l}`);
  });
  test('the icons and the preview image are real images of the right kind and size', async () => {
    const png = async (path) => new Uint8Array(await (await get(path)).arrayBuffer());
    const dims = (b) => [new DataView(b.buffer).getUint32(16), new DataView(b.buffer).getUint32(20)];
    const og = await png('/og.png');
    expect([...og.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(dims(og)).toEqual([1200, 630]);
    expect(dims(await png('/apple-touch-icon.png'))).toEqual([180, 180]);
    expect(dims(await png('/icon-512.png'))).toEqual([512, 512]);
    const ico = await png('/favicon.ico');
    expect([...ico.slice(0, 4)]).toEqual([0, 0, 1, 0]); // an ICO
    expect(ico[4]).toBeGreaterThanOrEqual(1); // holding at least one image
    const svg = await (await get('/icon.svg')).text();
    expect(svg).toContain('<svg');
    for (const [p, type] of [['/og.png', 'image/png'], ['/favicon.ico', 'image/x-icon'], ['/icon.svg', 'image/svg+xml']]) expect((await get(p)).headers.get('content-type')).toBe(type);
  });
});

describe('price table order', () => {
  test('providers nobody can start yet come last, so the first entry is usable', async () => {
    const { priceTable } = await import('../src/route.js');
    const { PROVIDERS: P } = await import('../src/providers/index.js');
    const table = priceTable(P);
    const firstBlocked = table.findIndex((r) => r.status === 'blocked');
    expect(firstBlocked).toBeGreaterThan(0);
    expect(table.slice(firstBlocked).every((r) => r.status === 'blocked')).toBe(true);
    expect(table[0].status).not.toBe('blocked');
    expect(table.find((r) => r.provider === 'e2b')).toMatchObject({ cpu: 2, ram: 0.5, smaller: true, pricePerHour: 0.109 });
    const usable = table.slice(0, firstBlocked).filter((r) => !r.smaller).map((r) => r.pricePerHour);
    expect(usable).toEqual([...usable].sort((a, b) => a - b));
  });
});

describe('public price list and browsers', () => {
  test('GET /v1/prices allows any origin, and the preflight answers 204 without a key', async () => {
    const get = await handle(new Request('https://fleet.test/v1/prices'), {});
    expect(get.status).toBe(200);
    expect(get.headers.get('access-control-allow-origin')).toBe('*');
    const pre = await handle(new Request('https://fleet.test/v1/prices', { method: 'OPTIONS', headers: { origin: 'https://example.com', 'access-control-request-method': 'GET' } }), {});
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-methods')).toContain('GET');
  });
  test('the keyed API still has no CORS header', async () => {
    const res = await handle(new Request('https://fleet.test/v1/pods'), {});
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('the public demo page is findable', () => {
  test('robots, sitemap and llms.txt list /demo, and the page has canonical and og:image', async () => {
    const robots = await (await handle(new Request('https://fleet.test/robots.txt'), {})).text();
    expect(robots).toContain('Allow: /demo');
    const map = await (await handle(new Request('https://fleet.test/sitemap.xml'), {})).text();
    expect(map).toContain('https://fleet.flisk.si/demo');
    const llms = await (await handle(new Request('https://fleet.test/llms.txt'), {})).text();
    expect(llms).toContain('/demo');
    const page = await (await handle(new Request('https://fleet.test/demo'), {})).text();
    expect(page).toContain('rel="canonical"');
    expect(page).toContain('og:image');
  });
});
