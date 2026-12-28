import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { fakeD1 } from './d1.js';
import { makeSession } from './session.js';

// docs/gel.json names the clicks that mean a visitor got what they came for.
// A button that loses its name would count as nobody finishing.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const ORIGIN = 'https://fleet.test';

test('every click that counts as finished is named on a page that a visitor sees', async () => {
  const env = { DB: fakeD1(read('../schema.sql')), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
  const cookie = (await makeSession(env, 'octo')).split(';')[0];
  const named = async (path, init) => {
    const html = await (await handle(new Request(ORIGIN + path, init), env)).text();
    return [...html.matchAll(/data-flisk-event="([^"]+)"/g)].map((m) => m[1]);
  };
  const form = { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=laptop' };

  expect(await named('/')).toContain('agent_line_copied');
  expect(await named('/docs')).toContain('agent_line_copied');
  const newKey = await named('/console/keys', form);
  expect(newKey).toContain('key_copied');

  const seen = new Set([...(await named('/')), ...newKey]);
  for (const event of JSON.parse(read('../docs/gel.json')).finished.event) expect(seen).toContain(event);
});
