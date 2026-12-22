import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { makeSession } from './session.js';
import { createKey } from '../src/store.js';
import { fakeD1 } from './d1.js';

const ORIGIN = 'https://fleet.test';
const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');

const providers = {
  mid: {
    label: 'mid',
    keyHeader: 'X-mid-Key',
    price: () => 0.05,
    create: async () => ({ id: 'one' }),
    run: async (_key, _id, command) => {
      if (command.includes('; base64 < ')) return { stdout: 'cHJpbnQoNDIpCg==', stderr: '', exitCode: 0 };
      return { stdout: `${command}\n`, stderr: '', exitCode: 0 };
    },
    stop: async () => {},
  },
};

async function setup() {
  const env = { DB: fakeD1(SCHEMA), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
  const full = (await createKey(env, 'octo', 'full')).key;
  const ro = (await createKey(env, 'octo', 'monitor', 'read')).key;
  const req = (method, path, body, token = full) =>
    handle(
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, 'X-mid-Key': 'm' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
      { providers },
    );
  return { env, ro, req };
}

describe('read-only fleet key pod history access', () => {
  test('read-only key gets 200 on GET /v1/pods/:id/history and GET files/pods, and 403 on changing routes', async () => {
    const { env, ro, req } = await setup();
    const pod = await (await req('POST', '/v1/pods', {})).json();
    expect((await req('POST', `/v1/pods/${pod.id}/run`, { command: 'npm test' })).status).toBe(200);

    const fullHist = await req('GET', `/v1/pods/${pod.id}/history`);
    expect(fullHist.status).toBe(200);
    const fullData = await fullHist.json();

    const roHist = await req('GET', `/v1/pods/${pod.id}/history`, undefined, ro);
    expect(roHist.status).toBe(200);
    expect(await roHist.json()).toEqual(fullData);
    expect(fullData.history.map((h) => h.tool).sort()).toEqual(['run', 'start']);

    expect((await req('GET', '/v1/pods', undefined, ro)).status).toBe(200);
    expect((await req('GET', `/v1/pods/${pod.id}/files?path=app/main.py`, undefined, ro)).status).toBe(200);

    for (const [method, path, body] of [
      ['POST', '/v1/pods', {}],
      ['POST', `/v1/pods/${pod.id}/run`, { command: 'ls' }],
      ['PUT', `/v1/pods/${pod.id}/files`, { path: 'a.txt', content: 'x' }],
      ['POST', `/v1/pods/${pod.id}/public`, { port: 3000 }],
      ['DELETE', `/v1/pods/${pod.id}`, undefined],
    ]) {
      const denied = await req(method, path, body, ro);
      expect(denied.status).toBe(403);
      const err = await denied.json();
      expect(err.error).toContain('read history');
    }

    // Full key and read-only key for another account see empty history, not 404 or octo's history.
    const otherFull = (await createKey(env, 'mallory', 'other')).key;
    const otherRo = (await createKey(env, 'mallory', 'other-ro', 'read')).key;
    for (const key of [otherFull, otherRo]) {
      const res = await req('GET', `/v1/pods/${pod.id}/history`, undefined, key);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ id: pod.id, history: [] });
    }
  });

  test('cabinet key form and README match the read-only history rule', async () => {
    const { env } = await setup();
    const cookie = (await makeSession(env, 'octo')).split(';')[0];
    const html = await (await handle(new Request(`${ORIGIN}/console?section=keys`, { headers: { cookie } }), env, { providers })).text();
    expect(html).toContain('Read-only (list pods, read files and history)');

    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const roLine = readme.split('\n').find((l) => l.includes('**Read-only**'));
    expect(roLine).toContain('history');
  });
});
