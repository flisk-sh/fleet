import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';

test('HEAD works like GET without a body', async () => {
  for (const path of ['/', '/docs']) {
    const g = await handle(new Request(`https://fleet.test${path}`), {});
    const h = await handle(new Request(`https://fleet.test${path}`, { method: 'HEAD' }), {});
    expect(h.status).toBe(g.status);
    expect(await h.text()).toBe('');
  }
});

test('the CSP allows the flisk.si org bar icons in img-src', async () => {
  for (const path of ['/', '/docs']) {
    const res = await handle(new Request(`https://fleet.test${path}`), {});
    const csp = res.headers.get('content-security-policy');
    expect(csp).toMatch(/img-src [^;]*https:\/\/flisk\.si/);
  }
});

test('every shell loads Flisk Analytics in <head>, and the CSP allows its script and beacon', async () => {
  for (const path of ['/', '/docs', '/podlytics']) {
    const res = await handle(new Request(`https://fleet.test${path}`), {});
    const html = await res.text();
    const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
    expect(head).toContain('<script defer data-domain="fleet.flisk.si" src="https://flisk.sh/a.js"></script>');
    const csp = res.headers.get('content-security-policy');
    expect(csp).toMatch(/script-src [^;]*https:\/\/flisk\.sh/);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/analytics\.flisk\.si/);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/flisk\.sh/);
  }
});

test('the pod API lets no other site read its answers from a browser', async () => {
  for (const origin of ['https://practice.flisk.si', 'https://learn.flisk.si', 'https://evil.example']) {
    for (const method of ['OPTIONS', 'POST']) {
      const res = await handle(new Request('https://fleet.test/v1/pods', { method, headers: { origin } }), {});
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    }
  }
});

const SANS_LINK = '<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=2">';

describe('Flisk Sans and no request to Google Fonts', () => {
  test('every page kind links Flisk Sans (which also carries JetBrains Mono) and names no Google host', async () => {
    const pages = [];
    for (const path of ['/', '/docs', '/pricing', '/privacy', '/demo', '/podlytics', '/nothing-here']) pages.push([path, await (await handle(new Request(`https://fleet.test${path}`), {})).text()]);
    for (const [path, html] of pages) {
      expect(html, path).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
      expect(html, path).toContain(SANS_LINK);
      // Text fonts and JetBrains Mono are no longer self-hosted; only /podlytics keeps its own Geist Mono.
      expect(html, path).not.toMatch(/fonts-fa597923|jetbrainsmono/);
      expect(html, path).not.toMatch(/Inter Tight|Geist[,:]|'Geist'/);
      if (path === '/podlytics') expect(html, path).toMatch(/<link rel="stylesheet" href="\/fonts\/fonts-[0-9a-f]+\.css">/);
      else expect(html, path).not.toContain('href="/fonts/');
    }
  });
  test('the CSP lets Flisk Sans in: its stylesheet from flisk.si, its files from raw.githubusercontent.com', async () => {
    for (const path of ['/', '/docs', '/podlytics', '/nothing-here']) {
      const csp = (await handle(new Request(`https://fleet.test${path}`), {})).headers.get('content-security-policy');
      expect(csp, path).toMatch(/style-src [^;]*https:\/\/flisk\.si/);
      expect(csp, path).toMatch(/font-src [^;]*'self'[^;]*https:\/\/raw\.githubusercontent\.com/);
      expect(csp, path).not.toMatch(/googleapis|gstatic/);
    }
    const src = await Bun.file(new URL('../src/index.js', import.meta.url)).text();
    expect(src).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });
  test('the old text font files are gone and every file the code-font CSS names exists', async () => {
    const dir = new URL('../web/fonts/', import.meta.url);
    const { readdirSync, readFileSync } = await import('node:fs');
    const files = readdirSync(dir);
    expect(files.filter((f) => /^(intertight|geist-normal|jetbrains)/i.test(f))).toEqual([]);
    for (const css of files.filter((f) => f.endsWith('.css'))) {
      const text = readFileSync(new URL(css, dir), 'utf8');
      expect(text).not.toMatch(/Inter Tight|font-family: 'Geist'/);
      for (const [, url] of text.matchAll(/url\(([^)]+)\)/g)) expect(files).toContain(url);
    }
  });
  test('the privacy page says Flisk Sans loads from GitHub', async () => {
    const html = await (await handle(new Request('https://fleet.test/privacy'), {})).text();
    expect(html).toContain('Flisk Sans');
    expect(html).toContain('raw.githubusercontent.com');
    expect(html).toContain('GitHub receives your IP address');
  });
});

test('/podlytics ignores a cached copy made before Flisk Sans (the cache key is bumped with the HTML)', async () => {
  const stale = new Response('<link rel="stylesheet" href="/fonts/fonts-d74486ef.css">', { headers: { 'content-type': 'text/html' } });
  const keys = [];
  const real = globalThis.caches;
  globalThis.caches = { default: { match: async (req) => { keys.push(req.url); return req.url.includes('rev=provider-logo-assets') ? stale : null; }, put: async () => {} } };
  try {
    const html = await (await handle(new Request('https://fleet.test/podlytics'), {})).text();
    expect(keys[0]).toContain('rev=flisk-sans');
    expect(html).toContain(SANS_LINK);
  } finally {
    globalThis.caches = real;
  }
});
