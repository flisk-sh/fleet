// Two accounts in one browser: a page that was opened as one of them changes nothing for the other (src/old-tab.js).
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { fliskSession } from '../src/flisk-session.js';
import { fakeD1 } from './d1.js';

const O = 'https://fleet.test';
const auth = fliskSession({ slug: 'fleet', days: 7 });
const env = () => ({ DB: fakeD1(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')), SESSION_SECRET: 's'.repeat(32), PROVIDER_KEYS_SECRET: 'p'.repeat(40), PUBLIC_ORIGIN: O });
const cookieOf = async (e, login, id) => (await auth.cookie(e, { login, id })).split(';')[0];
const post = (e, cookie, path, fields = { name: 'x' }) => handle(new Request(O + path, { method: 'POST', headers: { cookie, origin: O }, body: new URLSearchParams(fields) }), e);
const page = async (e, cookie, section) => (await handle(new Request(`${O}/console?section=${section}`, { headers: { cookie } }), e)).text();

test('every form of the cabinet names its account, and Switch account opens the account picker', async () => {
  const e = env(), cookie = await cookieOf(e, 'ada', 1);
  for (const section of ['start', 'overview', 'pods', 'keys', 'try', 'providers', 'limits']) {
    const html = await page(e, cookie, section);
    const forms = html.match(/<form\b[^>]*method="post"[^>]*>/g);
    expect(forms.length).toBeGreaterThan(0);
    for (const f of forms) expect(f).toMatch(/action="[^"?#]+\?as=1["#]/);
    for (const f of html.match(/formaction="[^"]*"/g) || []) expect(f).toContain('?as=1');
    expect(html).toContain('href="/auth/start?switch=1&amp;next=/console"');
  }
});

test('after a switch, a form of the old tab gets 409 and changes nothing', async () => {
  const e = env(), ben = await cookieOf(e, 'ben', 2);
  const res = await post(e, ben, '/console/keys?as=1');
  expect(res.status).toBe(409);
  expect(await res.text()).toContain('signed in as ben');
  const keys = () => e.DB.prepare('SELECT COUNT(*) AS n FROM fleet_keys').bind().first();
  expect((await keys()).n).toBe(0);
  const out = await post(e, ben, '/auth/signout?as=1');
  expect(out.status).toBe(409);
  expect(out.headers.getSetCookie()).toEqual([]);
  // Its own page, and a page from before this check, work.
  expect((await post(e, ben, '/console/keys?as=2')).status).toBe(200);
  expect((await post(e, ben, '/console/keys')).status).toBe(200);
  expect((await keys()).n).toBe(2);
});

test('Try it and the demo answer an old tab with JSON, and their addresses name the account', async () => {
  const e = env(), ben = await cookieOf(e, 'ben', 2);
  const res = await handle(new Request(`${O}/console/try?as=1`, { method: 'POST', headers: { cookie: ben, origin: O, 'content-type': 'application/json' }, body: '{}' }), e);
  expect(res.status).toBe(409);
  expect((await res.json()).error).toContain('Reload this page');
  expect(await page(e, ben, 'try')).toContain("fetch('/console/try?as=2'");
  expect(await (await handle(new Request(`${O}/console/demo`, { headers: { cookie: ben } }), e)).text()).toContain("fetch('/console/demo?as=2'");
});

test('every page tells the header which account it was drawn for, so its Log out can say so', async () => {
  const e = env(), cookie = await cookieOf(e, 'ada', 1);
  for (const path of ['/', '/console']) {
    const html = await (await handle(new Request(O + path, { headers: { cookie } }), e)).text();
    expect(html.match(/<span data-flisk-login[^>]*>@?ada<\/span>/g)).toEqual([expect.stringContaining(' data-flisk-as="1"')]);
  }
});
