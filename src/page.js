// Pages. Warm paper and ink in the spirit of particle.ai, with Flisk touches (dark product bar, green >_ mark,
// status pill, copy box, green buttons) from flisk.sh and inference.flisk.si. Text is set in Flisk Sans (flisk.si); the code font (JetBrains Mono) comes from the same stylesheet.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

import { logoSvg } from './logos.js';
import { STR } from './strings.js';
import { HI_KEY_TEXT, HI_STATUS } from './i18n-hi.js';
import { headTags, HOME, ICON_TAGS, jsonLd, PAGE_PATH, PAGES, SKIP_CSS, SKIP_LINK } from './seo.js';

// One stylesheet from flisk.si declares Flisk Sans (the text typeface) and JetBrains Mono (the code font); the files come from raw.githubusercontent.com.
// ?v=2 is the copy that has the code font; a browser may still hold the ?v=1 copy without it.
export const FLISK_SANS = '<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=2">';
export const FONTS = FLISK_SANS;

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.06'/%3E%3C/svg%3E\")";
// A black noise layer vanishes on a dark page, so dark mode gets the same texture in white at a lower opacity.
const GRAIN_DARK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' fill='%23ffffff' opacity='.05'/%3E%3C/svg%3E\")";

export const CSS = `
.ptag{display:inline-flex;align-items:center;gap:7px;vertical-align:middle;white-space:nowrap}.ptag .plogo{flex-shrink:0}
:root{--paper:#f7f5e4;--card:#fffef6;--ink:#171715;--dim:#57564c;--line:rgba(23,23,21,.14);--green:#16a34a;--glow:#22c55e;--night:#0a0a0e;--grain:${GRAIN};--mono:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;--sans:'Flisk Sans',system-ui,-apple-system,'Segoe UI',sans-serif;--head:var(--sans)}
@media (prefers-color-scheme:dark){
:root{color-scheme:dark;--paper:#161614;--card:#1f1f1c;--ink:#f1efe8;--dim:#a8a598;--line:rgba(241,239,232,.16);--green:#3e9a5e;--glow:#4bb06e;--night:#0a0a0e;--grain:${GRAIN_DARK}}
.st.blocked{background:repeating-linear-gradient(135deg,transparent 0 5px,rgba(241,239,232,.12) 5px 8px)}
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;overflow-x:clip}
body{margin:0;background:var(--paper) var(--grain);color:var(--ink);font:15px/1.55 var(--sans)}
a{color:inherit}
a:focus-visible,button:focus-visible{outline:2px solid var(--green);outline-offset:2px}
.m{font-family:var(--mono);text-transform:uppercase;letter-spacing:.06em;font-size:12px}
.mark{display:inline-grid;flex-shrink:0;place-items:center;width:18px;height:18px;background:var(--glow);color:var(--night);font:500 9px/1 var(--mono)}
.frame{max-width:1240px;margin:0 auto;background:transparent;position:relative}
.top{display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--line);height:60px;padding:0 16px;position:relative}
.top.m{text-transform:none;letter-spacing:0;font:14px/1.3 var(--sans)}
.top .brand{display:flex;align-items:center;padding:0 12px 0 8px;text-decoration:none;font:450 19px/1 var(--head);letter-spacing:-.016em}
.top .swp{display:flex;align-items:center}
.swp span{display:inline-flex;border:1px solid var(--line);border-radius:999px;padding:3px;gap:3px}
.swp a{display:inline-flex;align-items:center;gap:7px;border-radius:999px;padding:5px 11px;text-decoration:none;color:var(--dim);transition:background .15s,color .15s}
.swp a:hover{color:var(--ink)}
.swp a.on{background:var(--ink);color:var(--paper)}
.swp a i{display:none}
.top nav{display:flex;gap:26px;align-items:center;padding:0 20px;margin-left:auto}
.top nav a{position:relative;text-decoration:none;padding:19px 0}
.top nav a::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:2px;background:var(--green);transform:scaleX(0);transform-origin:left;transition:transform .18s}
.top nav a:hover::after,.top nav a[aria-current]::after{transform:scaleX(1)}
.top .cta{display:flex;align-items:center;gap:8px;padding:8px 16px;border:1px solid var(--line);border-radius:999px;color:var(--ink);font-weight:500;text-decoration:none;white-space:nowrap}
.top .cta i{font-style:normal;display:inline-block;transition:transform .18s}.top .cta:hover i{transform:translateX(4px)}.top .cta:hover{border-color:var(--ink)}
.top .lang{position:relative;display:flex;align-items:center;flex-shrink:0;padding:0 14px;white-space:nowrap}
.top .lang summary{list-style:none;display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--ink);cursor:pointer;line-height:1;user-select:none}
.top .lang summary::-webkit-details-marker{display:none}
.top .lang summary:focus-visible{outline:2px solid var(--green);outline-offset:2px}
.top .lang[open] summary{background:var(--ink);color:var(--paper)}
.top .lang svg{flex-shrink:0}
.top .lang-menu{position:absolute;top:calc(100% + 4px);right:14px;z-index:50;min-width:200px;display:grid;gap:2px;padding:6px;background:var(--card);border:1px solid var(--ink);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.12)}
.top .lang-menu a{display:flex;justify-content:space-between;gap:24px;padding:9px 12px;border-radius:8px;color:var(--ink);text-decoration:none;font:14px/1.2 'Flisk Sans',sans-serif;text-transform:none;letter-spacing:0;white-space:nowrap}
.top .lang-menu a:hover,.top .lang-menu a:focus-visible{background:var(--paper)}
.top .lang-menu a[aria-current]{font-weight:600}
.top .lang-menu .ck{color:var(--green)}
@media (prefers-color-scheme:dark){.top .lang summary,.top .lang-menu{border-color:rgba(255,255,255,.2)}.top .lang summary{background:rgba(255,255,255,.06)}}
@media (max-width:1250px){.top .swp a{white-space:nowrap}.top nav{min-width:0;flex:1;overflow-x:auto;scrollbar-width:none;gap:18px}.top nav a{white-space:nowrap}}
.top nav a.spons{font-weight:600}
.sponsor{display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap}.sponsor p{margin:0;max-width:760px}.sponsor .b{white-space:nowrap}
.logo{display:inline-flex;align-items:center;gap:9px;font:450 22px/1 var(--head);letter-spacing:-.016em;text-decoration:none}
.logo .mark{width:26px;height:26px;font-size:12px}
[hidden]{display:none!important}
.b{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:12px 20px;text-decoration:none;background:transparent;color:var(--ink);font:500 15px/1.1 var(--sans);cursor:pointer}
.b:hover{border-color:var(--ink)}
.b.inv{background:#15803d;border-color:#15803d;color:#fff}
.b.inv:hover{background:#166534;border-color:#166534}
.b:disabled{opacity:.5;cursor:wait}
.b.next-cta{--next-cta-angle:0deg;border:2px solid transparent;background:linear-gradient(#15803d,#15803d) padding-box,conic-gradient(from var(--next-cta-angle),#ef4444,#f59e0b,#eab308,#22c55e,#3b82f6,#8b5cf6,#ef4444) border-box;animation:next-cta-spin 3s linear infinite}
.b.next-cta:hover{background:linear-gradient(#166534,#166534) padding-box,conic-gradient(from var(--next-cta-angle),#ef4444,#f59e0b,#eab308,#22c55e,#3b82f6,#8b5cf6,#ef4444) border-box}
@property --next-cta-angle{syntax:'<angle>';initial-value:0deg;inherits:false}
@keyframes next-cta-spin{to{--next-cta-angle:360deg}}
@media (prefers-reduced-motion:reduce){.b.next-cta{animation:none}}
.pill{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--ink);padding:5px 10px;font:11px/1 var(--mono);text-transform:uppercase;letter-spacing:.06em}
.pill i{width:7px;height:7px;border-radius:50%;background:var(--green)}
.st{display:inline-flex;align-items:center;gap:6px;font:10.5px/1 var(--mono);text-transform:uppercase;letter-spacing:.05em;padding:4px 7px;border:1px solid var(--ink);white-space:nowrap;vertical-align:middle}
.st.ok{background:var(--ink);color:var(--paper)}.st.ok i{width:6px;height:6px;border-radius:50%;background:var(--glow)}
.st.untested{color:var(--dim);border-color:var(--dim);border-style:dashed}
.st.blocked{color:var(--ink);border-style:dashed;background:repeating-linear-gradient(135deg,transparent 0 5px,rgba(23,23,21,.09) 5px 8px)}
.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:56px;align-items:center;padding:88px 48px 72px}
h1{font:450 clamp(36px,3.5vw,50px)/1.08 var(--head);letter-spacing:-.016em;margin:0 0 20px;text-wrap:balance}
.lede{font-size:19px;line-height:1.5;max-width:40ch;margin:0 0 30px;color:var(--dim)}
.cmd{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid var(--line);border-radius:14px;background:var(--card);padding:10px 10px 10px 18px;font:14px/1.3 var(--mono);max-width:520px;margin:0 0 14px}
.cmd code::before{content:'$ ';color:var(--dim)}
.cmd code{min-width:0;overflow-wrap:anywhere}.cmd button{flex-shrink:0}
.cmd button{font:500 13px/1 var(--sans);border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--ink);padding:8px 13px;cursor:pointer}
.cta-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.hero .route{box-shadow:0 1px 2px rgba(23,23,21,.05),0 30px 60px -30px rgba(23,23,21,.35);font-size:14px}
.hero .route .head{padding:16px 20px}.hero .route li{padding:13px 20px}.hero .route .foot{padding:16px 20px}.hero .route .st{border:0;background:none;padding:0;color:inherit}
.proof{display:flex;flex-wrap:wrap;align-items:center;gap:14px 28px;padding:18px 48px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);color:var(--dim);font-size:14px}
.proof ul{display:flex;flex-wrap:wrap;gap:12px 24px;list-style:none;margin:0;padding:0;color:var(--ink);font-weight:500}
.proof a{margin-left:auto;padding:4px 0}
.steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-bottom:1px solid var(--line);padding:0 24px}
.steps>div{padding:26px 24px 30px}
.steps>div+div{border-left:1px solid var(--line)}
.steps .m{display:block;color:var(--dim);margin-bottom:10px}
.steps b{display:block;font:600 17px/1.3 var(--sans);margin-bottom:4px}
.steps span{color:var(--dim)}
.sec{padding:88px 48px;border-bottom:1px solid var(--line)}
.sec.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px;align-items:start}
.sec.two>*,.hero>*{min-width:0}
.label{color:var(--dim);margin:0 0 10px}
h2{font:450 clamp(28px,3.2vw,40px)/1.1 var(--head);letter-spacing:-.016em;margin:0 0 18px;text-wrap:balance}
pre{margin:0;border:1px solid var(--line);border-radius:14px;background:var(--card);padding:16px 18px;overflow-x:auto;white-space:pre;font:13px/1.55 var(--mono)}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;min-width:560px;background:var(--card);border:1px solid var(--line)}
th,td{text-align:left;padding:11px 14px;border-bottom:1px solid var(--line);vertical-align:top}
th{font:11px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--dim);font-weight:400}
td.n{font-family:var(--mono);font-variant-numeric:tabular-nums}
.first{background:#15803d;color:#fff;padding:2px 8px;font:11px/1 var(--mono);text-transform:uppercase;letter-spacing:.06em}
p.note{color:var(--dim);margin:14px 0 0;max-width:72ch}
.route{border:1px solid var(--line);border-radius:18px;overflow:hidden;background:var(--card);font:13px/1.4 var(--mono)}
.route .head{display:flex;justify-content:space-between;gap:10px;padding:11px 14px;border-bottom:1px solid var(--line)}
.route .head span:last-child{color:var(--dim)}
.route ol{list-style:none;margin:0;padding:6px 0}
.route li{display:grid;grid-template-columns:22px minmax(0,1fr) 78px 112px;gap:8px;padding:8px 14px;align-items:center;opacity:0;animation:show .01s forwards}
.route li .st{text-align:right}
.route li.fail{color:var(--dim)}.route li.fail span:nth-child(2){text-decoration:line-through}
.route li.idle{color:var(--dim)}
.route li.win{background:var(--night);color:var(--glow)}
.route .foot{border-top:1px solid var(--line);padding:11px 14px;display:flex;justify-content:space-between;gap:10px;opacity:0;animation:show .01s forwards}
@keyframes show{to{opacity:1}}
.foot-grid{display:grid;grid-template-columns:minmax(0,1.6fr) repeat(3,minmax(0,1fr))}
.foot-grid>div{padding:30px 24px 40px;min-height:220px}
.foot-grid>div:first-child{display:flex;flex-direction:column;justify-content:space-between;gap:24px;padding-left:48px}
.foot-grid .m.h{color:var(--dim);display:block;margin-bottom:14px}
.foot-grid a{display:block;text-decoration:none;margin-bottom:9px;font:12px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.05em}
.foot-grid a:not(.b):not(.logo){padding:6px 0;margin-bottom:0}
.foot-grid a:hover{text-decoration:underline}
.foot-grid a.logo{display:inline-flex;font:450 22px/1 var(--head);text-transform:none;letter-spacing:-.016em;margin:0}
.foot-grid a.b{display:inline-block;margin:0}
.legal{background:var(--night);color:#c9c9d1;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:10px 48px;font:11px/1.4 var(--mono);text-transform:uppercase;letter-spacing:.06em}
.legal a{display:inline-block;padding:7px 0;text-decoration:none;margin-right:18px}.legal a:hover{color:#fff}
.msg{padding:80px 48px;border-bottom:1px solid var(--line)}
${SKIP_CSS}
@media (prefers-reduced-motion:reduce){.route li,.route .foot{animation:none;opacity:1}}
@media (max-width:900px){.hero,.sec.two{grid-template-columns:minmax(0,1fr)}.hero{gap:40px;padding-top:48px}.steps{grid-template-columns:1fr 1fr}.steps>div:nth-child(3){border-left:0}.steps>div:nth-child(n+3){border-top:1px solid var(--line)}.foot-grid{grid-template-columns:1fr 1fr}.foot-grid>div:first-child{grid-column:1/-1;padding-left:24px}.foot-grid>div{min-height:0}}
@media (max-width:600px){.hero{padding:32px 16px 40px;gap:32px}h1{font-size:32px}.hero .route{font-size:12.5px}.hero .route .head,.hero .route li,.hero .route .foot{padding-left:14px;padding-right:14px}.lede{font-size:17px;margin-bottom:22px}.top{height:auto;flex-wrap:wrap;padding:0 8px;row-gap:0}.top .brand{height:54px;padding:0 8px}.top nav{order:4;flex:none;width:100%;margin:0;padding:0 8px;gap:18px;border-top:1px solid var(--line);flex-wrap:wrap;column-gap:18px;row-gap:0;overflow:visible}.top nav a{padding:12px 0;white-space:nowrap}.top .cta{margin-left:0;padding:8px 13px}.top .lang{margin-left:auto;height:54px;padding:0 4px}.top .swp{order:3;width:100%;border-top:1px solid var(--line);padding:8px 4px}.swp span{display:flex;width:100%}.swp a{flex:1;justify-content:center;padding:7px 4px}.sec,.msg,.proof{padding-left:16px;padding-right:16px}.sec{padding-top:56px;padding-bottom:56px}.proof a{margin-left:0;width:100%}.steps{grid-template-columns:1fr;padding:0}.steps>div{border-left:0!important;border-top:1px solid var(--line);padding:22px 16px}.steps>div:first-child{border-top:0}.route li{grid-template-columns:18px minmax(0,1fr) 64px}.route li .st{grid-column:2/4;text-align:left}.legal{padding:10px 16px}.foot-grid{grid-template-columns:1fr}}
@media (max-width:900px) and (min-width:601px){.top{height:auto;flex-wrap:wrap}.top .brand{height:56px}.top .lang{margin-left:auto}.top nav{order:4;flex:none;width:100%;margin:0;padding:0 8px;border-top:1px solid var(--line)}.top nav a{padding:12px 0}}
`;

// The shared Flisk product bar (flisk.si/assets/bar.js), the same one every Flisk site loads. It lists the products
// marked bar: true in flisk-sh/flisk.si _data/catalog.yml and marks the current site.
const FLEET_MARK_INNER = "<rect width=\"64\" height=\"64\" rx=\"14\" fill=\"#0b0b0d\"/><rect x=\"10\" y=\"16\" width=\"30\" height=\"6\" rx=\"3\" fill=\"#fbfaf7\" opacity=\".25\"/><rect x=\"10\" y=\"29\" width=\"44\" height=\"6\" rx=\"3\" fill=\"#fbfaf7\" opacity=\".25\"/><rect x=\"10\" y=\"42\" width=\"20\" height=\"6\" rx=\"3\" fill=\"#fbfaf7\" opacity=\".25\"/><rect x=\"42\" y=\"13\" width=\"12\" height=\"12\" rx=\"3\" fill=\"#16a34a\"/><rect x=\"34\" y=\"26\" width=\"12\" height=\"12\" rx=\"3\" fill=\"#16a34a\" opacity=\".6\"/><rect x=\"26\" y=\"39\" width=\"12\" height=\"12\" rx=\"3\" fill=\"#16a34a\" opacity=\".35\"/>";
export const FLEET_MARK = `<svg class="mark" width="26" height="26" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${FLEET_MARK_INNER}</svg>`;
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
    ['https://github.com/flisk-sh/fleet', s.navSource, 'hide'],
    ['https://github.com/sponsors/flisk-sh', s.navSponsor, 'spons'],
  ];
};
export const FLEET_NAV = fleetNav('en');

export const shell = (title, body, extraCss = '', meta = null) => {
const lang = ['nl', 'hi'].includes(meta?.lang) ? meta.lang : 'en';
const s = STR[lang];
const home = HOME[lang];
return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<script defer data-domain="fleet.flisk.si" src="https://flisk.sh/a.js"></script>
<title>${esc(title)}</title>
<meta name="description" content="${esc(meta?.description || (meta?.path && PAGES[meta.path]?.description) || PAGES['/'].description)}">
${meta ? headTags(meta) : `${ICON_TAGS}\n<meta name="robots" content="noindex">`}
${meta?.jsonLd || ''}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f7f5e4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#161614" media="(prefers-color-scheme: dark)">
${FONTS}
<style>${CSS}${extraCss}</style>
</head>
<body>
${SKIP_LINK.replace('Skip to content', s.skip)}
${FLISK_BAR}
<div class="frame">
${topbar({ name: 'Fleet', current: meta?.path, nav: fleetNav(lang), sw: fleetSwitch(lang), cta: ['/console', 'Console'], lang })}
<main id="main">${body}</main>
<footer>
<div class="foot-grid">
<div><a class="logo" href="${home}">${FLEET_MARK}fleet</a><div><a class="b inv" href="/console?section=try" style="display:inline-block;margin:0">${s.footTry}</a></div><span class="m" style="color:var(--dim)">${s.footBeta}</span><span class="m" style="color:var(--dim);display:block;margin-top:10px">${s.langLabel}: ${lang === 'en' ? '<b>English</b>' : '<a href="/?lang=en" hreflang="en" lang="en" style="display:inline;padding:0">English</a>'} · ${lang === 'nl' ? '<b>Nederlands</b>' : '<a href="/nl" hreflang="nl" lang="nl" style="display:inline;padding:0">Nederlands</a>'} · ${lang === 'hi' ? '<b>हिन्दी</b>' : '<a href="/hi/" hreflang="hi" lang="hi" style="display:inline;padding:0">हिन्दी</a>'}</span></div>
<div><span class="m h">${s.footProduct}</span><a href="/pricing">${s.footPricing}</a><a href="/podlytics">Podlytics</a><a href="/docs">Docs</a><a href="/docs#versioning">API versioning</a><a href="/openapi.json">OpenAPI</a><a href="/developers">${s.footDevelopers || 'Developers'}</a><a href="/SKILL.md">SKILL.md</a><a href="/console">Console</a></div>
<div><span class="m h">${s.footFlisk}</span><a href="https://flisk.sh">${s.footCli}</a><a href="https://inference.flisk.si">Inference</a><a href="https://gardener.flisk.si">Gardener</a><a href="https://flisk.si">${s.footAll}</a></div>
<div><span class="m h">${s.footSource}</span><a href="https://github.com/sponsors/flisk-sh">${s.footSponsor}</a><a href="https://github.com/flisk-sh/fleet">${s.footGithub}</a><a href="https://github.com/flisk-sh/fleet/issues">${s.footBug}</a><a href="https://github.com/flisk-sh/fleet#what-fleet-stores">${s.footStores}</a></div>
</div>
<div class="legal"><span><a href="https://github.com/flisk-sh/fleet/blob/main/LICENSE">${s.legalLicence}</a><a href="https://github.com/sponsors/flisk-sh">${s.legalSponsor}</a><a href="https://flisk.si/about/">About</a><a href="https://flisk.si/contact/">Contact</a><a href="https://flisk.si/privacy/">Privacy</a><a href="https://github.com/flisk-sh/fleet#what-fleet-stores">${s.footStores}</a></span><span>fleet.flisk.si</span></div>
</div>
</footer>
${COPY_JS.replace("'Copy failed'", `'${s.copyFailed || 'Copy failed'}'`).replaceAll("'Copy'", `'${s.copy}'`).replace("'Copied'", `'${s.copied}'`)}
</body></html>`;
};

const money = (n, lang = 'en') => (n === null || n === undefined ? STR[lang].notOffered : `$${n.toFixed(3)}`);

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

// A worked example of one start: the real price order, the cheapest failing so the fallback shows. Labelled as an example.
function routeExample(prices, lang = 'en') {
  const s = STR[lang];
  const offered = exampleLanes(prices);
  const lines = offered
    .map((p, i) => {
      const cls = i === 0 ? 'fail' : i === 1 ? 'win' : 'idle';
      const st = i === 0 ? s.st401 : i === 1 ? s.stStarted : s.stNotNeeded;
      const mark = i === 0 ? '×' : i === 1 ? '●' : '·';
      return `<li class="${cls}" style="animation-delay:${0.35 + i * 0.45}s"><span>${mark}</span><span style="display:inline-flex;align-items:center;gap:8px">${logoSvg(p.provider, p.label, 18)}${esc(p.label)}</span><span>${money(p.pricePerHour, lang)}</span><span class="st">${st}</span></li>`;
    })
    .join('');
  return `<div class="route" role="img" aria-label="${esc(s.exampleAria)}">
<div class="head"><span>POST /v1/pods · 2 vCPU · 4 GB</span><span>${s.exampleTag}</span></div>
<ol>${lines}</ol>
<div class="foot" style="animation-delay:${0.35 + offered.length * 0.45}s"><span>${s.exampleFoot}</span><span>201</span></div>
</div>`;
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

// The standard free-key button: GitHub sign-in (extra params are ignored by /auth/start), back to the keys page. utm_* are read by analytics.flisk.si.
const KEY_CTA = '/auth/start?next=' + encodeURIComponent('/console?section=keys') + '&utm_source=fleet&utm_medium=cta&utm_campaign=free-key';

const KEY_TEXT = { en: ['Get a free API key', 'No card. Sign in with GitHub.'], nl: ['Haal een gratis API-sleutel op', 'Geen kaart. Log in met GitHub.'], hi: HI_KEY_TEXT };

export function homePage({ origin, prices, size, lang = 'en' }) {
  const s = STR[lang];
  const a = (href) => (text) => `<a href="${href}">${text}</a>`;
  const working = prices.filter((p) => p.status === 'working').length;
  const more = prices.length - working;
  // Providers nobody can start today (down, card, invitation) go last and get no route slot.
  const usable = prices.filter((p) => p.status !== 'blocked');
  const ordered = [...usable, ...prices.filter((p) => p.status === 'blocked')];
  const rows = ordered
    .map((p, i) => {
      const slot = p.status === 'blocked' || p.pricePerHour === null ? '' : i === 0 ? `<span class="first">${s.first}</span>` : i + 1;
      return `<tr><td><span style="display:inline-flex;align-items:center;gap:10px">${logoSvg(p.provider, p.label, 22)}${esc(p.label)}</span></td><td>${statusTag(p, lang)}</td><td class="n">${money(p.pricePerHour, lang)}${smallerTag(p)}</td><td>${slot}</td><td>${esc(p.note)}</td></tr>`;
    })
    .join('');
  return shell(
    s.title,
    `<section class="hero">
<div>
<h1>${s.h1}</h1>
<p class="lede">${s.lede}</p>
<div class="cta-row"><a class="b inv next-cta" data-next-cta href="${KEY_CTA}">${KEY_TEXT[lang][0]}</a><a class="b" href="/demo">${s.ctaRace}</a></div>
<p class="note">${KEY_TEXT[lang][1]}</p>
</div>
${routeExample(prices, lang)}
</section>

<div class="proof">
<span>${s.testedOn}</span>
<ul>${prices.filter((p) => p.status === 'working').map((p) => `<li><span class="ptag">${logoSvg(p.provider, p.label, 18)}${esc(p.label)}</span></li>`).join('')}</ul>
<a href="#prices">${s.pill(stateCounts(prices, lang))}</a>
</div>

<section class="sec two">
<div>
<h2>${s.agentH2}</h2>
<p class="lede">${s.heroNote} <a href="/docs">${s.ctaDocs}</a></p>
</div>
<div class="cmd"><code>set up ${esc(origin.replace(/^https?:\/\//, ''))}/SKILL.md</code><button type="button" data-copy="set up ${esc(origin)}/SKILL.md">${s.copy}</button></div>
</section>

<div class="steps">
<div><span class="m">${s.s1k}</span><b>${s.s1b}</b><span>${s.s1t((t) => `<a href="/console?section=keys">${t.replace(/>/g, '&gt;')}</a>`)}</span></div>
<div><span class="m">${s.s2k}</span><b>${s.s2b}</b><span>${s.s2t(a('/console?section=providers'), esc(prices.filter((p) => p.status === 'working').map((p) => p.label).join(lang === 'nl' ? ' of ' : ' or ')), more)}</span></div>
<div><span class="m">${s.s3k}</span><b>${s.s3b}</b><span>${s.s3t}</span></div>
<div><span class="m">${s.s4k}</span><b>${s.s4b}</b><span>${s.s4t}</span></div>
</div>

<section class="sec two">
<div>
<h2>${s.routeH2}</h2>
<p class="lede">${s.routeLede}</p>
<p class="note">${s.f3t}</p>
</div>
<pre>curl -X POST ${esc(origin)}/v1/pods \\
  -H "Authorization: Bearer fleet_..." \\
  -H "X-E2B-Key: ..." -H "X-Daytona-Key: ..." \\
  -d '{"cpu":2,"ram":4}'</pre>
</section>

<section class="sec" id="prices">
<h2>${s.pricesH2}</h2>
<p class="note" style="margin:0 0 20px">${s.pricesLabel(size.cpu, size.ram)}</p>
<div class="scroll"><table>
<tr><th>${s.thProvider}</th><th>${s.thStatus}</th><th>${s.thPrice}</th><th>${s.thRoute}</th><th>${s.thNote}</th></tr>
${rows}
</table></div>
<p class="note">${s.pricesNote(a('https://github.com/flisk-sh/fleet/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22'))}</p>
</section>

<section class="sec" id="api">
<h2>${s.apiH2}</h2>
<div class="scroll"><table>
<tr><th>${s.thCall}</th><th>${s.thBody}</th><th>${s.thReturns}</th></tr>
<tr><td class="n">POST /v1/pods</td><td>cpu, ram, provider?, order?</td><td>id, provider, pricePerHour, failed</td></tr>
<tr><td class="n">POST /v1/pods/:id/run</td><td>command, cwd?, env?, timeout?</td><td>stdout, stderr, exitCode, timedOut</td></tr>
<tr><td class="n">PUT /v1/pods/:id/files</td><td>path, content, encoding?</td><td>path, bytes</td></tr>
<tr><td class="n">GET /v1/pods/:id/files?path=</td><td></td><td>content, encoding, bytes</td></tr>
<tr><td class="n">GET /v1/pods</td><td></td><td>${s.apiReturnsList}</td></tr>
<tr><td class="n">DELETE /v1/pods/:id</td><td></td><td>${s.apiReturnsStop}</td></tr>
<tr><td class="n">GET /v1/prices</td><td></td><td>${s.apiReturnsPrices}</td></tr>
</table></div>
<p class="note">${s.apiNote(esc(prices.map((p) => p.keyHeader).filter(Boolean).join(', ')))}</p>
</section>

<section class="sec two" id="mcp">
<div>
<h2>${s.mcpH2}</h2>
<p class="lede" style="font-size:16px">${s.mcpLede}</p>
</div>
<pre>{ "mcpServers": { "fleet": {
    "type": "http",
    "url": "${esc(origin)}/mcp",
    "headers": { "Authorization": "Bearer fleet_...", "X-E2B-Key": "..." }
} } }</pre>
</section>

<section class="sec sponsor" id="sponsor">
<p>${s.sponsor}</p>
<a class="b inv" href="https://github.com/sponsors/flisk-sh">${s.sponsorCta}</a>
</section>`,
    '',
    { path: PAGE_PATH[lang], lang, title: s.title, description: s.description, jsonLd: jsonLd(lang) },
  );
}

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
:root{color-scheme:light dark;--paper:#f7f5e4;--ink:#171715}
@media (prefers-color-scheme:dark){:root{--paper:#161614;--ink:#f1efe8}}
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
