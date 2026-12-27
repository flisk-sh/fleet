import { expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { HI } from '../src/i18n-hi.js';
import { STR } from '../src/strings.js';

const get = (path, headers = {}) => handle(new Request(`https://fleet.test${path}`, { headers }), {});
const hreflangs = (html) => [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
const SET = ['en https://fleet.flisk.si/', 'nl https://fleet.flisk.si/nl', 'hi https://fleet.flisk.si/hi/', 'x-default https://fleet.flisk.si/'];

test('/hi/ and /hi serve the same Hindi page with its own title, description, canonical and og:locale', async () => {
  const [a, b] = await Promise.all([get('/hi/'), get('/hi')]);
  expect(a.status).toBe(200);
  const html = await a.text();
  expect(await b.text()).toBe(html);
  expect(html).toContain('<html lang="hi">');
  expect(html).toContain(`<title>${HI.title}</title>`);
  expect(html).toContain(`<meta name="description" content="${HI.description}">`);
  expect(html).toContain('<link rel="canonical" href="https://fleet.flisk.si/hi/">');
  expect(html).toContain('<meta property="og:locale" content="hi_IN">');
  expect(html).toContain('एक कुंजी।');
  expect(html).toContain('"inLanguage":"hi"');
  expect(a.headers.get('content-language')).toBe('hi');
});

test('every home page carries hreflang en, nl, hi and x-default; English stays the default at /', async () => {
  for (const path of ['/', '/nl', '/hi/']) expect(hreflangs(await (await get(path)).text())).toEqual(SET);
  const en = await (await get('/', { 'accept-language': 'en-US' })).text();
  expect(en).toContain('<html lang="en">');
  expect(en).toContain('One key.');
  expect(en).toContain('<link rel="canonical" href="https://fleet.flisk.si/">');
  expect(en).toContain('<meta property="og:locale" content="en_US">');
});

test('a Hindi browser gets Hindi at / without a redirect, and /hi/ ignores the browser and cookies', async () => {
  const hiBrowser = await get('/', { 'accept-language': 'hi-IN,hi;q=0.9' });
  expect(hiBrowser.status).toBe(200);
  const html = await hiBrowser.text();
  expect(html).toContain('<html lang="hi">');
  expect(html).toContain('<link rel="canonical" href="https://fleet.flisk.si/hi/">');
  const nlVisitor = await get('/hi/', { 'accept-language': 'nl', cookie: 'flisk_lang=nl' });
  expect(nlVisitor.status).toBe(200);
  expect(await nlVisitor.text()).toContain('<html lang="hi">');
  expect(nlVisitor.headers.get('set-cookie')).toBeNull();
});

test('the sitemap lists / and /hi/ with alternates, and robots.txt allows /hi/', async () => {
  const xml = await (await get('/sitemap.xml')).text();
  expect(xml).toContain('<loc>https://fleet.flisk.si/hi/</loc>');
  expect(xml).toContain('<loc>https://fleet.flisk.si/</loc>');
  for (const loc of ['/', '/hi/']) {
    const entry = xml.split('<url>').find((u) => u.startsWith(`<loc>https://fleet.flisk.si${loc}</loc>`));
    for (const l of ['en https://fleet.flisk.si/', 'hi https://fleet.flisk.si/hi/', 'x-default https://fleet.flisk.si/']) {
      const [lang, href] = l.split(' ');
      expect(entry).toContain(`hreflang="${lang}" href="${href}"`);
    }
  }
  const robots = await (await get('/robots.txt')).text();
  expect(robots).toContain('Allow: /hi/$');
  expect(robots).toContain('Disallow: /\n');
});

test('the Hindi dictionary translates the visible strings, and unknown strings stay English', () => {
  for (const [k, v] of Object.entries(HI)) {
    expect(k in STR.en, `unknown key ${k}`).toBe(true);
    expect(typeof v, k).toBe(typeof STR.en[k]);
    if (typeof v === 'string') expect(v.trim().length, k).toBeGreaterThan(0);
  }
  expect(Object.keys(HI).length).toBeGreaterThan(70);
  expect(STR.hi.navPricing).toBe('कीमतें');
  expect(Object.keys(STR.hi.states).sort()).toEqual(Object.keys(STR.en.states).sort());
  // A string with no Hindi entry is the English one.
  expect(STR.hi.footGithub).toBe(STR.en.footGithub);
  expect(STR.hi.footCli).toBe(STR.en.footCli);
  expect(STR.hi.apiLabel).toBe('API');
  // Brand and API names are kept as they are.
  expect(STR.hi.s3t).toContain('POST /v1/pods');
  expect(STR.hi.s3t).toContain('pod_create');
});

test('the Hindi page chrome is Hindi, links back to English, and other pages stay English', async () => {
  const html = await (await get('/hi/')).text();
  expect(html).toContain('सामग्री पर जाएँ');
  expect(html).toContain('कीमतें · ');
  expect(html).toContain('<a href="/?lang=en" hreflang="en" lang="en"');
  expect(html).toContain('<b>हिन्दी</b>');
  expect(html).toContain('<a class="brand" href="/hi/"');
  const docs = await (await get('/docs', { 'accept-language': 'hi' })).text();
  expect(docs).toContain('<html lang="en">');
  expect(hreflangs(docs)).toEqual([]);
});
