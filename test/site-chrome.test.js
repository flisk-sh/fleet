// The console and podlytics load the shared Flisk header (flisk-sh/gel ADR 0030) once each, beside what they loaded before.
import { expect, test } from 'bun:test';
import { cabinetPage } from '../src/console.js';
import { handle } from '../src/index.js';
import { podlyticsData, podlyticsPage } from '../src/podlytics.js';
import { PROVIDERS } from '../src/providers/index.js';

const once = (html) => {
  for (const src of ['https://flisk.si/assets/bar.js', 'https://flisk.si/assets/footer.js']) expect(html.split(src).length - 1).toBe(1);
  expect(html).toContain('<title>');
  expect(html).toContain('<style');
};

test('the console page', () => {
  once(cabinetPage({ origin: 'https://fleet.test', login: 'octocat', section: 'overview', keys: [], pods: [], limits: {}, prices: [], providers: PROVIDERS }));
});

test('the public pages, which bring no footer of their own', async () => {
  for (const path of ['/', '/nl', '/hi/', '/docs', '/pricing', '/demo', '/developers']) {
    const html = await (await handle(new Request(`https://fleet.test${path}`), {})).text();
    once(html);
    expect(html, path).not.toContain('<footer');
  }
});

test('the podlytics page', () => {
  once(podlyticsPage(podlyticsData(PROVIDERS)));
});
