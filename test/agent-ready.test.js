// Agent-readiness: content negotiation, Markdown mirrors and 404s, structured JSON errors, the OpenAPI document,
// trust pages, richer JSON-LD and the llms.txt "when to use" section.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { handle } from '../src/index.js';
import { acceptVary, markdownNotFound, wantsMarkdown } from '../src/negotiate.js';
import { createKey } from '../src/store.js';
import { fakeD1 } from './d1.js';

const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const ORIGIN = 'https://fleet.test';
const get = (path, headers = {}, env = {}, opts = { providers: [] }) => handle(new Request(`${ORIGIN}${path}`, { headers }), env, opts);
const visible = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

describe('content negotiation', () => {
  test('wantsMarkdown reads q-values', () => {
    expect(wantsMarkdown('text/markdown')).toBe(true);
    expect(wantsMarkdown('text/markdown, text/html;q=0.5')).toBe(true);
    expect(wantsMarkdown('text/markdown;q=0.8,text/html;q=0.8')).toBe(true);
    expect(wantsMarkdown('text/html')).toBe(false);
    expect(wantsMarkdown('text/html,text/markdown;q=0.9')).toBe(false);
    expect(wantsMarkdown('text/markdown;q=0')).toBe(false);
    expect(wantsMarkdown('text/markdown;q=abc')).toBe(false);
    expect(wantsMarkdown('')).toBe(false);
    expect(wantsMarkdown(null)).toBe(false);
    expect(wantsMarkdown('*/*')).toBe(false);
  });

  test('acceptVary keeps existing tokens and adds Accept once', () => {
    expect(acceptVary('Accept-Language, Cookie')).toBe('Accept-Language, Cookie, Accept');
    expect(acceptVary('Accept-Language, Cookie, accept')).toBe('Accept-Language, Cookie, accept');
    expect(acceptVary('')).toBe('Accept');
    expect(acceptVary(null)).toBe('Accept');
    expect(acceptVary('*')).toBe('*');
    expect(acceptVary('Origin, Origin')).toBe('Origin, Accept');
  });

  test('markdownNotFound names the path and links the maps of the site', () => {
    const body = markdownNotFound('/missing', 'https://fleet.flisk.si');
    expect(body.length).toBeGreaterThan(20);
    expect(body).toContain('/missing');
    expect(body).toContain('https://fleet.flisk.si/docs');
    expect(body).toContain('/llms.txt');
    expect(body).toContain('/sitemap.xml');
  });
});

describe('home page Markdown', () => {
  test('Accept: text/markdown gets Markdown with a private, Accept-varying answer', async () => {
    const res = await get('/', { accept: 'text/markdown' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/markdown/);
    const body = await res.text();
    expect(body).toContain('# fleet');
    expect(body).toContain('https://fleet.flisk.si/mcp');
    expect(body).toContain('/SKILL.md');
    expect(body).toContain('/openapi.json');
    expect(res.headers.get('vary')).toMatch(/Accept-Language/i);
    expect(res.headers.get('vary')).toMatch(/Cookie/i);
    expect(res.headers.get('vary')).toMatch(/Accept\b/);
    expect(res.headers.get('cache-control')).toBe('private, max-age=0');
  });

  test('Accept: text/html keeps the HTML home page, with Accept merged into Vary', async () => {
    const res = await get('/', { accept: 'text/html' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(await res.text()).toContain('<html lang="en">');
    expect(res.headers.get('vary')).toMatch(/Accept-Language/i);
    expect(res.headers.get('vary')).toMatch(/Accept\b/);
  });

  test('a Dutch visitor keeps the Dutch HTML page even when asking for Markdown', async () => {
    const res = await get('/', { accept: 'text/markdown', 'accept-language': 'nl' });
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(await res.text()).toContain('<html lang="nl">');
  });
});

describe('Markdown 404s', () => {
  test('a Markdown caller gets a Markdown 404 that links docs, llms.txt and the sitemap', async () => {
    const res = await get('/nope', { accept: 'text/markdown' });
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/^text\/markdown/);
    expect(res.headers.get('vary')).toMatch(/Accept\b/);
    const body = await res.text();
    expect(body).toContain('/nope');
    expect(body).toContain('/docs');
    expect(body).toContain('/llms.txt');
    expect(body).toContain('/sitemap.xml');
  });

  test('a browser still gets the HTML 404 page', async () => {
    const res = await get('/nope', { accept: 'text/html' });
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
  });
});

describe('structured JSON 404s', () => {
  test('/api keeps the error string and adds code and hint', async () => {
    const res = await get('/api/nope');
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(typeof body.error).toBe('string');
    expect(body.code).toBe('not_found');
    expect(typeof body.hint).toBe('string');
  });

  test('an unknown API route keeps the error string and adds code and hint', async () => {
    const env = { DB: fakeD1(SCHEMA), PUBLIC_ORIGIN: ORIGIN, SESSION_SECRET: 's3cret' };
    const { key } = await createKey(env, 'octo', 'ci');
    const res = await handle(new Request(`${ORIGIN}/v1/nope`, { headers: { authorization: `Bearer ${key}` } }), env, { providers: [] });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('no such API route');
    expect(body.code).toBe('not_found');
    expect(typeof body.hint).toBe('string');
  });
});

describe('OpenAPI document', () => {
  test('/openapi.json parses and every operation is documented', async () => {
    const res = await get('/openapi.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const doc = JSON.parse(await res.text());
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.components.securitySchemes.bearerAuth).toMatchObject({ type: 'http', scheme: 'bearer' });
    expect(doc.components.schemas.Error.required).toContain('error');

    expect(Object.entries(doc.paths).flatMap(([path, methods]) => Object.entries(methods).filter(([, call]) => call.responses?.[429] && !call.responses[429].headers?.['Retry-After']).map(([method]) => `${method} ${path}`))).toEqual([]);
    const ids = new Set();
    for (const [path, item] of Object.entries(doc.paths)) {
      for (const method of ['get', 'post', 'put', 'delete']) {
        const op = item[method];
        if (!op) continue;
        expect(op.operationId, `${method} ${path} operationId`).toBeTruthy();
        expect(ids.has(op.operationId), `${op.operationId} is unique`).toBe(false);
        ids.add(op.operationId);
        expect(op.summary, `${method} ${path} summary`).toBeTruthy();
        expect(op.description, `${method} ${path} description`).toBeTruthy();
        expect(Object.keys(op.responses).length, `${method} ${path} responses`).toBeGreaterThan(0);
      }
    }
    expect(Object.keys(doc.paths)).toContain('/v1/pods/{id}/public');
    expect(ids.size).toBe(17);
  });
});

describe('trust and developer pages', () => {
  test('/developers renders at least 500 characters of visible text', async () => {
    const res = await get('/developers');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(visible(await res.text()).length).toBeGreaterThanOrEqual(500);
  });

  for (const path of ['/about', '/contact', '/privacy']) {
    test(`${path} goes to the shared page on flisk.si`, async () => {
      const res = await get(path);
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(`https://flisk.si${path}/`);
    });
  }

  test('the developer portal links docs, SKILL.md, OpenAPI, keys, the demo and support', async () => {
    const html = await get('/developers').then((r) => r.text());
    for (const href of ['/docs', '/SKILL.md', '/openapi.json', '/console?section=keys', '/console?section=try', '/demo', 'mailto:hello@flisk.si', 'github.com/flisk-sh/fleet/issues']) {
      expect(html, href).toContain(href);
    }
  });
});

describe('discovery metadata', () => {
  test('JSON-LD has the Organization publisher with contactPoint, address and keywords', async () => {
    const html = await get('/').then((r) => r.text());
    const m = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
    expect(m).toBeTruthy();
    const data = JSON.parse(m[1]);
    expect(data['@type']).toBe('SoftwareApplication');
    expect(data.keywords).toContain('MCP');
    expect(data.publisher['@type']).toBe('Organization');
    expect(data.publisher.name).toBe('Flisk');
    expect(data.publisher.contactPoint.email).toBe('hello@flisk.si');
    expect(data.publisher.address).toEqual({ '@type': 'PostalAddress', addressCountry: 'SI' });
    expect(data.publisher.knowsAbout).toContain('sandbox providers');
  });

  test('llms.txt has the "When to use fleet" section and the new links', async () => {
    const body = await get('/llms.txt').then((r) => r.text());
    expect(body).toContain('## When to use fleet');
    expect(body).toContain('/openapi.json');
    expect(body).toContain('/developers');
    expect(body).toContain('/SKILL.md');
  });

  test('the new pages are in the sitemap and every page links Developers', async () => {
    const sitemap = await get('/sitemap.xml').then((r) => r.text());
    expect(sitemap).toContain('<loc>https://fleet.flisk.si/developers</loc>');
    const html = await get('/docs').then((r) => r.text());
    expect(html).toContain('<a href="/developers">Developers</a>');
  });
});
