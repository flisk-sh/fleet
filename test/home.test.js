// The home page: its files, its numbers, and what it says without scripts.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { render, withFont } from '../scripts/home-assets.mjs';
import { RECORDED } from '../src/demo-recorded.js';
import { HOME_ASSETS } from '../src/home-assets.js';
import { heroRows, homePage } from '../src/home.js';
import { handle } from '../src/index.js';
import { PROVIDERS } from '../src/providers/index.js';
import { priceTable } from '../src/route.js';
import { STR } from '../src/strings.js';

const get = (path) => handle(new Request(`https://fleet.test${path}`), {}, { providers: PROVIDERS });
const prices = priceTable(PROVIDERS);

test('src/home-assets.js names the files as they are now (run: bun scripts/home-assets.mjs)', () => {
  expect(readFileSync(new URL('../src/home-assets.js', import.meta.url), 'utf8')).toBe(render());
  const css = readFileSync(new URL('../web/assets/home/home.css', import.meta.url), 'utf8');
  expect(css).toBe(withFont(css));
});

test('the page loads its files from its own host, and the CSP allows that', async () => {
  const res = await get('/');
  const html = await res.text();
  for (const f of ['home.css', 'home.js', 'mark.js', 'three.min.js']) expect(html).toContain(HOME_ASSETS[f]);
  const csp = res.headers.get('content-security-policy');
  for (const kind of ['script-src', 'style-src', 'font-src', 'img-src']) expect(csp).toMatch(new RegExp(`${kind} [^;]*'self'`));
});

test('the example fails on a provider without a real run and starts on the cheapest one that has one', () => {
  const rows = heroRows(prices);
  expect(rows[0].status).not.toBe('working');
  expect(rows.slice(1)).toEqual(prices.filter((p) => p.status === 'working' && !p.smaller));
});

test('the race shows the recorded numbers and every step of it', () => {
  const html = homePage({ origin: 'https://fleet.flisk.si', prices, size: { cpu: 2, ram: 4 } });
  const race = html.slice(html.indexOf('id="race"'), html.indexOf('class="duo"'));
  for (const n of [RECORDED.totalMs, RECORDED.sequentialMs]) expect(race).toContain(`<b>${(n / 1000).toFixed(1)} s</b>`);
  expect(race).toContain(`<b>${RECORDED.speedup}×</b>`);
  expect(race.match(/class="lane"/g)).toHaveLength(RECORDED.total);
  expect(race.split('class="track"').slice(1).join('').match(/<i class="k-/g)).toHaveLength(RECORDED.jobs.flatMap((j) => j.steps).length);
});

test('every language has the whole page, with no hole in the text', () => {
  for (const lang of Object.keys(STR)) {
    const html = homePage({ origin: 'https://fleet.flisk.si', prices, size: { cpu: 2, ram: 4 }, lang });
    for (const id of ['prices', 'race', 'api', 'mcp', 'sponsor']) expect(html.split(`id="${id}"`)).toHaveLength(2);
    expect(html).not.toMatch(/undefined|NaN|\[object|\{p\}<|=> /);
  }
});

test('every call of the API is on the page', () => {
  const html = homePage({ origin: 'https://fleet.flisk.si', prices, size: { cpu: 2, ram: 4 } });
  for (const call of ['-X POST https://fleet.flisk.si/v1/pods ', '/v1/pods/$POD_ID/run', '-X PUT https://fleet.flisk.si/v1/pods/$POD_ID/files', 'files?path=', '-X DELETE', '/v1/prices', 'https://fleet.flisk.si/mcp']) expect(html).toContain(call);
});
