import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { fillLater, fillPeople, noteLogin } from '../src/people.js';
import { makeSession, readSession } from '../src/session.js';
import { createKey } from '../src/store.js';
import { fakeD1 } from './d1.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const ORIGIN = 'https://fleet.flisk.si';
const newEnv = () => ({ DB: fakeD1(read('schema.sql')), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret', GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' });
const rows = (env) => env.DB.raw.query('SELECT login, github_id, checked FROM fleet_people ORDER BY login').all();
const oldKey = (env, login, created = '2024-05-01T00:00:00.000Z') =>
  env.DB.raw.query('INSERT INTO fleet_keys (hash, id, login, name, created) VALUES (?, ?, ?, ?, ?)').run(`h-${login}`, 'i', login, 'n', created);
const OLD = '2015-01-01T00:00:00Z';
const YOUNG = '2025-01-01T00:00:00Z';

async function signIn(env, user) {
  const fetchImpl = async (url) => Response.json(url.includes('access_token') ? { access_token: 't' } : user);
  return handle(new Request(`${ORIGIN}/auth/callback?code=c&state=s`, { headers: { cookie: 'fleet_state=s' } }), env, { fetchImpl });
}
const sessionOf = (env, res) => readSession(env, new Request(ORIGIN, { headers: { cookie: res.headers.getSetCookie().find((c) => c.startsWith('fleet_sess=')).split(';')[0] } }));
const console_ = async (env, cookie) => handle(new Request(`${ORIGIN}/console?section=keys`, { headers: { cookie: cookie.split(';')[0] } }), env);

describe('GitHub id at sign-in', () => {
  test('a new person gets a row, and the session keeps the id', async () => {
    const env = newEnv();
    const res = await signIn(env, { login: 'octo', id: 7, created_at: OLD });
    expect(res.status).toBe(303);
    expect((await sessionOf(env, res)).id).toBe(7);
    expect(rows(env)).toMatchObject([{ login: 'octo', github_id: 7 }]);
  });

  test('an empty id is filled from the sign-in, and a stored one is never replaced', async () => {
    const env = newEnv();
    oldKey(env, 'octo');
    await noteLogin(env, 'octo');
    await signIn(env, { login: 'octo', id: 7, created_at: OLD });
    expect(rows(env)[0].github_id).toBe(7);
    await signIn(env, { login: 'octo', id: 8, created_at: OLD });
    expect(rows(env)[0].github_id).toBe(7);
  });

  test('another account with the stored name is refused; the old API key keeps working', async () => {
    const env = newEnv();
    await signIn(env, { login: 'octo', id: 7, created_at: OLD });
    const { key } = await createKey(env, 'octo', 'agent');
    const res = await signIn(env, { login: 'octo', id: 8, created_at: YOUNG });
    expect(res.status).toBe(403);
    expect(res.headers.getSetCookie().join()).not.toContain('fleet_sess=');
    const api = await handle(new Request(`${ORIGIN}/v1/pods`, { headers: { authorization: `Bearer ${key}` } }), env);
    expect(api.status).toBe(200);
  });

  test('a session of another account does not open the console', async () => {
    const env = newEnv();
    await signIn(env, { login: 'octo', id: 7, created_at: OLD });
    const other = await console_(env, await makeSession(env, 'octo', Date.now(), 8));
    expect(other.status).toBe(403);
    expect(other.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await console_(env, await makeSession(env, 'octo', Date.now(), 7))).status).toBe(200);
  });

  test('an account younger than the rows leaves the id empty, and works as before', async () => {
    const env = newEnv();
    oldKey(env, 'octo');
    const res = await signIn(env, { login: 'octo', id: 8, created_at: YOUNG });
    expect(res.status).toBe(303);
    expect(rows(env)[0].github_id).toBeNull();
    expect((await console_(env, res.headers.getSetCookie()[0])).status).toBe(200);
  });

  test('a session from before the change still works', async () => {
    const env = newEnv();
    await signIn(env, { login: 'octo', id: 7, created_at: OLD });
    expect((await console_(env, await makeSession(env, 'octo'))).status).toBe(200);
  });
});

describe('filling ids for old rows', () => {
  const github = (users, seen = []) => async (url, init) => {
    seen.push({ url, init });
    const u = users[decodeURIComponent(url.split('/users/')[1])];
    return u ? (u.status ? new Response('', { status: u.status }) : Response.json(u)) : new Response('', { status: 404 });
  };

  test('stores the id, leaves a reused or unknown name empty, and asks once', async () => {
    const env = newEnv();
    for (const l of ['kept', 'reused', 'gone']) {
      oldKey(env, l);
      await noteLogin(env, l);
    }
    const logged = [];
    const log = console.log;
    console.log = (line) => logged.push(line);
    const seen = [];
    const fetchImpl = github({ kept: { id: 1, created_at: OLD }, reused: { id: 2, created_at: YOUNG } }, seen);
    try {
      await fillPeople(env, fetchImpl);
      await fillPeople(env, fetchImpl);
    } finally {
      console.log = log;
    }
    expect(rows(env).map((r) => [r.login, r.github_id, Boolean(r.checked)])).toEqual([['gone', null, true], ['kept', 1, true], ['reused', null, true]]);
    expect(seen.length).toBe(3);
    expect(seen[0].init.headers.authorization).toStartWith('Basic ');
    expect(logged.join()).toContain('name_reused');
    expect(logged).toEqual(['{"event":"people","result":"name_reused"}']);
  });

  test('takes five at a time and stops, to retry, when GitHub refuses', async () => {
    const env = newEnv();
    const users = {};
    for (let i = 0; i < 7; i++) {
      await noteLogin(env, `u${i}`);
      users[`u${i}`] = { id: i + 1, created_at: OLD };
    }
    await fillPeople(env, github(users));
    expect(rows(env).filter((r) => r.github_id).length).toBe(5);
    await fillPeople(env, github({ u5: { status: 403 }, u6: { status: 403 } }));
    expect(rows(env).filter((r) => !r.checked).length).toBe(2);
  });

  test('runs behind a request at most once in ten minutes', async () => {
    const env = newEnv();
    const jobs = [];
    fillLater(env, (p) => jobs.push(p), github({}), 1_000_000);
    fillLater(env, (p) => jobs.push(p), github({}), 1_000_001);
    fillLater(env, (p) => jobs.push(p), github({}), 1_600_001);
    await Promise.all(jobs);
    expect(jobs.length).toBe(2);
  });

  test('the migration lists every login that already has rows', () => {
    const env = newEnv();
    oldKey(env, 'octo');
    env.DB.raw.exec("INSERT INTO fleet_prefs (login, default_provider, updated) VALUES ('other', 'demo', '2024-01-01')");
    const sql = read('migrations/0001_fleet_people.sql');
    env.DB.raw.exec(sql);
    env.DB.raw.exec(sql);
    expect(rows(env).map((r) => r.login)).toEqual(['octo', 'other']);
  });
});
