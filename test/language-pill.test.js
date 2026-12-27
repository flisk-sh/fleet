// The header language pill lists exactly the languages this site serves, marks the current one and never redirects by browser language.
import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { LANG_OPTIONS, langPicker } from '../src/page.js';

const get = (path, headers = {}) => handle(new Request(`https://fleet.test${path}`, { headers }), {});
const header = async (path, headers) => {
  const html = await (await get(path, headers)).text();
  const start = html.indexOf('<div class="top');
  const end = html.indexOf('<main');
  if (start < 0 || end < 0 || end < start) throw new Error('header markers (<div class="top, <main) not found');
  return html.slice(start, end);
};
const css = async () => (await (await get('/')).text()).match(/<style>[\s\S]*?<\/style>/)?.[0] || '';
const rows = (h) => [...h.matchAll(/<a href="([^"]*)" hreflang="([^"]*)" lang="([^"]*)"( aria-current="true")?>/g)];

test('the pill lists exactly the languages this site serves, English first', () => {
  expect(LANG_OPTIONS.map(([code, name]) => [code, name])).toEqual([
    ['en', 'English'],
    ['nl', 'Nederlands'],
    ['hi', 'हिन्दी'],
  ]);
});

test('the header lists each language once, in order, with hreflang and lang', async () => {
  const h = await header('/', {});
  expect(rows(h).map((r) => r[2])).toEqual(['en', 'nl', 'hi']);
  expect(h).toContain('<summary aria-label="Language">');
  expect(h).toContain('<details class="lang" data-lang-picker>');
});

test('the current language is marked with aria-current and the pill shows its label', async () => {
  const nl = await header('/nl', {});
  expect(nl).toContain('<a href="/nl" hreflang="nl" lang="nl" aria-current="true">');
  expect(rows(nl).filter((r) => r[4]).map((r) => r[2])).toEqual(['nl']);
  expect(nl).toContain('<span>NL</span></summary>');
  const hi = await header('/hi/', {});
  expect(hi).toContain('<span>HI</span></summary>');
  expect(hi).not.toContain('<span>हिन्दी</span></summary>');
  expect(rows(hi).filter((r) => r[4]).map((r) => r[2])).toEqual(['hi']);
});

test('English from another language points at ?lang=en, the other rows at their home pages', async () => {
  const nl = await header('/nl', {});
  expect(rows(nl).map((r) => [r[2], r[1]])).toEqual([['en', '/?lang=en'], ['nl', '/nl'], ['hi', '/hi/']]);
});

test('Escape and a click outside close the menu and return focus to the summary', () => {
  const m = langPicker('en').match(/<script>([\s\S]*?)<\/script>/);
  expect(m).not.toBeNull();
  const listeners = {};
  const inside = {};
  const outside = {};
  const summary = { focused: false, focus() { this.focused = true; } };
  const d = { open: true, contains: (t) => t === inside, querySelector: () => summary };
  const doc = {
    querySelector: () => d,
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  };
  new Function('document', m[1])(doc);
  listeners.keydown[0]({ key: 'Escape' });
  expect(d.open).toBe(false);
  expect(summary.focused).toBe(true);
  d.open = true;
  listeners.click[0]({ target: outside });
  expect(d.open).toBe(false);
  d.open = true;
  listeners.click[0]({ target: inside });
  expect(d.open).toBe(true);
});

test('a click on a language is kept for every flisk.si site, any other click is not', () => {
  const js = langPicker('en').split('<script>')[1].split('</script>')[0];
  const listeners = {}, written = [];
  const doc = { querySelector: () => ({ open: false }), addEventListener: (type, fn) => { listeners[type] = fn; }, set cookie(v) { written.push(v); } };
  new Function('document', 'location', js)(doc, { hostname: 'fleet.flisk.si', protocol: 'https:' });
  listeners.click({ target: { closest: () => null } });
  expect(written).toEqual([]);
  listeners.click({ target: { closest: () => ({ getAttribute: () => 'nl' }) } });
  expect(written).toEqual(['fleet_lang=; Path=/; Max-Age=0', 'flisk_lang=; Path=/; Max-Age=0', 'flisk_lang=nl; Path=/; Max-Age=31536000; SameSite=Lax; Domain=.flisk.si; Secure']);
});

test('the pill keeps its width and the nav shrinks up to 1250px, so the bar never wraps between 1101 and 1250px', async () => {
  const s = await css();
  expect(s).toMatch(/\.top \.lang\{[^}]*flex-shrink:0[^}]*white-space:nowrap/);
  const media = s.split('\n').find((l) => l.includes('@media (max-width:1250px)') && l.includes('.top nav{min-width:0'));
  expect(media).toBeDefined();
  expect(media).toContain('.top nav a{white-space:nowrap}');
  expect(s).not.toContain('@media (max-width:1100px){.top .swp');
});

test('no redirect by browser language: Accept-Language and navigator are not used by the pill', async () => {
  expect(langPicker('en')).not.toMatch(/navigator|Accept-Language/);
  const r = await get('/', { 'accept-language': 'nl-NL,nl;q=0.9' });
  expect(r.status).toBeLessThan(300);
  expect(r.headers.get('location')).toBeNull();
});
