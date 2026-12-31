// One address for one kind of page on every Flisk site (flisk-sh/.github docs/adr/0019).
import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';

const get = (path) => handle(new Request('https://fleet.flisk.si' + path), {}, { providers: [] });

test('the old addresses of a console page lead to its path (.github ADR-0024)', async () => {
  const to = async (path) => { const res = await get(path); return [res.status, res.headers.get('location')]; };
  expect(await to('/console/keys')).toEqual([303, '/keys']);
  expect(await to('/console?section=keys')).toEqual([303, '/keys']);
  expect(await to('/console?section=pods&pod=p1')).toEqual([303, '/pods?pod=p1']);
  expect(await to('/console?section=link&r=abc')).toEqual([303, '/link?r=abc']);
  expect(await to('/console?section=usage')).toEqual([303, '/activity']);
  expect(await to('/console?section=docs')).toEqual([303, '/docs']);
  expect(await to('/console?section=nothing')).toEqual([303, '/console']);
});
