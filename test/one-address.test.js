// One address for one kind of page on every Flisk site (flisk-sh/.github docs/adr/0019).
import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const get = (path) => handle(new Request('https://fleet.flisk.si' + path), {}, { providers: [] });

test('/keys and /console/keys open the keys', async () => {
  for (const path of ['/keys', '/console/keys']) {
    const res = await get(path);
    expect([res.status, res.headers.get('location')]).toEqual([303, '/console?section=keys']);
  }
});
