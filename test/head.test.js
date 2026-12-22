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

describe('no request to Google Fonts', () => {
  test('pages and the CSP name no Google host and the font files come from /fonts', async () => {
    const pages = [];
    for (const path of ['/', '/podlytics']) pages.push(await (await handle(new Request(`https://fleet.test${path}`), {})).text());
    for (const html of pages) {
      expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
      expect(html).toMatch(/<link rel="stylesheet" href="\/fonts\/fonts-[0-9a-f]+\.css">/);
    }
    const src = await Bun.file(new URL('../src/index.js', import.meta.url)).text();
    expect(src).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(src).toContain("font-src 'self'");
  });
});
