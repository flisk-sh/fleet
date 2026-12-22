// What search engines and link previews read: icons, canonical URL, Open Graph and Twitter tags, JSON-LD, sitemap,
// robots.txt and llms.txt. One list of public pages (PAGES) feeds all of them, so a page is added in one place.
import { ASSETS } from './assets.js';
import { FAVICON_ICO_BASE64, ICON_SVG, TOUCH_PNG_BASE64 } from './icon.js';
import { ICON_512_PNG_BASE64 } from './icon-512.js';
import { STR } from './strings.js';

export const SITE = 'https://fleet.flisk.si';

// RFC 9116 contact for security researchers, published at /.well-known/security.txt. Expires is computed per request (one year ahead), so the file never goes stale.
export const securityTxt = (now = new Date()) => `Contact: https://github.com/flisk-sh/fleet/security/advisories/new
Expires: ${new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString()}
Preferred-Languages: en
Canonical: ${SITE}/.well-known/security.txt
`;

// "Skip to content": the first thing a keyboard or screen-reader user reaches. Hidden until it has focus. Every page's
// main area carries id="main" for it to jump to.
// tabindex="1" makes it the first Tab stop even though the shared Flisk bar (injected by flisk.si/assets/bar.js, about 15
// links) puts itself above it in the page; no other element on these pages has a positive tabindex.
export const SKIP_LINK = '<a class="skip" href="#main" tabindex="1">Skip to content</a>';
export const SKIP_CSS = '.skip{position:absolute;left:12px;top:-64px;z-index:1000;background:#171715;color:#f7f5e4;padding:11px 16px;font:12px/1 ui-monospace,Menlo,monospace;text-transform:uppercase;letter-spacing:.06em;text-decoration:none;border:2px solid #22c55e}.skip:focus{top:46px}';

// Public, indexable pages. Everything else (the cabinet, the API) stays out of search.
export const PAGES = {
  '/': {
    title: 'fleet: one API for every agent pod',
    description: 'One API for every agent pod, over HTTP or MCP. Fleet starts each sandbox on the cheapest provider you have an account at and moves on when one fails.',
  },
  '/nl': {
    title: STR.nl.title,
    description: STR.nl.description,
  },
  '/hi': {
    title: STR.hi.title,
    description: STR.hi.description,
  },
  '/docs': {
    title: 'fleet API docs: start, run, files and stop agent pods',
    description: 'The fleet HTTP and MCP API: start a pod, run commands with env, cwd and timeout, write and read files, list pods and stop them. Curl, TypeScript and Python examples.',
  },
  '/pricing': {
    title: 'fleet pricing: what an agent pod costs on each sandbox provider',
    description: 'Compare a month of agent sandboxes across providers, by pods a month, length, size and how many run at once. Fleet itself adds nothing.',
  },
  '/demo': {
    title: 'Six agents, six pods, all at once: a recorded fleet run',
    description: 'Watch six coding agents each get their own sandbox pod on a different provider, write code and tests, fail one, fix it and stop the pods. A real run, played back at its real speed.',
  },
  '/podlytics': {
    title: 'podlytics: sandbox providers compared',
    description: 'Price, start time and success rate of agent sandbox providers, from list prices and fleet\'s own measured calls.',
  },
  '/about': {
    title: 'About fleet: one API for every agent pod',
    description: 'Fleet is an open-source, MIT-licensed Cloudflare Worker that gives an agent one HTTP and MCP API for Linux sandbox pods across providers. You bring your own provider accounts.',
  },
  '/contact': {
    title: 'Contact fleet',
    description: 'Contact the fleet team: email hello@flisk.sh, open a GitHub issue for bugs and questions, or report a vulnerability through GitHub security advisories.',
  },
  '/privacy': {
    title: 'Privacy · fleet',
    description: 'What fleet stores: fleet keys as SHA-256 hashes, connected provider keys encrypted, pod facts and usage history in Cloudflare D1, and signed session cookies.',
  },
  '/developers': {
    title: 'Developers · fleet',
    description: 'The fleet developer portal: API docs, SKILL.md, the OpenAPI document, the key cabinet, the demo sandbox and support for building agents on fleet.',
  },
};

// The home page in each language: where its link points, and its key in PAGES. Hindi lives at /hi/ (/hi serves the same page).
// Hindi is never chosen for a visitor: only /hi/ serves it, there is no redirect and no browser-language guess.
export const HOME = { en: '/', nl: '/nl', hi: '/hi/' };
export const PAGE_PATH = { en: '/', nl: '/nl', hi: '/hi' };
const LOCALE = { '/': 'en_US', '/nl': 'nl_NL', '/hi': 'hi_IN' };
const pageUrl = (path) => SITE + (path === '/hi' ? '/hi/' : path);
// The three home pages are translations of one another, so each lists all of them plus x-default (the English page).
const HOME_ALTERNATES = [['en', '/'], ['nl', '/nl'], ['hi', '/hi/']];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const ICON_TAGS = `<link rel="icon" href="/favicon.ico" sizes="32x32 48x48">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">`;

// meta: { path, title, description }. A page with no entry in PAGES gets the icons only.
export function headTags({ path, title, description }) {
  const page = PAGES[path];
  if (!page) return ICON_TAGS;
  const url = pageUrl(path);
  const t = esc(title || page.title);
  const d = esc(description || page.description);
  return `${ICON_TAGS}
<link rel="canonical" href="${url}">${path in LOCALE ? `
${HOME_ALTERNATES.map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="${SITE}${p}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${SITE}/">` : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="fleet">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${LOCALE[path] || 'en_US'}">
<meta property="og:image:alt" content="fleet: one key, every agent pod">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${SITE}/og.png">`;
}

// Structured data for the home page: what fleet is, so a search result can say "software application, free, open source".
export const jsonLd = (lang = 'en') =>
  `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'fleet',
    url: SITE + '/',
    description: PAGES[PAGE_PATH[lang] || '/'].description,
    inLanguage: lang,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Web',
    image: SITE + '/og.png',
    license: 'https://opensource.org/licenses/MIT',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    codeRepository: 'https://github.com/flisk-sh/fleet',
    keywords: ['fleet', 'agent sandboxes', 'MCP', 'sandbox providers', 'AI agents'],
    publisher: {
      '@type': 'Organization',
      name: 'Flisk',
      url: 'https://flisk.si',
      sameAs: ['https://github.com/flisk-sh'],
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: 'hello@flisk.sh', url: SITE + '/contact' },
      address: { '@type': 'PostalAddress', addressCountry: 'SI' },
      knowsAbout: ['agent sandboxes', 'MCP servers', 'AI coding agents', 'sandbox providers'],
    },
  }).replace(/</g, '\\u003c')}</script>`;

export const sitemapXml = () =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${Object.keys(PAGES)
    .map((p) => `<url><loc>${pageUrl(p)}</loc>${p in LOCALE ? HOME_ALTERNATES.concat([['x-default', '/']]).map(([l, h]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE}${h}"/>`).join('') : ''}</url>`)
    .join('\n')}\n</urlset>\n`;

export const robotsTxt = () =>
  [
    'User-agent: *',
    ...Object.keys(PAGES).flatMap((p) => (p === '/' ? ['Allow: /$'] : p === '/hi' ? ['Allow: /hi/$', 'Allow: /hi$'] : [`Allow: ${p}`])),
    'Allow: /SKILL.md',
    'Allow: /llms.txt',
    'Allow: /sitemap.xml',
    'Allow: /og.png',
    'Allow: /icon.svg',
    'Allow: /favicon.ico',
    'Allow: /apple-touch-icon.png',
    'Disallow: /',
    '',
    `Sitemap: ${SITE}/sitemap.xml`,
    '',
  ].join('\n');

// For AI search and agents: a short plain-text map of the site (https://llmstxt.org).
export const llmsTxt = () => `# fleet

> One API and MCP server for agent sandboxes. Fleet starts each pod (a Linux machine an agent can run commands in) on the cheapest sandbox provider you have an account at, and moves to the next one when a provider fails. You bring your own provider accounts; fleet adds nothing to the price.

## When to use fleet

Best-fit jobs:

- Give an AI coding agent its own Linux sandbox through one HTTP or MCP API.
- Use several sandbox providers without writing per-provider code: fleet routes each pod to the cheapest provider you have a key for and moves to the next one when a provider fails.
- Run commands, read and write files, and stop pods programmatically.

How an agent should call it:

1. Send a fleet key as \`Authorization: Bearer fleet_...\`.
2. \`POST /v1/pods\` with \`cpu\` and \`ram\` to start a pod and get its \`id\`.
3. \`POST /v1/pods/{id}/run\` with \`command\` to run a command; use the files calls for files.
4. \`DELETE /v1/pods/{id}\` to stop the pod when done.
5. Or use the same calls as MCP tools at \`/mcp\`.

- [Docs](${SITE}/docs): the HTTP and MCP API with curl, TypeScript and Python examples
- [SKILL.md](${SITE}/SKILL.md): the same as one file an agent can read to set itself up
- [OpenAPI](${SITE}/openapi.json): the API as an OpenAPI 3.1 document
- [Versioning and deprecation](${SITE}/docs#versioning): how /v1 stays compatible and how a sunset is announced
- [Limits](${SITE}/docs#limits): 120 calls a minute, RateLimit headers and Retry-After
- [Developers](${SITE}/developers): the developer portal for keys, the demo and support
- [Pricing](${SITE}/pricing): compare a month of pods across providers
- [Podlytics](${SITE}/podlytics): price, start time and success rate of providers
- [Demo](${SITE}/demo): a recorded run of six agents in six pods at once
- [Source](https://github.com/flisk-sh/fleet): MIT licensed

## Providers

The live list, with each provider's state (working, untested or blocked), is at ${SITE}/v1/prices.
`;

// The embedded images, served by the Worker. The icons come from the delivered src/icon.js and src/icon-512.js.
const TYPES = { 'icon.svg': 'image/svg+xml', 'favicon.ico': 'image/x-icon', 'apple-touch-icon.png': 'image/png', 'icon-512.png': 'image/png', 'og.png': 'image/png' };
const BASE64 = { 'favicon.ico': FAVICON_ICO_BASE64, 'apple-touch-icon.png': TOUCH_PNG_BASE64, 'icon-512.png': ICON_512_PNG_BASE64, 'og.png': ASSETS['og.png'] };
export function assetResponse(name) {
  const headers = { 'content-type': TYPES[name], 'cache-control': 'public, max-age=86400' };
  if (name === 'icon.svg') return new Response(ICON_SVG, { headers });
  const b64 = BASE64[name];
  if (!b64) return null;
  return new Response(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { headers });
}
