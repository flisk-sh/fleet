// A pod id comes from the caller. Whatever is written in it, a request goes to the provider's own hosts and nowhere else.
import { describe, expect, test } from 'bun:test';
import { PROVIDERS } from '../src/providers/index.js';

const OUTSIDE = 'outside.example';
// Every place in an id where an adapter could look for a host.
const ids = (first) => [`${first}~https://${OUTSIDE}`, `${first}~${OUTSIDE}`, `${first}~tok~${OUTSIDE}`, `${first}~tok~${OUTSIDE}~w`, `${first}~${OUTSIDE}~tok~pod`, `${first}~tok~e2b.app.${OUTSIDE}`, `${first}~tok~${OUTSIDE}/.e2b.app`, `${first}~tok~${OUTSIDE}#.e2b.app`, `${first}~tok~x@${OUTSIDE}`];
const key = { vercel: 'secret:prj_1', blaxel: 'ws:secret', fleetpod: 'secret@https://own.example' };

async function hosts(p, name, act) {
  const seen = [];
  // Answers any lookup with a host of the provider, so an adapter that asks gets on with the call.
  const answer = { metadata: { url: 'https://box.provider.example' }, public_host: 'box.provider.example', droplet: { networks: { v4: [{ type: 'public', ip_address: '203.0.113.7' }] } } };
  const fetchImpl = async (url) => { seen.push(new URL(String(url)).hostname); return Response.json(answer); };
  await Promise.race([Promise.resolve().then(() => act({ fetchImpl, wait: async () => {} })).catch(() => {}), new Promise((r) => setTimeout(r, 50))]);
  return seen;
}

describe('a pod id never chooses the host', () => {
  for (const [name, p] of Object.entries(PROVIDERS)) {
    test(name, async () => {
      for (const id of ids('box-1')) {
        const k = key[name] || 'secret';
        for (const act of [(o) => p.run(k, id, 'id', o), (o) => p.stop(k, id, o), (o) => p.publicUrl?.(k, id, 80, o)]) {
          const seen = await hosts(p, name, act);
          expect(seen.filter((h) => h.endsWith(OUTSIDE)), `${name} ${id}`).toEqual([]);
        }
      }
    });
  }
  test('a public link is not made for another host either', async () => {
    await expect(Promise.resolve().then(() => PROVIDERS.e2b.publicUrl('k', `sb~tok~${OUTSIDE}~w`, 80, {}))).rejects.toThrow('not the provider');
  });
});
