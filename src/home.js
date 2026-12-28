// The home page (docs/adr/fleet-looks-like-one-flisk-family.md). Everything on it is in the HTML; web/assets/home/ adds the look,
// the motion and the 3D mark, so the page reads the same without scripts. Every number comes from the price table or the recorded race.
import { RECORDED } from './demo-recorded.js';
import { HOME_ASSETS } from './home-assets.js';
import { HI_KEY_TEXT } from './i18n-hi.js';
import { logoSvg } from './logos.js';
import { esc, exampleLanes, money, shell, smallerTag, stateCounts, statusTag } from './page.js';
import { jsonLd, PAGE_PATH } from './seo.js';
import { STR } from './strings.js';

// The standard free-key button: GitHub sign-in (extra params are ignored by /auth/start), back to the keys page. utm_* are read by analytics.flisk.si.
const KEY_CTA = '/auth/start?next=' + encodeURIComponent('/console?section=keys') + '&utm_source=fleet&utm_medium=cta&utm_campaign=free-key';
const KEY_TEXT = { en: ['Get a free API key', 'No card. Sign in with GitHub.'], nl: ['Haal een gratis API-sleutel op', 'Geen kaart. Log in met GitHub.'], hi: HI_KEY_TEXT };

const logo = (id, label) => `<span class="logo">${logoSvg(id, label, 22).replace(/alt="[^"]*"/, 'alt=""').replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"')}</span>`;
const secs = (ms) => (ms / 1000).toFixed(1);

// The providers in the picture: the cheapest one that Fleet has not run for real fails, and every one it has run follows in route
// order. So the example never claims a start on a provider without a real run. One that only has
// a smaller computer than the example asks for is left out.
export function heroRows(prices) {
  const working = prices.filter((p) => p.status === 'working' && p.pricePerHour !== null && !p.smaller);
  const fail = exampleLanes(prices).find((p) => p.status !== 'working');
  return [fail, ...working].filter(Boolean);
}

function hero(s, lang, prices) {
  const rows = heroRows(prices);
  const win = rows.findIndex((p) => p.status === 'working');
  const say = (t, p, n) => t.replace('{p}', `<b>${esc(p)}</b>`).replace('{n}', n);
  const data = { ask: s.sayAsk, first: s.sayFirst, moved: s.sayMoved, none: s.sayNone, fail: s.st401, ok: s.stStarted, idle: s.stNotNeeded };
  return `<section class="hero"><div class="wrap"><div class="stage" id="stage" data-text="${esc(JSON.stringify(data))}"><svg class="wires" aria-hidden="true"></svg>
<div class="copy"><h1>${s.h1}</h1>
<p class="lede">${s.lede}</p>
<div class="acts"><a class="b inv next-cta" data-next-cta href="${KEY_CTA}">${KEY_TEXT[lang][0]}</a><a class="b" href="/demo">${s.ctaRace}</a></div>
<p class="small">${KEY_TEXT[lang][1]}</p></div>
<div class="flow"><div class="node"><span class="ball" id="app"><svg width="38" height="38" viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 10 4 17l7 7M23 10l7 7-7 7M19 7l-4 20"/></svg></span><b>${s.heroAgent}</b><span class="cap">${s.heroAny}</span></div><span class="key" id="key"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="11" cy="5" r="3.2"/><path d="m8.6 7.4-6 6M4.6 11.4l2 2"/></svg><span>${s.heroKey}</span></span><span class="tile" id="tile"><img src="/icon.svg" width="120" height="120" alt=""></span></div>
<p class="say" id="say">${win > 0 ? say(s.sayMoved, rows[win].label, win) : win === 0 ? say(s.sayFirst, rows[0].label, 0) : s.sayAsk}</p>
<div class="pods"><ul id="pods" aria-label="${esc(s.heroRows)}">${rows
    .map((p, i) => `<li><button type="button" class="pod ${i < win ? 'bad' : i === win ? 'ok' : ''}" aria-pressed="${i < win}">${logo(p.provider, p.label)}<b>${esc(p.label)}</b><span class="p">${money(p.pricePerHour, lang)}</span><span class="r">${i < win ? s.st401 : i === win ? s.stStarted : s.stNotNeeded}</span></button></li>`)
    .join('')}</ul><p class="small">${s.sayHint} <a href="#prices">${s.pill(stateCounts(prices, lang))}</a></p></div>
</div></div></section>`;
}

function providers(s, lang, prices, size) {
  const about = { working: s.gWorking, untested: s.gUntested, blocked: s.gBlocked };
  // The first provider in the route: Fleet tries it before every other one you have a key for.
  const first = prices.find((p) => p.status !== 'blocked' && p.pricePerHour !== null);
  const groups = ['working', 'untested', 'blocked'].map((k) => [k, prices.filter((p) => p.status === k)]).filter(([, l]) => l.length);
  return `<section class="alt" id="prices"><div class="wrap"><h2>${s.provH2(prices.length)}</h2>
<p class="lede">${s.routeLede}</p>
<p class="cap table-label">${s.pricesLabel(size.cpu, size.ram)}</p>
<div class="dir">${groups
    .map(([k, list]) => `<div class="${k}"><div><h3><span class="led"></span><span class="s">${s.states[k]}</span> <span class="n">${list.length}</span></h3><p class="cap">${about[k]}</p></div><ul>${list
        .map((p, i) => `<li style="--i:${i}">${logo(p.provider, p.label)}<div><b>${esc(p.label)}</b><span class="p">${money(p.pricePerHour, lang)}${smallerTag(p)}${p === first ? ` <span class="first">${s.first}</span>` : ''}</span>${k === 'blocked' ? statusTag(p, lang) : ''}<span class="why">${esc(p.note)}</span></div></li>`)
        .join('')}</ul></div>`)
    .join('')}</div>
<p class="note">${s.pricesNote((text) => `<a href="https://github.com/flisk-sh/fleet/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22">${text}</a>`)}</p>
</div></section>`;
}

function race(s, lang, prices) {
  const r = RECORDED;
  const label = (id) => prices.find((p) => p.provider === id)?.label || id;
  const kindOf = (step) => (step.kind === 'test' && !step.ok ? 'bad' : step.kind);
  const at = (ms) => `${((ms / r.totalMs) * 100).toFixed(2)}%`;
  const day = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(r.recordedOn));
  const lanes = [...r.jobs]
    .sort((a, b) => a.endMs - b.endMs)
    .map((j) => `<div class="lane" data-end="${j.endMs}">${logo(j.provider, label(j.provider))}<div class="who"><b lang="en">${esc(j.title)}</b><span>${esc(label(j.provider))}</span></div><div class="track"><div>${j.steps.map((x) => `<i class="k-${kindOf(x)}" style="left:${at(x.startMs)};width:${at(x.endMs - x.startMs)}"></i>`).join('')}</div></div><span class="t">${secs(j.endMs)} s</span></div>`)
    .join('');
  return `<section id="race"><div class="wrap"><h2>${s.raceH2(r.total, secs(r.totalMs))}</h2>
<p class="lede">${s.raceLede(day)}</p>
<div class="board" id="lanes" data-total="${r.totalMs}"><div class="keys">${Object.entries(s.raceKinds).map(([k, t]) => `<span><i class="k-${k}"></i>${t}</span>`).join('')}</div>${lanes}
<div class="bar-end"><b class="clock" id="clock">${secs(r.totalMs)} s</b><button type="button" class="b" id="again" hidden>${s.raceAgain}</button><a class="b" href="/demo">${s.raceMore}</a></div></div>
<div class="strip"><div><b>${secs(r.totalMs)} s</b><p>${s.raceAll}</p></div><div><b>${secs(r.sequentialMs)} s</b><p>${s.raceOne}</p></div><div><b>${r.speedup}×</b><p>${s.raceFaster}</p></div></div>
</div></section>`;
}

function pay(s, lang, prices) {
  const working = prices.filter((p) => p.status === 'working');
  const cheapest = working.find((p) => p.pricePerHour !== null && !p.smaller);
  const [price, nothing, yours] = s.payLine;
  return `<section class="alt"><div class="wrap"><h2>${s.payH2}</h2>
<div class="duo"><div><h3>${s.payLeft}</h3><ul class="card">${working.slice(0, 5).map((p, i) => `<li style="--i:${i}">${logo(p.provider, p.label)}<span>${esc(s.payKey(p.label))}</span></li>`).join('')}</ul></div><span class="arrow" aria-hidden="true">→</span>
<div class="glow"><h3>${s.payRight}</h3><div class="paper"><p class="cap">fleet.flisk.si</p>${cheapest ? `<div class="line"><span>${esc(s.payHour(cheapest.label))}</span><span>${money(cheapest.pricePerHour, lang)}</span></div><div class="line dim"><span>${cheapest.cpu} vCPU, ${cheapest.ram} GB</span></div>` : ''}<div class="sum"><span class="cap">${s.payAdds}</span><b>$0.000</b></div></div></div></div>
<div class="term"><i>$</i> ${price} <i>+</i> <b>${nothing}</b> = ${yours} <u></u></div>
<p class="note mid">${s.f3t}</p>
</div></section>`;
}

const APPS = [
  ['Chat', 'https://chat.flisk.si', 'chat', 'appChat'],
  ['Ship', 'https://ship.flisk.si', 'ship', 'appShip'],
  ['Flisk Learn', 'https://learn.flisk.si', 'learn-ai', 'appLearn'],
  ['Flisk Bot', 'https://bot.flisk.si', 'bot', 'appBot'],
  ['Platform', 'https://platform.flisk.si', 'platform', 'appPlatform'],
];
const apps = (s) => `<section><div class="wrap"><h2>${s.appsH2}</h2><ul class="apps">${APPS.map(([name, url, icon, text]) => `<li><a href="${url}"><span class="thumb"><img src="https://flisk.si/assets/icons/${icon}.svg" width="58" height="58" alt="" loading="lazy"></span><b>${name}</b><span>${s[text]}</span></a></li>`).join('')}</ul></div></section>`;

// Comments, quotes and methods get a colour; the text itself stays as it is, so it can be copied.
const paint = (code) => esc(code).replace(/^(#.*)$/gm, '<span class="c">$1</span>').replace(/&quot;.*?&quot;/g, '<span class="s">$&</span>');

function calls(s, origin, prices) {
  const auth = `  -H "Authorization: Bearer fleet_..."`;
  const tabs = [
    [s.tabStart, `curl -X POST ${origin}/v1/pods \\\n${auth} \\\n  -H "X-E2B-Key: ..." -H "X-Daytona-Key: ..." \\\n  -d '{"cpu":2,"ram":4}'\n\n# also: provider, order\n# returns id, provider, pricePerHour, failed`],
    [s.tabRun, `curl -X POST ${origin}/v1/pods/$POD_ID/run \\\n${auth} \\\n  -d '{"command":"python3 test.py"}'\n\n# also: cwd, env, timeout\n# returns stdout, stderr, exitCode, timedOut`],
    [s.tabFiles, `curl -X PUT ${origin}/v1/pods/$POD_ID/files \\\n${auth} \\\n  -d '{"path":"hello.txt","content":"hi"}'\n# returns path, bytes\n\ncurl "${origin}/v1/pods/$POD_ID/files?path=hello.txt" \\\n${auth}\n# returns content, encoding, bytes`],
    [s.tabStop, `curl ${origin}/v1/pods \\\n${auth}\n# your pods with status\n\ncurl -X DELETE ${origin}/v1/pods/$POD_ID \\\n${auth}\n\n# the price table, no key needed\ncurl ${origin}/v1/prices`],
    ['MCP', `{ "mcpServers": { "fleet": {\n    "type": "http",\n    "url": "${origin}/mcp",\n    "headers": { "Authorization": "Bearer fleet_...", "X-E2B-Key": "..." }\n} } }`],
  ];
  const connect = (text) => `<a href="/console?section=providers">${text}</a>`;
  const key = (text) => `<a href="/console?section=keys">${esc(text)}</a>`;
  const working = prices.filter((p) => p.status === 'working');
  const names = new Intl.ListFormat(s === STR.nl ? 'nl' : s === STR.hi ? 'hi' : 'en-GB', { type: 'disjunction' }).format(working.slice(0, 3).map((p) => p.label));
  const steps = [
    [s.s1k, s.s1b, s.s1t(key)],
    [s.s2k, s.s2b, s.s2t(connect, esc(names), prices.length - working.length)],
    [s.s3k, s.s3b, s.s3t],
    [s.s4k, s.s4b, s.s4t],
  ];
  return `<section class="alt" id="api"><div class="wrap"><h2>${s.apiH2}</h2>
<div class="trio"><ol class="four">${steps.map(([k, b, t]) => `<li><span class="cap">${k}</span><h3>${b}</h3><p>${t}</p></li>`).join('')}</ol>
<div class="dark" id="calls">${tabs.map(([name, code], i) => `<div class="call"${i === 4 ? ' id="mcp"' : ''} data-name="${esc(name)}"><p class="cap">${name}</p>${i === 4 ? `<p class="mcp"><b>${s.mcpH2}.</b> ${s.mcpLede}</p>` : ''}<pre tabindex="0"><code>${paint(code)}</code></pre></div>`).join('')}</div></div>
<p class="note">${s.apiNote(prices.map((p) => p.keyHeader).filter(Boolean).map((h) => `<code>${esc(h)}</code>`).join(', '))} <a href="/docs">${s.ctaDocs}</a></p>
</div></section>`;
}

const end = (s, origin) => `<section class="end"><div class="wrap"><div><h2>${s.endH2}</h2>
<div class="cmd"><code>set up ${esc(origin.replace(/^https?:\/\//, ''))}/SKILL.md</code><button type="button" data-flisk-event="agent_line_copied" data-copy="set up ${esc(origin)}/SKILL.md">${s.copy}</button></div>
<p>${s.heroNote}</p>
<div class="acts"><a class="b inv" href="/console?section=try">${s.ctaTry}</a><a class="b" href="/docs">${s.ctaDocs}</a></div></div>
<span class="badge" aria-hidden="true"><img src="/icon.svg" width="118" height="118" alt=""></span></div></section>
<section id="sponsor"><div class="wrap sponsor"><p>${s.sponsor}</p><a class="b" href="https://github.com/sponsors/flisk-sh">${s.sponsorCta}</a></div></section>`;

export function homePage({ origin, prices, size, lang = 'en' }) {
  const s = STR[lang];
  // Providers nobody can start today (down, card, invitation) go last and get no route slot.
  const ordered = [...prices.filter((p) => p.status !== 'blocked'), ...prices.filter((p) => p.status === 'blocked')];
  return shell(
    s.title,
    `<div class="home">
${hero(s, lang, ordered)}
${providers(s, lang, ordered, size)}
${race(s, lang, ordered)}
${pay(s, lang, ordered)}
${apps(s)}
${calls(s, origin, ordered)}
${end(s, origin)}
</div>
<script src="${HOME_ASSETS['home.js']}" data-three="${HOME_ASSETS['three.min.js']}" data-mark="${HOME_ASSETS['mark.js']}" defer></script>`,
    '',
    { path: PAGE_PATH[lang], lang, title: s.title, description: s.description, jsonLd: jsonLd(lang), head: `<link rel="stylesheet" href="${HOME_ASSETS['home.css']}">` },
  );
}
