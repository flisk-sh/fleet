// Every "Get a key" link must still answer (ADR 0035 in flisk-sh/secrets). Runs in CI, where there is a network
// (locally: KEY_LINKS=1 bun test). A sign-in page, a refusal or a busy server is an answer; a missing page or no server is not.
// A dashboard that serves one app for every path cannot be checked further than this.
import { expect, test } from 'bun:test';
import { PROVIDERS } from '../src/providers/index.js';

// A provider that Fleet already shows as down is left out: its page may be gone, and that must not stop our own deploys.
const links = Object.entries(PROVIDERS).filter(([, p]) => p.facts?.keyPage && p.blocked?.kind !== 'down').map(([id, p]) => [id, p.facts.keyPage]);

test('E2B and Upstash have a key page', () => {
  expect(links.map(([id]) => id)).toEqual(expect.arrayContaining(['e2b', 'upstash']));
  expect(links.map(([id]) => id)).not.toContain('hopx');
});

async function status(url) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; fleet-link-test)' }, signal: AbortSignal.timeout(8000) });
      await res.body?.cancel();
      return res.status;
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

test.skipIf(!process.env.CI && !process.env.KEY_LINKS).each(links)('%s key page answers: %s', async (id, url) => {
  expect([404, 410]).not.toContain(await status(url));
}, 30_000);
