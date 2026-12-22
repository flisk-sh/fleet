// Connecting a provider: the pasted key is tested with the provider's read call before it is saved, and never sent back.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';
import { checkKey } from '../src/key-check.js';
import { PROVIDERS } from '../src/providers/index.js';
import { fakeD1 } from './d1.js';
import { makeSession } from './session.js';

const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const answers = (status, body = '{}') => async () => new Response(body, { status });

test.each(['e2b', 'upstash'])('%s: the four answers', async (id) => {
  const check = (fetchImpl) => checkKey(PROVIDERS[id], 'some-key-1234', { fetchImpl });
  expect(await check(answers(200, '[]'))).toBe('works');
  expect(await check(answers(401, '{"error":"Invalid key"}'))).toBe('wrong');
  expect(await check(answers(402))).toBe('nocredit');
  expect(await check(answers(403, '{"message":"team is blocked: missing payment method"}'))).toBe('nocredit');
  expect(await check(answers(503))).toBe('unreachable');
  expect(await check(async () => { throw new TypeError('network'); })).toBe('unreachable');
});

test('the test is one read call with the pasted key', async () => {
  for (const [id, url, header] of [['e2b', 'https://api.e2b.app/v2/sandboxes?limit=1', 'x-api-key'], ['upstash', 'https://us-east-1.box.upstash.com/v2/box', 'x-box-api-key']]) {
    const calls = [];
    await checkKey(PROVIDERS[id], 'some-key-1234', { fetchImpl: async (u, init) => (calls.push([u, init.method, init.headers[header]]), new Response('[]')) });
    expect(calls).toEqual([[url, 'GET', 'some-key-1234']]);
  }
});

test('the card tells the result; a wrong key is not saved and never replaces a good one', async () => {
  const env = { DB: fakeD1(SCHEMA), SESSION_SECRET: 's', PROVIDER_KEYS_SECRET: 'x'.repeat(40), PUBLIC_ORIGIN: 'https://fleet.flisk.si' };
  let status = 401;
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(status === 200 ? '[]' : '{"error":"no"}', { status });
  try {
    const cookie = await makeSession(env, 'ada');
    const post = async (key) => {
      const res = await worker.fetch(new Request('https://fleet.flisk.si/console/providers/upstash/connect', { method: 'POST', headers: { cookie, origin: 'https://fleet.flisk.si' }, body: new URLSearchParams({ f_key: key }) }), env);
      return res.text();
    };
    let page = await post('bad-key-AAAA1111');
    expect(page).toContain('Wrong key: Upstash Box refused it');
    expect(page).not.toContain('Connected · key ending');
    status = 200;
    page = await post('good-key-BBBB2222');
    expect(page).toContain('The key works. Upstash Box connected.');
    expect(page).toContain('Connected · key ending 2222');
    expect(page).toContain('>Replace</summary>');
    expect(page).not.toContain('good-key-BBBB2222');
    status = 401;
    page = await post('bad-key-CCCC3333');
    expect(page).toContain('Your old key stays.');
    expect(page).toContain('Connected · key ending 2222');
    expect(page).not.toContain('bad-key-CCCC3333');
  } finally {
    globalThis.fetch = real;
  }
});
