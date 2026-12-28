// Pages. The look that Fleet shares with the other Flisk product sites (docs/adr/fleet-looks-like-one-flisk-family.md): light paper,
// thin lines, black buttons and one green. The home page is in home.js. Text is set in Flisk Sans (flisk.si); the code font (JetBrains Mono) comes from the same stylesheet.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

import { STR } from './strings.js';
import { HI_STATUS } from './i18n-hi.js';
import { headTags, HOME, ICON_TAGS, PAGES, SKIP_CSS, SKIP_LINK } from './seo.js';

// One stylesheet from flisk.si declares Flisk Sans (the text typeface) and JetBrains Mono (the code font); the files come from raw.githubusercontent.com.
// ?v=2 is the copy that has the code font; a browser may still hold the ?v=1 copy without it.
export const FLISK_SANS = '<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=2">';
export const FONTS = FLISK_SANS;

export const CSS = `
.ptag{display:inline-flex;align-items:center;gap:7px;vertical-align:middle;white-space:nowrap}.ptag .plogo{flex-shrink:0}
:root{--paper:#fcfbf8;--alt:#f4f3ee;--card:#fff;--ink:#12130f;--dim:#54574d;--line:#e3e1d8;--dot:#d9d6cb;--rule:#c9c7bd;--green:#15803d;--soft:#edf7ef;--bad:#b93a24;--glow:#22c55e;--night:#0c0c0d;--mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;--sans:'Flisk Sans',system-ui,-apple-system,'Segoe UI',sans-serif;--head:var(--sans)}
@media (prefers-color-scheme:dark){
:root{color-scheme:dark;--paper:#10110f;--alt:#161815;--card:#1c1f1b;--ink:#f2f2ea;--dim:#b0b3a7;--line:#2b2e29;--dot:#2c302a;--rule:#41453d;--green:#5fcf86;--soft:#17301f;--bad:#ff8d77;--glow:#4bb06e;--night:#0c0c0d}
.st.blocked{background:repeating-linear-gradient(135deg,transparent 0 5px,rgba(241,239,232,.12) 5px 8px)}
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;overflow-x:clip;scroll-padding-top:64px}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 var(--sans)}
a{color:inherit}
a:focus-visible,button:focus-visible{outline:2px solid var(--green);outline-offset:2px}
.m{font-family:var(--mono);text-transform:uppercase;letter-spacing:.06em;font-size:12px}
.mark{display:inline-grid;flex-shrink:0;place-items:center;width:18px;height:18px;background:var(--glow);color:var(--night);font:500 9px/1 var(--mono)}
main{display:block;max-width:1232px;margin:0 auto;border-inline:1px solid var(--line)}
.top{display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--line);height:64px;padding:0 max(16px,calc((100% - 1232px)/2));position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--paper) 86%,transparent);backdrop-filter:blur(16px)}
.top.m{text-transform:none;letter-spacing:0;font:14px/1.3 var(--sans)}
.top .brand{display:flex;align-items:center;padding:0 12px 0 8px;text-decoration:none;font:450 19px/1 var(--head);letter-spacing:-.016em}
.top .swp{display:flex;align-items:center}
.swp span{display:inline-flex;border:1px solid var(--line);border-radius:999px;padding:3px;gap:3px}
.swp a{display:inline-flex;align-items:center;gap:7px;border-radius:999px;padding:5px 11px;text-decoration:none;color:var(--dim);transition:background .15s,color .15s}
.swp a:hover{color:var(--ink)}
.swp a.on{background:var(--ink);color:var(--paper)}
.swp a i{display:none}
.top nav{display:flex;gap:26px;align-items:center;padding:0 20px;margin-left:auto}
.top nav a{position:relative;text-decoration:none;padding:21px 0}
.top nav a::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:2px;background:var(--green);transform:scaleX(0);transform-origin:left;transition:transform .18s}
.top nav a:hover::after,.top nav a[aria-current]::after{transform:scaleX(1)}
.top .cta{display:flex;align-items:center;gap:8px;padding:9px 16px;border:1px solid var(--ink);border-radius:9px;background:var(--ink);color:var(--paper);font-weight:500;text-decoration:none;white-space:nowrap}
.top .cta i{font-style:normal;display:inline-block;transition:transform .18s}.top .cta:hover i{transform:translateX(4px)}
.top .lang{position:relative;display:flex;align-items:center;flex-shrink:0;padding:0 14px;white-space:nowrap}
.top .lang summary{list-style:none;display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--ink);cursor:pointer;line-height:1;user-select:none}
.top .lang summary::-webkit-details-marker{display:none}
.top .lang summary:focus-visible{outline:2px solid var(--green);outline-offset:2px}
.top .lang[open] summary{background:var(--ink);color:var(--paper)}
.top .lang svg{flex-shrink:0}
.top .lang-menu{position:absolute;top:calc(100% + 4px);right:14px;z-index:50;min-width:200px;display:grid;gap:2px;padding:6px;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.12)}
.top .lang-menu a{display:flex;justify-content:space-between;gap:24px;padding:9px 12px;border-radius:8px;color:var(--ink);text-decoration:none;font:14px/1.2 'Flisk Sans',sans-serif;text-transform:none;letter-spacing:0;white-space:nowrap}
.top .lang-menu a:hover,.top .lang-menu a:focus-visible{background:var(--paper)}
.top .lang-menu a[aria-current]{font-weight:600}
.top .lang-menu .ck{color:var(--green)}
@media (prefers-color-scheme:dark){.top .lang summary,.top .lang-menu{border-color:rgba(255,255,255,.2)}.top .lang summary{background:rgba(255,255,255,.06)}}
@media (max-width:1250px){.top .swp a{white-space:nowrap}.top nav{min-width:0;flex:1;overflow-x:auto;scrollbar-width:none;gap:18px}.top nav a{white-space:nowrap}}
.top nav a.spons{font-weight:600}
.logo{display:inline-flex;align-items:center;gap:9px;font:450 22px/1 var(--head);letter-spacing:-.016em;text-decoration:none}
.logo .mark{width:26px;height:26px;font-size:12px}
[hidden]{display:none!important}
.b{display:inline-block;border:1px solid var(--line);border-radius:11px;padding:12px 20px;text-decoration:none;background:var(--card);color:var(--ink);font:500 15px/1.1 var(--sans);cursor:pointer}
.b:hover{border-color:var(--ink)}
.b.inv{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.b.inv:hover{opacity:.86}
.b:disabled{opacity:.5;cursor:wait}
.b.next-cta{--next-cta-angle:0deg;border:2px solid transparent;background:linear-gradient(var(--ink),var(--ink)) padding-box,conic-gradient(from var(--next-cta-angle),#ef4444,#f59e0b,#eab308,#22c55e,#3b82f6,#8b5cf6,#ef4444) border-box;animation:next-cta-spin 3s linear infinite}
.b.next-cta:hover{background:linear-gradient(var(--ink),var(--ink)) padding-box,conic-gradient(from var(--next-cta-angle),#ef4444,#f59e0b,#eab308,#22c55e,#3b82f6,#8b5cf6,#ef4444) border-box}
@property --next-cta-angle{syntax:'<angle>';initial-value:0deg;inherits:false}
@keyframes next-cta-spin{to{--next-cta-angle:360deg}}
@media (prefers-reduced-motion:reduce){.b.next-cta{animation:none}}
.pill{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--ink);padding:5px 10px;font:11px/1 var(--mono);text-transform:uppercase;letter-spacing:.06em}
.pill i{width:7px;height:7px;border-radius:50%;background:var(--green)}
.st{display:inline-flex;align-items:center;gap:6px;font:10.5px/1 var(--mono);text-transform:uppercase;letter-spacing:.05em;padding:4px 7px;border:1px solid var(--ink);white-space:nowrap;vertical-align:middle}
.st.ok{background:var(--ink);color:var(--paper)}.st.ok i{width:6px;height:6px;border-radius:50%;background:var(--glow)}
.st.untested{color:var(--dim);border-color:var(--dim);border-style:dashed}
.st.blocked{color:var(--ink);border-style:dashed;background:repeating-linear-gradient(135deg,transparent 0 5px,rgba(23,23,21,.09) 5px 8px)}
h1{font:450 clamp(36px,3.5vw,50px)/1.08 var(--head);letter-spacing:-.016em;margin:0 0 20px;text-wrap:balance}
.lede{font-size:19px;line-height:1.5;max-width:40ch;margin:0 0 30px;color:var(--dim)}
.cmd{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid var(--line);border-radius:14px;background:var(--card);padding:10px 10px 10px 18px;font:14px/1.3 var(--mono);max-width:520px;margin:0 0 14px}
.cmd code::before{content:'$ ';color:var(--dim)}
.cmd code{min-width:0;overflow-wrap:anywhere}.cmd button{flex-shrink:0}
.cmd button{font:500 13px/1 var(--sans);border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--ink);padding:8px 13px;cursor:pointer}
.cta-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.sec{padding:88px 48px;border-bottom:1px solid var(--line)}
.sec.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px;align-items:start}
.sec.two>*{min-width:0}
.label{color:var(--dim);margin:0 0 10px}
h2{font:450 clamp(28px,3.2vw,40px)/1.1 var(--head);letter-spacing:-.016em;margin:0 0 18px;text-wrap:balance}
pre{margin:0;border:1px solid var(--line);border-radius:14px;background:var(--card);padding:16px 18px;overflow-x:auto;white-space:pre;font:13px/1.55 var(--mono)}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;min-width:560px;background:var(--card);border:1px solid var(--line)}
th,td{text-align:left;padding:11px 14px;border-bottom:1px solid var(--line);vertical-align:top}
th{font:11px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--dim);font-weight:400}
td.n{font-family:var(--mono);font-variant-numeric:tabular-nums}
.first{background:var(--soft);color:var(--green);border-radius:5px;padding:2px 8px;font:11px/1 var(--mono);text-transform:uppercase;letter-spacing:.06em}
p.note{color:var(--dim);margin:14px 0 0;max-width:72ch}
.more{max-width:1232px;margin:0 auto;padding:28px 48px 8px;display:flex;flex-wrap:wrap;gap:2px 22px;font-size:14px;color:var(--dim)}
.more a{text-decoration:none;padding:7px 0}.more a:hover{color:var(--ink);text-decoration:underline}
.msg{padding:80px 48px;border-bottom:1px solid var(--line)}
${SKIP_CSS}
@media (max-width:900px){.sec.two{grid-template-columns:minmax(0,1fr)}.top{position:static}html{scroll-padding-top:0}}
@media (max-width:600px){main{border:0}h1{font-size:32px}.lede{font-size:17px;margin-bottom:22px}.top{height:auto;flex-wrap:wrap;padding:0 8px;row-gap:0}.top .brand{height:54px;padding:0 8px}.top nav{order:4;flex:none;width:100%;margin:0;padding:0 8px;gap:18px;border-top:1px solid var(--line);flex-wrap:wrap;column-gap:18px;row-gap:0;overflow:visible}.top nav a{padding:12px 0;white-space:nowrap}.top .cta{margin-left:0;padding:8px 13px}.top .lang{margin-left:auto;height:54px;padding:0 4px}.top .swp{order:3;width:100%;border-top:1px solid var(--line);padding:8px 4px}.swp span{display:flex;width:100%}.swp a{flex:1;justify-content:center;padding:7px 4px}.sec,.msg,.more{padding-left:16px;padding-right:16px}.sec{padding-top:56px;padding-bottom:56px}}
@media (max-width:900px) and (min-width:601px){.top{height:auto;flex-wrap:wrap}.top .brand{height:56px}.top .lang{margin-left:auto}.top nav{order:4;flex:none;width:100%;margin:0;padding:0 8px;border-top:1px solid var(--line)}.top nav a{padding:12px 0}}
`;

// The shared Flisk product bar (flisk.si/assets/bar.js), the same one every Flisk site loads. It lists the products
// marked bar: true in flisk-sh/flisk.si _data/catalog.yml and marks the current site.
export const FLISK_BAR = '<script src="https://flisk.si/assets/bar.js" data-product="Fleet" data-icon="fleet" data-accent="#16a34a" data-free-key data-key-url="/console?section=keys" data-text="One key and one balance for agent sandboxes." defer></script>';

const COPY_JS = `<script>document.querySelectorAll('[data-copy]').forEach(b=>b.addEventListener('click',()=>navigator.clipboard.writeText(b.dataset.copy).then(()=>{b.textContent='Copied';setTimeout(()=>{b.textContent='Copy'},1500)}).catch(()=>{b.textContent='Copy failed';setTimeout(()=>{b.textContent='Copy'},1500)})))</script>`;


// The standard second-level header shared by the Flisk product sites (fleet, host): brand name (wordmark only, the org bar above carries the icon) on the left,
// mono nav on the right, green call-to-action. nav items: [href, label, extra class]. Keep in step with flisk-sh/host src/page.js.
export const topbar = ({ name, nav, cta, sw = [], current = '', lang = 'en' }) =>
  `<div class="top m"><a class="brand" href="${HOME[lang] || '/'}" aria-label="${esc(name)} ${STR[lang].homeAria}"><b>${esc(name)}</b></a>` +
  (sw.length ? `<div class="swp"><span aria-label="${esc(STR[lang].switchAria)}">${sw.map(([href, label, on]) => `<a${on ? ' class="on" aria-current="true"' : ''} href="${esc(href)}"><i></i>${esc(label)}</a>`).join('')}</span></div>` : '') +
  `<nav aria-label="${esc(name)}">${nav.map(([href, label, cls = '']) => `<a${cls ? ` class="${cls}"` : ''} href="${esc(href)}"${href === current ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>` +
  `<span data-flisk-login hidden></span>` +
  langPicker(lang) +
  `<a class="cta" href="${esc(cta[0])}">${esc(cta[1])} <i aria-hidden="true">→</i></a></div>`;
// The languages this site serves, in order (English first). Only the home page is translated, so every row goes to that
// language's home page; English uses ?lang=en when the page is in another language, because / follows the visitor.
export const LANG_OPTIONS = [
  ['en', 'English', 'EN'],
  ['nl', 'Nederlands', 'NL'],
  ['hi', 'हिन्दी', 'HI'],
];
const langHref = (code, current) => (code === 'en' && current !== 'en' ? '/?lang=en' : HOME[code]);
// Escape and a click elsewhere close the menu. A click on a row keeps the language for every flisk.si site (flisk-sh/.github
// ADR 0017): the older cookies of this host go first.
const LANG_JS = "<script>(function(){var d=document.querySelector('[data-lang-picker]');if(!d)return;document.addEventListener('keydown',function(e){if(e.key==='Escape'&&d.open){d.open=false;d.querySelector('summary').focus()}});document.addEventListener('click',function(e){if(d.open&&!d.contains(e.target))d.open=false;var a=e.target.closest&&e.target.closest('[data-lang-picker] a[hreflang]');if(!a)return;document.cookie='fleet_lang=; Path=/; Max-Age=0';var s=/(^|\\.)flisk\\.si$/.test(location.hostname);if(s)document.cookie='flisk_lang=; Path=/; Max-Age=0';document.cookie='flisk_lang='+a.getAttribute('hreflang')+'; Path=/; Max-Age=31536000; SameSite=Lax'+(s?'; Domain=.flisk.si':'')+(location.protocol==='https:'?'; Secure':'')})})()</script>";
// The language pill: a globe and the current short label. It opens a menu with one row per language. A real details/summary, so it works without JS.
export const langPicker = (lang = 'en') => {
  const cur = LANG_OPTIONS.find(([c]) => c === lang) || LANG_OPTIONS[0];
  const rows = LANG_OPTIONS.map(([code, name]) => {
    const on = code === lang;
    return '<a href="' + esc(langHref(code, lang)) + '" hreflang="' + code + '" lang="' + code + '"' + (on ? ' aria-current="true"' : '') + '><span>' + esc(name) + '</span><span class="ck" aria-hidden="true">' + (on ? '✓' : '') + '</span></a>';
  }).join('');
  return '<details class="lang" data-lang-picker>' +
    '<summary aria-label="Language"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 3 2.6 15 0 18M12 3c-2.6 3-2.6 15 0 18"/></svg>' +
    '<span>' + esc(cur[2]) + '</span></summary><div class="lang-menu">' + rows + '</div></details>' + LANG_JS;
};
// The product switch: fleet, its podlytics page and host (free places to run a fleet pod). Same on all three pages.
export const fleetSwitch = (lang = 'en') => [
  [HOME[lang] || '/', 'fleet', true],
  ['/podlytics', 'podlytics'],
  ['https://host.flisk.si', 'host'],
];
export const FLEET_SWITCH = fleetSwitch('en');
export const fleetNav = (lang = 'en') => {
  const s = STR[lang];
  return [
    ['/demo', s.navDemo],
    ['/pricing', s.navPricing],
    ['/docs', s.navDocs],
    ['/docs#mcp', 'MCP'],
    ['https://github.com/sponsors/flisk-sh', s.navSponsor, 'spons'],
  ];
};
export const FLEET_NAV = fleetNav('en');

// The shared Flisk footer (flisk.si/assets/footer.js) closes every page. It lists the products, so what is Fleet's own goes above it.
export const FLISK_FOOTER = '<script src="https://flisk.si/assets/footer.js" defer></script>';
const moreLinks = (s) => [
  ['/docs', 'Docs'],
  ['/docs#versioning', 'API versioning'],
  ['/openapi.json', 'OpenAPI'],
  ['/developers', s.footDevelopers],
  ['/SKILL.md', 'SKILL.md'],
  ['/podlytics', 'Podlytics'],
  ['https://github.com/flisk-sh/fleet', s.footGithub],
  ['https://github.com/flisk-sh/fleet/issues', s.footBug],
  ['https://github.com/flisk-sh/fleet#what-fleet-stores', s.footStores],
  ['https://github.com/flisk-sh/fleet/blob/main/LICENSE', s.legalLicence],
];

export const shell = (title, body, extraCss = '', meta = null) => {
const lang = ['nl', 'hi'].includes(meta?.lang) ? meta.lang : 'en';
const s = STR[lang];
return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<script src="/api/trace.js"></script>
<meta name="viewport" content="width=device-width,initial-scale=1">
<script defer data-domain="fleet.flisk.si" src="https://flisk.sh/a.js"></script>
<title>${esc(title)}</title>
<meta name="description" content="${esc(meta?.description || (meta?.path && PAGES[meta.path]?.description) || PAGES['/'].description)}">
${meta ? headTags(meta) : `${ICON_TAGS}\n<meta name="robots" content="noindex">`}
${meta?.jsonLd || ''}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#fcfbf8" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#10110f" media="(prefers-color-scheme: dark)">
${FONTS}
<style>${CSS}${extraCss}</style>
${meta?.head || ''}
</head>
<body>
${SKIP_LINK.replace('Skip to content', s.skip)}
${FLISK_BAR}
${topbar({ name: 'Fleet', current: meta?.path, nav: fleetNav(lang), sw: fleetSwitch(lang), cta: ['/console', 'Console'], lang })}
<main id="main">${body}</main>
<nav class="more" aria-label="${esc(s.moreAria)}">${moreLinks(s).map(([href, label]) => `<a href="${href}">${label}</a>`).join('')}</nav>
${FLISK_FOOTER}
${COPY_JS.replace("'Copy failed'", `'${s.copyFailed || 'Copy failed'}'`).replaceAll("'Copy'", `'${s.copy}'`).replace("'Copied'", `'${s.copied}'`)}
</body></html>`;
};

export const money = (n, lang = 'en') => (n === null || n === undefined ? STR[lang].notOffered : `$${n.toFixed(3)}`);

// The real size, where a provider gives less than what the table is about.
export const smallerTag = (p) => (p.smaller && p.pricePerHour !== null ? ` <small>${p.cpu} vCPU · ${p.ram} GB</small>` : '');

// The four lanes the pictures show: the cheapest provider that is not working fails, a working one starts the pod,
// so the example never claims a start on a provider fleet has not run for real.
export function exampleLanes(prices) {
  const offered = prices.filter((p) => p.pricePerHour !== null && !p.smaller);
  const win = offered.find((p) => p.status === 'working');
  if (!win) return offered.slice(0, 4);
  const fail = offered.find((p) => p !== win);
  return [fail, win, ...offered.filter((p) => p !== win && p !== fail)].filter(Boolean).slice(0, 4);
}

// Three states, see providerState() in route.js. The tooltip says what is missing.
export const statusTag = (p, lang = 'en') => {
  const tip =
    p.status === 'working'
      ? `Run end to end on a real ${p.label} account on ${p.tested || ''}`
      : p.status === 'blocked'
        ? p.blocker || ''
        : 'Built from the provider\'s docs and tested against fake replies. Should work; waiting for a test on a real account.';
  return `<span class="st ${p.status === 'working' ? 'ok' : p.status}" title="${esc(tip)}">${p.status === 'working' ? '<i></i>' : ''}${esc(lang === 'hi' ? HI_STATUS[p.status] || p.stateLabel : lang === 'nl' ? { working: 'Werkt', untested: 'Niet getest', blocked: 'Geblokkeerd' }[p.status] || p.stateLabel :p.stateLabel || (p.status === 'working' ? 'Working' : 'Untested'))}</span>`;
};

// "2 working · 5 untested · 4 blocked", leaving out a state nobody is in.
export const stateCounts = (prices, lang = 'en') =>
  ['working', 'untested', 'blocked']
    .map((k) => [k, prices.filter((p) => p.status === k).length])
    .filter(([, n]) => n)
    .map(([k, n]) => `${n} ${STR[lang].states[k]}`)
    .join(' · ');

export function messagePage(title, text) {
  return shell(`${title} · fleet`,`<section class="msg"><p class="m label">fleet</p><h1 style="font-size:clamp(40px,6vw,72px)">${esc(title)}</h1><p class="lede">${esc(text)}</p><div class="cta-row" style="margin-top:24px"><a class="b" href="/">Back home</a></div></section>`);
}

export function notFoundPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found · fleet</title>
${ICON_TAGS}
${FLISK_SANS}
<style>
:root{color-scheme:light dark;--paper:#fcfbf8;--ink:#12130f}
@media (prefers-color-scheme:dark){:root{--paper:#10110f;--ink:#f2f2ea}}
body{margin:0;background:var(--paper);color:var(--ink);font:1rem/1.5 'Flisk Sans','Segoe UI',sans-serif}
main{max-width:52rem;margin:0 auto;padding:clamp(6rem,14vw,10rem) 1.5rem 2rem}
h1{margin:0 0 1.25rem;font:450 clamp(2.5rem,7vw,4.5rem)/1.05 'Flisk Sans',Georgia,serif;letter-spacing:-.016em}
.home{display:inline-block;padding:.5rem 0;color:inherit;text-underline-offset:.2em}
${SKIP_CSS}
</style>
</head>
<body>
${SKIP_LINK}
<main id="main" tabindex="-1">
<h1>Page not found</h1>
<a class="home" href="/">Back home</a>
</main>
</body>
</html>`;
}
