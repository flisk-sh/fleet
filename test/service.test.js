import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { createKey } from '../src/store.js';
import { fakeD1 } from './d1.js';

const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const ORIGIN = 'https://fleet.test';
const providers = {
  fake: { label: 'Fake', keyHeader: 'X-Fake-Key', price: () => 0.01, create: async () => ({ id: 'one' }), run: async () => ({ stdout: '', stderr: '', exitCode: 0 }), stop: async () => {} },
};
const env = () => ({ DB: fakeD1(SCHEMA), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's', PROVIDER_KEYS_SECRET: 'p'.repeat(40) });

describe('fleet keys, and no shared secret', () => {
  test('an ordinary fleet key cannot connect provider keys', async () => {
    const e = env();
    const { key } = await createKey(e, 'octo', 'ci');
    const res = await handle(new Request(`${ORIGIN}/v1/connections/fake`, { method: 'PUT', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ key: 'provider-key-1234' }) }), e, { providers });
    expect(res.status).toBe(403);
  });

  test('a fleet key still starts a pod', async () => {
    const e = env();
    const { key } = await createKey(e, 'octo', 'ci');
    expect((await handle(new Request(`${ORIGIN}/v1/pods`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'x-fake-key': 'k' }, body: JSON.stringify({ provider: 'fake' }) }), e, { providers })).status).toBe(201);
  });

  test('a shared secret with X-On-Behalf-Of is no longer a login', async () => {
    const secret = 'x'.repeat(40);
    for (const name of ['CHAT_SERVICE_SECRET', 'SERVICE_SECRET_SHIP']) {
      const e = { ...env(), [name]: secret };
      const res = await handle(new Request(`${ORIGIN}/v1/connections`, { headers: { authorization: `Bearer ${secret}`, 'x-on-behalf-of': 'octo' } }), e, { providers });
      expect(res.status).toBe(401);
    }
  });
});
