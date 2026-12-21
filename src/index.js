import { traced } from './trace.js';
import { PROVIDERS } from './providers/index.js';
import { createPod, publicUrl, readFile, runPod, stopPod, priceTable, writeFile, DEFAULT_SIZE } from './route.js';
import { handleMcp } from './mcp.js';
import { addCall, CallCounter, totalCalls } from './counter.js';
import { isProbeKey } from './probe-key.js';
import { callersOf, checkJwt, tokenAccess } from './service-callers.js';
import { answerCheck, CHECK_PATH } from './service-token.js';
import { SERVER_CARD_PATHS, serverCardJson } from './server-card.js';
import { bearer, githubAuthorizeUrl, githubLogin } from './auth.js';
import { esc, homePage, messagePage, notFoundPage, shell } from './page.js';
import { LANGS, langCookie, pickLang } from './i18n.js';
import { docsPage, skillMd, DOCS_CSS } from './docs.js';
import { pricingPage, PRICING_CSS } from './pricing.js';
import { measured, podlyticsData, podlyticsPage } from './podlytics.js';
import { cabinetPage } from './console.js';
import { getDefaultProvider, setDefaultProvider, connectedKeys, connectProvider, disconnectProvider, listConnections, checkLimits, createKey, getLimits, LIMIT_DEFAULTS, callItem, listCalls, listKeys, listPodCalls, listPods, logCall, accessForKey, podListItem, podOwnedBy, podRef, podStatus, podsStartedToday, recordPod, revokeKey, setLimits } from './store.js';
import { minuteLimitState, rateHeaders, PODS_PER_DAY } from './limit.js';
import { vaultReady } from './vault.js';
import { assetResponse, llmsTxt, robotsTxt, securityTxt, sitemapXml } from './seo.js';
import { acceptVary, markdownNotFound, wantsMarkdown } from './negotiate.js';
import { homeMarkdown } from './home-md.js';
import { openapiJson } from './openapi.js';
import { aboutPage, contactPage, developersPage, privacyPage } from './trust.js';
import { DEMO_PROVIDERS, demoPage, demoRun } from './demo.js';
import { fieldsOf, joinFields } from './providers/fields.js';
import { clearSession, makeSession, readSession, sameOrigin } from './session.js';
import { withSecurityHeaders } from './security-headers.js';

export { CallCounter };

const SECURITY = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline' https://flisk.si https://flisk.sh; img-src 'self' data: https://flisk.si; form-action 'self' https://github.com https://practice.flisk.si; connect-src 'self' https://analytics.flisk.si https://flisk.sh; frame-ancestors https://analytics.flisk.si; base-uri 'none'",
};
const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...SECURITY, ...extra } });
// DEV_LOGIN signs anyone in without GitHub, so it only works on a local or test host, never on a real domain.
export const isLocalHost = (h) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || /\.(localhost|test)$/.test(h);
const redirect = (location, extra = {}) => new Response(null, { status: 303, headers: { location, ...extra } });

// The provider keys for one call: keys the user connected in the cabinet, then any sent in headers (headers win).
// Header keys are never written anywhere.
async function keysFor(request, env, login, providers) {
  const stored = vaultReady(env) ? await connectedKeys(env, login).catch(() => ({})) : {};
  return { ...stored, ...providerKeys(request, providers) };
}

// A trusted site's call: Authorization: Bearer <service secret> and X-On-Behalf-Of: <GitHub login>.
// Each site has its own secret: CHAT_SERVICE_SECRET for chat, SERVICE_SECRET_<NAME> (for example SERVICE_SECRET_SHIP) for others,
// so one site's secret can be rotated or revoked without touching the rest.
export function serviceAccess(env, request) {
  const login = (request.headers.get('x-on-behalf-of') || '').trim();
  if (!/^[A-Za-z0-9-]{1,39}$/.test(login)) return null;
  const given = bearer(request) || '';
  let ok = false;
  for (const [name, secret] of Object.entries(env)) {
    if (name !== 'CHAT_SERVICE_SECRET' && !/^SERVICE_SECRET_[A-Z0-9_]+$/.test(name)) continue;
    if (typeof secret !== 'string' || secret.length < 32 || given.length !== secret.length) continue;
    let diff = 0;
    for (let i = 0; i < secret.length; i++) diff |= given.charCodeAt(i) ^ secret.charCodeAt(i);
    if (diff === 0) ok = true;
  }
  return ok ? { login, scope: 'full', service: true } : null;
}

// Provider keys that come with the request.
export function providerKeys(request, providers = PROVIDERS) {
  const keys = {};
  for (const [name, p] of Object.entries(providers)) {
    const v = request.headers.get(p.keyHeader);
    if (v) keys[name] = v.trim();
  }
  return keys;
}

const readJson = async (request) => {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
};

// Only our own cabinet pages: never another site, never a protocol-relative "//host".
export function safeNext(next) {
  const n = String(next || '');
  return /^\/console(\?[\w=&%.-]*)?$/.test(n) ? n : '/console';
}

// A 404 kept its "error" string and gained a machine-readable code and a hint; no other status changes shape.
const out = (r) =>
  json(
    r.status,
    r.status < 400
      ? r.pod || r.result
      : { error: r.error, failed: r.failed, ...(r.status === 404 ? { code: 'not_found', hint: 'See https://fleet.flisk.si/openapi.json for the API reference.' } : {}) },
  );

async function cabinet(env, origin, login, section, providers, extra = {}) {
  const [keys, pods, calls, limits] = await Promise.all([
    extra.keys ? extra.keys : listKeys(env, login),
    listPods(env, login),
    section === 'usage' ? listCalls(env, login, { errorsOnly: extra.errorsOnly }) : [],
    extra.limits ? extra.limits : getLimits(env, login),
  ]);
  const connections = vaultReady(env) ? await listConnections(env, login) : {};
  const defaultProvider = await getDefaultProvider(env, login);
  const history = section === 'pods' && extra.pod ? await listPodCalls(env, login, extra.pod) : null;
  return html(cabinetPage({ origin, login, section, keys, pods, calls, history, limits, connections, canConnect: vaultReady(env), defaultProvider, prices: priceTable(providers), providers, ...extra }), 200, { 'cache-control': 'no-store' });
}

// Every pod call records pod facts, goes to the usage log, and follows the account's own limits.
// Limits are read only when a pod starts (run and stop don't need them). The usage log is written after the answer
// when the runtime allows it (waitUntil); pod facts stay in line, because a stop right after a start must find the pod.
const podCtx = (env, login, fetchImpl, waitUntil = null) => {
  let limits = null;
  const getLimitsOnce = async () => (limits ??= await getLimits(env, login).catch(() => ({ ...LIMIT_DEFAULTS })));
  return {
    fetchImpl,
    getLimits: getLimitsOnce,
    record: (type, data) => recordPod(env, login, type, data),
    owns: (id) => podOwnedBy(env, login, id),
    listPods: async () => (await listPods(env, login)).filter((p) => !p.failedStart).map((p) => ({ ...podListItem(p), status: podStatus(p) })),
    log: (c) => {
      const write = logCall(env, login, c).catch(() => {});
      if (waitUntil) waitUntil(write);
      else return write;
    },
    allowCreate: async () => (await podsStartedToday(env, login)) < Math.min(PODS_PER_DAY, (await getLimitsOnce()).podsPerDay),
  };
};

// "Try a pod" in the cabinet: start, run one command, always stop, and time each step. The provider key is used for this call only.
async function tryPod(request, env, login, providers, fetchImpl, waitUntil = null) {
  const body = await readJson(request);
  const provider = String(body?.provider || '');
  let key = String(body?.key || '').trim() || (providers[body?.provider]?.demo ? 'demo' : '');
  if (!key && providers[provider] && vaultReady(env)) key = (await connectedKeys(env, login).catch(() => ({})))[provider] || '';
  const command = String(body?.command || '').trim() || 'uname -sr; nproc; free -m | head -2';
  if (!providers[provider]) return json(400, { error: 'pick a provider' });
  if (!key) return json(400, { error: 'paste your provider API key, or connect this provider on the Providers page' });
  if (command.length > 500) return json(400, { error: 'keep the command under 500 characters' });
  const keys = { [provider]: key };
  const ctx = podCtx(env, login, fetchImpl, waitUntil);
  const t0 = Date.now();
  const made = await createPod(providers, keys, { provider, cpu: 2, ram: 4 }, ctx);
  const createMs = Date.now() - t0;
  if (made.status !== 201) return json(made.status, { error: made.error, failed: made.failed, createMs });
  const t1 = Date.now();
  const ran = await runPod(providers, keys, made.pod.id, { command }, ctx);
  const runMs = Date.now() - t1;
  const t2 = Date.now();
  const stopped = await stopPod(providers, keys, made.pod.id, ctx);
  const stopMs = Date.now() - t2;
  const result = ran.result || {};
  return json(200, {
    pod: podRef(made.pod.id),
    provider,
    createMs,
    runMs,
    stopMs,
    totalMs: Date.now() - t0,
    stdout: result.stdout ?? '',
    stderr: ran.status === 200 ? result.stderr ?? '' : ran.error,
    exitCode: result.exitCode ?? null,
    stopError: stopped.status === 200 ? null : stopped.error,
  });
}

// Sites that may call the pod API from a browser tab (the labs run steps in a pod). Calls carry a bearer key, never a cookie,
// so letting these origins read the answer gives them nothing the key holder could not already do.
const BROWSER_ORIGINS = new Set(['https://practice.flisk.si']);
const corsPath = (path) => path === '/v1/pods' || path.startsWith('/v1/pods/');

// A plain-HTTP request is sent to the same address on https (path and query kept). Local development hosts stay on http.
// Non-GET/HEAD requests use 308 so clients preserve method and body instead of rewriting to GET.
export function httpsRedirect(rawUrl, method = 'GET') {
  const u = new URL(rawUrl);
  if (u.protocol !== 'http:' || isLocalHost(u.hostname)) return null;
  u.protocol = 'https:';
  const status = method === 'GET' || method === 'HEAD' ? 301 : 308;
  return new Response(null, { status, headers: { location: u.href } });
}

async function route(request, env = {}, opts = {}) {
  const plain = httpsRedirect(request.url, request.method);
  if (plain) return plain;
  const origin = request.headers.get('origin') || '';
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  if (!BROWSER_ORIGINS.has(origin) || !corsPath(path)) return handleCore(request, env, opts);
  const cors = { 'access-control-allow-origin': origin, vary: 'Origin' };
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-allow-headers': request.headers.get('access-control-request-headers') || 'authorization, content-type', 'access-control-max-age': '86400' } });
  }
  const res = await handleCore(request, env, opts);
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
  return out;
}

// "Use this key in the labs": one confirm click in the cabinet creates a key and hands it to the lab page in the URL
// fragment (never sent to a server; the page removes it at once). Only the origins in BROWSER_ORIGINS can receive it.
const labReturn = (raw) => {
  try {
    const u = new URL(String(raw || ''));
    return BROWSER_ORIGINS.has(u.origin) ? u : null;
  } catch {
    return null;
  }
};
function labKeyPage(back) {
  return shell('Send a key to the labs · fleet', `<section class="msg"><p class="m label">fleet</p><h1 style="font-size:clamp(36px,5vw,64px)">Use fleet in the labs?</h1><p class="lede">This creates a new key named "labs" and sends it to ${esc(back.host)} in this browser. You can revoke it any time under Keys.</p><form method="post" action="/console/lab-key" class="cta-row" style="margin-top:24px"><input type="hidden" name="return" value="${esc(back.href)}"><button class="b inv" type="submit">Create key and go back</button><a class="b" href="${esc(back.href)}">Cancel</a></form></section>`);
}

async function handleCore(request, env = {}, opts = {}) {
  // HEAD is GET without the body (link checkers, uptime probes).
  if (request.method === 'HEAD') {
    const r = await handle(new Request(request.url, { method: 'GET', headers: request.headers }), env, opts);
    return new Response(null, { status: r.status, headers: r.headers });
  }
  const { providers = PROVIDERS, fetchImpl = fetch, waitUntil = null } = opts;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const origin = env.PUBLIC_ORIGIN || url.origin;

  // The home page speaks the visitor's language: ?lang= (the switcher, which also remembers it in a cookie), then that
  // cookie, then Accept-Language. /nl is always Dutch so it can be linked and indexed. Responses vary on both headers.
  // /hi and /hi/ are always Hindi, whatever the browser asks for: it is a page you link to, never picked for a visitor, so no
  // cookie and no Vary. The cache and the language stay the same for everyone.
  if ((request.method === 'GET' || request.method === 'HEAD') && path === '/hi') {
    return html(homePage({ origin, prices: priceTable(providers), size: DEFAULT_SIZE, lang: 'hi' }), 200, { 'cache-control': 'public, max-age=300', 'content-language': 'hi' });
  }
  // An agent that asks for Markdown on the English home page gets a Markdown mirror. Dutch and Hindi visitors keep their
  // HTML page; the answer is marked private so no edge cache stores a negotiated body under the HTML URL.
  if (request.method === 'GET' && path === '/' && wantsMarkdown(request.headers.get('accept')) && pickLang(request) === 'en') {
    return new Response(homeMarkdown(), {
      status: 200,
      headers: { 'content-type': 'text/markdown; charset=utf-8', vary: acceptVary('Accept-Language, Cookie'), 'cache-control': 'private, max-age=0' },
    });
  }
  if (request.method === 'GET' && (path === '/' || path === '/nl')) {
    const lang = path === '/nl' ? 'nl' : pickLang(request);
    const asked = LANGS.includes(url.searchParams.get('lang')) ? url.searchParams.get('lang') : null;
    const headers = { 'cache-control': 'public, max-age=300', vary: acceptVary('Accept-Language, Cookie'), 'content-language': lang };
    if (asked || path === '/nl') Object.assign(headers, { 'set-cookie': langCookie(lang), 'cache-control': 'private, max-age=300' });
    return html(homePage({ origin, prices: priceTable(providers), size: DEFAULT_SIZE, lang }), 200, headers);
  }
  // Liveness for uptime probes: no key, no database read, so it stays up when D1 is slow.
  if (request.method === 'GET' && path === '/health') return json(200, { status: 'ok' });
  // flisk-sh/secrets tests a new service key here before it gives the caller its half (its ADR 0033).
  if (request.method === 'GET' && path === CHECK_PATH) {
    const rules = { callers: callersOf(env), aud: origin, now: Math.floor(Date.now() / 1000) };
    const jwt = await checkJwt(request, rules);
    return jwt ? new Response(null, { status: jwt.refused ? 401 : 204, headers: { 'cache-control': 'no-store' } }) : answerCheck(request, rules);
  }
  // The number of MCP tool calls so far (src/counter.js), public: what GEL's endowment check reads.
  if (request.method === 'GET' && path === '/api/count') {
    const made = env.COUNTER ? await totalCalls(env.COUNTER) : undefined;
    return made === undefined ? json(503, { error: 'Count unavailable' }) : json(200, { made });
  }
  if (request.method === 'GET' && path === '/robots.txt') {
    return new Response(robotsTxt(), { headers: { 'content-type': 'text/plain', 'cache-control': 'public, max-age=3600' } });
  }
  if (request.method === 'GET' && path === '/.well-known/security.txt') return new Response(securityTxt(), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
  if (request.method === 'GET' && SERVER_CARD_PATHS.includes(path)) return new Response(serverCardJson(origin), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
  if (request.method === 'GET' && path === '/sitemap.xml') return new Response(sitemapXml(), { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' } });
  if (request.method === 'GET' && path === '/llms.txt') return new Response(llmsTxt(), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
  if (request.method === 'GET' && /^\/(icon\.svg|favicon\.ico|apple-touch-icon\.png|icon-512\.png|og\.png)$/.test(path)) return assetResponse(path.slice(1));
  if (request.method === 'GET' && path === '/openapi.json') return new Response(openapiJson, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
  if (request.method === 'GET' && path === '/about') return html(aboutPage(), 200, { 'cache-control': 'public, max-age=300' });
  if (request.method === 'GET' && path === '/contact') return html(contactPage(), 200, { 'cache-control': 'public, max-age=300' });
  if (request.method === 'GET' && path === '/privacy') return html(privacyPage(), 200, { 'cache-control': 'public, max-age=300' });
  if (request.method === 'GET' && path === '/developers') return html(developersPage(), 200, { 'cache-control': 'public, max-age=300' });
  if (request.method === 'GET' && path === '/docs') return html(docsPage(origin, (t, b) => shell(t, b, DOCS_CSS, { path: '/docs' })), 200, { 'cache-control': 'public, max-age=300' });
  if (request.method === 'GET' && path === '/pricing') return html(pricingPage(origin, providers, (t, b) => shell(t, b, PRICING_CSS, { path: '/pricing' })), 200, { 'cache-control': 'public, max-age=300' });
  // The agent race as a recorded real run: public, no sign-in, no provider key. The live race is /console/demo.
  if (request.method === 'GET' && path === '/demo') return html(demoPage({ replay: true }), 200, { 'cache-control': 'public, max-age=300' });
  if (request.method === 'GET' && path === '/podlytics') {
    // Shared per-colo cache: the in-isolate memo alone let every new isolate re-read up to 5000 rows.
    // The entry is keyed by this revision, so bump it whenever the page's HTML changes: a deploy then
    // shows at once, instead of phones keeping the old markup until the 6-hour entry expires.
    const cache = globalThis.caches?.default;
    const key = new Request(new URL('/podlytics?rev=provider-logo-assets', request.url).href);
    const cached = cache && (await cache.match(key).catch(() => null));
    if (cached) return cached;
    const res = html(podlyticsPage(podlyticsData(providers, await measured(env))), 200, { 'cache-control': 'public, max-age=21600' });
    if (cache) await cache.put(key, res.clone()).catch(() => {});
    return res;
  }
  if (request.method === 'GET' && (path === '/SKILL.md' || path === '/skill.md')) {
    return new Response(skillMd(origin), { headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' } });
  }
  // The price list is public and needs no key, so web pages on other sites may read it.
  if (request.method === 'OPTIONS' && path === '/v1/prices') {
    return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-max-age': '86400' } });
  }
  if (request.method === 'GET' && path === '/v1/prices') {
    // Public, so the limit is shared by the data centre rather than tied to a key; the numbers are still real.
    const rate = await minuteLimitState('public', { cache: env.LIMIT_CACHE });
    const res = json(rate.over ? 429 : 200, rate.over ? { error: 'too many requests for this shared endpoint: at most 120 a minute. Wait a minute' } : { size: DEFAULT_SIZE, prices: priceTable(providers) });
    res.headers.set('access-control-allow-origin', '*');
    for (const [k, v] of Object.entries(rateHeaders(rate))) res.headers.set(k, v);
    if (rate.over) res.headers.set('retry-after', String(rate.reset));
    return res;
  }

  // ---- sign-in
  if (request.method === 'GET' && path === '/auth/start') {
    if (!env.DB || !env.SESSION_SECRET) return html(messagePage('Sign-in is not set up', 'This copy of fleet has no key store or session secret yet.'), 503);
    const next = safeNext(url.searchParams.get('next'));
    if (await readSession(env, request)) return redirect(next);
    if (env.DEV_LOGIN && isLocalHost(url.hostname)) return redirect(next, { 'set-cookie': await makeSession(env, env.DEV_LOGIN) });
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return html(messagePage('Sign-in is not set up', 'GitHub sign-in has not been connected yet.'), 503);
    const state = crypto.randomUUID();
    const headers = new Headers({ location: githubAuthorizeUrl({ ...env, PUBLIC_ORIGIN: origin }, state) });
    headers.append('set-cookie', `fleet_state=${state}; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
    headers.append('set-cookie', `fleet_next=${encodeURIComponent(next)}; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
    return new Response(null, { status: 302, headers });
  }
  if (request.method === 'GET' && path === '/auth/callback') {
    const state = url.searchParams.get('state') || '';
    const cookie = /(?:^|;\s*)fleet_state=([^;]+)/.exec(request.headers.get('cookie') || '')?.[1] || '';
    const code = url.searchParams.get('code') || '';
    if (!env.DB || !env.SESSION_SECRET || !code || !state || state !== cookie) return html(messagePage('Sign-in failed', 'The sign-in link expired. Start again.'), 400);
    const login = await githubLogin(env, code, fetchImpl);
    if (!login) return html(messagePage('Sign-in failed', "GitHub didn't confirm the sign-in. Start again."), 400);
    const nextCookie = /(?:^|;\s*)fleet_next=([^;]+)/.exec(request.headers.get('cookie') || '')?.[1];
    const headers = new Headers({ location: safeNext(nextCookie ? decodeURIComponent(nextCookie) : '') });
    headers.append('set-cookie', await makeSession(env, login));
    headers.append('set-cookie', 'fleet_state=; Path=/auth; Max-Age=0');
    headers.append('set-cookie', 'fleet_next=; Path=/auth; Max-Age=0');
    return new Response(null, { status: 303, headers });
  }
  if (request.method === 'POST' && path === '/auth/signout') {
    if (!sameOrigin(request, origin)) return html(messagePage('Not allowed', 'This form only works from fleet itself.'), 403);
    return redirect('/', { 'set-cookie': clearSession() });
  }

  // ---- cabinet
  if (path === '/console' || path.startsWith('/console/')) {
    if (!env.DB) return html(messagePage('Sign-in is not set up', 'This copy of fleet has no key store yet.'), 503);
    const session = await readSession(env, request);
    if (!session) return request.method === 'GET' ? redirect(`/auth/start?next=${encodeURIComponent(path + url.search)}`) : html(messagePage('Signed out', 'Sign in again.'), 401);
    const { login } = session;
    if (path === '/console/lab-key') {
      if (request.method === 'GET') {
        const back = labReturn(url.searchParams.get('return'));
        return back ? html(labKeyPage(back), 200, { 'cache-control': 'no-store' }) : html(messagePage('Unknown page', 'Keys can only be sent back to Practice & Learn AI.'), 400);
      }
      if (request.method === 'POST') {
        if (!sameOrigin(request, origin)) return html(messagePage('Not allowed', 'This form only works from fleet itself.'), 403);
        const form = await request.formData().catch(() => null);
        const back = labReturn(form?.get('return'));
        if (!back) return html(messagePage('Unknown page', 'Keys can only be sent back to Practice & Learn AI.'), 400);
        const made = await createKey(env, login, 'labs');
        if (!made.key) return html(messagePage('No key created', made.error || 'Try again.'), 400);
        back.hash = 'fleet-key=' + encodeURIComponent(made.key);
        return redirect(back.href, { 'cache-control': 'no-store' });
      }
    }
    if (request.method === 'GET' && path === '/console/demo') return html(demoPage(), 200, { 'cache-control': 'no-store' });
    if (request.method === 'POST' && path === '/console/demo') {
      if (!sameOrigin(request, origin)) return json(403, { error: 'this only works from fleet itself' });
      const connected = vaultReady(env) ? await connectedKeys(env, login).catch(() => ({})) : {};
      const keys = Object.fromEntries(DEMO_PROVIDERS.filter((p) => connected[p] && providers[p]).map((p) => [p, connected[p]]));
      if (!Object.keys(keys).length) return json(400, { error: `connect ${DEMO_PROVIDERS.map((p) => providers[p]?.label || p).join(', ')} on the Providers page first` });
      const ctx = podCtx(env, login, fetchImpl, waitUntil);
      if (!(request.headers.get('accept') || '').includes('application/x-ndjson')) return json(200, await demoRun(providers, keys, ctx));
      // Live: one JSON line per event as the sandboxes work, then a final "done" line with the whole result.
      const { readable, writable } = new TransformStream();
      const w = writable.getWriter();
      const enc = new TextEncoder();
      const emit = (e) => w.write(enc.encode(JSON.stringify(e) + '\n')).catch(() => {});
      const job = demoRun(providers, keys, ctx, emit)
        .then((result) => emit({ type: 'done', result }))
        .catch((e) => emit({ type: 'error', error: String(e?.message || e).slice(0, 200) }))
        .finally(() => w.close().catch(() => {}));
      if (waitUntil) waitUntil(job);
      return new Response(readable, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
    }
    if (request.method === 'GET' && path === '/console') {
      return cabinet(env, origin, login, url.searchParams.get('section') || 'auto', providers, { errorsOnly: url.searchParams.get('only') === 'errors', pod: (url.searchParams.get('pod') || '').length <= 200 ? url.searchParams.get('pod') : null });
    }
    if (request.method === 'POST') {
      if (!sameOrigin(request, origin)) return html(messagePage('Not allowed', 'This form only works from fleet itself.'), 403);
      if (path === '/console/keys') {
        const form = await request.formData().catch(() => null);
        const made = await createKey(env, login, form?.get('name'), form?.get('scope') === 'read' ? 'read' : 'full');
        return cabinet(env, origin, login, 'keys', providers, { keys: made.list, newKey: made.key, error: made.error });
      }
      if (path === '/console/default') {
        const form = await request.formData().catch(() => null);
        const provider = String(form?.get('provider') || '');
        const conn = vaultReady(env) ? await listConnections(env, login) : {};
        if (!providers[provider] || !(providers[provider].demo || conn[provider])) return cabinet(env, origin, login, 'providers', providers, { error: 'Pick Demo or a provider you have connected.' });
        await setDefaultProvider(env, login, provider);
        return cabinet(env, origin, login, 'providers', providers, { notice: `Your pods now start on ${providers[provider].label}.` });
      }
      if (path === '/console/try') return tryPod(request, env, login, providers, fetchImpl, waitUntil);
      const pc = /^\/console\/providers\/([a-z0-9]+)\/(connect|disconnect)$/.exec(path);
      if (pc) {
        const [, provider, action] = pc;
        if (!providers[provider] || providers[provider].demo) return cabinet(env, origin, login, 'providers', providers, { error: 'No such provider.' });
        if (!vaultReady(env)) return cabinet(env, origin, login, 'providers', providers, { error: 'Connecting providers is not set up on this copy of fleet.' });
        if (action === 'disconnect') {
          await disconnectProvider(env, login, provider);
          return cabinet(env, origin, login, 'providers', providers, { notice: `${providers[provider].label} disconnected. Fleet no longer has that key.` });
        }
        const form = await request.formData().catch(() => null);
        const parts = Object.fromEntries(fieldsOf(providers[provider]).map((f) => [f.id, form?.get(`f_${f.id}`) ?? (f.id === 'key' ? form?.get('key') : '')]));
        const joined = joinFields(providers[provider], parts);
        const done = joined.error ? joined : await connectProvider(env, login, provider, joined.value);
        return cabinet(env, origin, login, 'providers', providers, done.error ? { error: done.error } : { notice: `${providers[provider].label} connected. Your agent no longer needs to send ${providers[provider].keyHeader}.` });
      }
      if (path === '/console/limits') {
        const form = await request.formData().catch(() => null);
        const input = Object.fromEntries(['podsPerDay', 'maxCpu', 'maxRam', 'lifetimeMin'].map((k) => [k, form?.get(k)]));
        const checked = checkLimits(input);
        if (checked.error) return cabinet(env, origin, login, 'limits', providers, { error: checked.error, limits: { ...(await getLimits(env, login)), ...input } });
        await setLimits(env, login, checked.limits);
        return cabinet(env, origin, login, 'limits', providers, { limits: checked.limits, saved: true });
      }
      const m = /^\/console\/keys\/([a-f0-9]{12})\/revoke$/.exec(path);
      if (m) {
        const done = await revokeKey(env, login, m[1]);
        return cabinet(env, origin, login, 'keys', providers, { keys: done.list, error: done.error });
      }
    }
    return html(notFoundPage(), 404);
  }

  // ---- API and MCP
  const isApi = path === '/mcp' || path.startsWith('/v1/');
  // JSON callers under /api get a JSON error, not the browser page.
  if (!isApi && (path === '/api' || path.startsWith('/api/'))) {
    return json(404, { error: 'not found', code: 'not_found', hint: 'See https://fleet.flisk.si/openapi.json for the route list.' });
  }
  // A caller that prefers Markdown gets a Markdown 404 that names the path; browsers keep the HTML page.
  if (!isApi) {
    if (wantsMarkdown(request.headers.get('accept'))) {
      return new Response(markdownNotFound(path), {
        status: 404,
        headers: { 'content-type': 'text/markdown; charset=utf-8', vary: acceptVary(''), 'cache-control': 'no-store' },
      });
    }
    return html(notFoundPage(), 404);
  }

  // GEL's probe key: the MCP handshake and tools/list for the directory checks, never a tool call.
  if (path === '/mcp' && (await isProbeKey(env, request))) {
    if (request.method !== 'POST') return json(405, { error: 'POST only' });
    const message = await readJson(request);
    if (!message) return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'body is not JSON' } });
    if (message.method === 'tools/call') return json(200, { jsonrpc: '2.0', id: message.id ?? null, error: { code: -32001, message: "This is GEL's probe key: it can list the tools but not call them." } });
    const answer = await handleMcp(message, {}, {}, {});
    return answer ? json(200, answer) : new Response(null, { status: 202 });
  }

  // A trusted site (chat.flisk.si) signs users in itself and calls the API for them: the shared secret plus
  // X-On-Behalf-Of: <GitHub login>. Such a call is full access for that login and may also connect provider keys.
  // The signed service token (src/service-callers.js) replaces that secret; both work until every caller has switched.
  const token = await tokenAccess(env, request, { path, origin });
  if (token?.refused) {
    console.warn(`service token refused: ${token.refused}`);
    return json(401, { error: 'service token refused' });
  }
  const service = token?.access || serviceAccess(env, request);
  const access = service || (await accessForKey(env, bearer(request)));
  const login = access?.login;
  if (!login) return json(401, { error: `missing, revoked or unknown fleet key. Create one at ${origin}/console?section=keys and send it as "Authorization: Bearer fleet_..."` });
  // Every answer below carries the account's rate-limit headers, and a 429 adds Retry-After, so an agent can
  // slow down before it is stopped (RFC 9331 RateLimit names and the older X-RateLimit- ones).
  const rate = await minuteLimitState(login, { cache: env.LIMIT_CACHE });
  const withRate = (res) => {
    for (const [k, v] of Object.entries(rateHeaders(rate))) if (!res.headers.has(k)) res.headers.set(k, v);
    return res;
  };
  const apiJson = (status, body) => withRate(json(status, body));
  const apiOut = (result) => withRate(out(result));
  const apiRaw = (res) => withRate(res);
  if (rate.over) {
    const res = apiJson(429, { error: 'too many requests for this account: at most 120 a minute. Wait a minute' });
    res.headers.set('retry-after', String(rate.reset));
    return res;
  }
  const keys = await keysFor(request, env, login, providers);
  // GEL's own checks (user agent "gel-...") are not someone using a tool.
  const counts = env.COUNTER && waitUntil && !request.headers.get('user-agent')?.startsWith('gel-');
  const ctx = { ...podCtx(env, login, fetchImpl, waitUntil), scope: access.scope, onCall: counts ? (tool) => waitUntil(addCall(env.COUNTER, tool)) : undefined };
  // A read-only key may list pods and read their files and history.
  const readOnlyCall = request.method === 'GET' && (path === '/v1/pods' || /^\/v1\/pods\/[^/]+\/(?:files|history)$/.test(path));

  if (path === '/mcp') {
    if (request.method !== 'POST') return apiJson(405, { error: 'POST only' });
    const message = await readJson(request);
    if (!message) return apiJson(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'body is not JSON' } });
    const answer = await handleMcp(message, providers, keys, ctx);
    return answer ? apiJson(200, answer) : apiRaw(new Response(null, { status: 202 }));
  }

  if (path === '/v1/connections' || path.startsWith('/v1/connections/')) {
    if (!service) return apiJson(403, { error: 'provider keys can only be connected from the cabinet or a trusted site' });
    if (!vaultReady(env)) return apiJson(503, { error: 'connecting providers is not set up on this copy of fleet' });
    if (request.method === 'GET' && path === '/v1/connections') return apiJson(200, { connections: await listConnections(env, login) });
    const cm = /^\/v1\/connections\/([a-z0-9]+)$/.exec(path);
    const prov = cm && providers[cm[1]];
    if (!prov || prov.demo) return apiJson(404, { error: 'no such provider', code: 'not_found', hint: 'See GET /v1/prices for the providers fleet knows.' });
    if (request.method === 'DELETE') {
      await disconnectProvider(env, login, cm[1]);
      return apiJson(200, { ok: true });
    }
    if (request.method === 'PUT') {
      const body = await readJson(request);
      const parts = Object.fromEntries(fieldsOf(prov).map((f) => [f.id, body?.[f.id] ?? (f.id === 'key' ? body?.key : '')]));
      const joined = joinFields(prov, parts);
      const done = joined.error ? joined : await connectProvider(env, login, cm[1], joined.value);
      return done.error ? apiJson(400, { error: done.error }) : json(200, { ok: true, provider: cm[1] });
    }
    return apiJson(405, { error: 'GET, PUT or DELETE' });
  }

  if (access.scope === 'read' && !readOnlyCall) return apiJson(403, { error: 'this fleet key is read-only: it can list pods, read files, and read history. Use a full key for this call' });

  if (path === '/v1/pods' && request.method === 'POST') {
    const body = await readJson(request);
    if (!body) return apiJson(400, { error: 'body is not JSON' });
    const def = body.provider === undefined && body.order === undefined ? await getDefaultProvider(env, login) : null;
    const reqBody = def && providers[def] && (providers[def].demo || keys[def]) ? { ...body, provider: def } : body;
    return apiOut(await createPod(providers, keys, reqBody, ctx));
  }
  if (path === '/v1/pods' && request.method === 'GET') {
    const want = url.searchParams.get('status');
    const pods = await ctx.listPods();
    return apiJson(200, { pods: want ? pods.filter((p) => p.status === want) : pods });
  }
  const hist = /^\/v1\/pods\/([^/]+)\/history$/.exec(path);
  if (hist && request.method === 'GET') return apiJson(200, { id: decodeURIComponent(hist[1]), history: (await listPodCalls(env, login, decodeURIComponent(hist[1]))).map(callItem) });
  const m = /^\/v1\/pods\/([^/]+)(\/run|\/files|\/public)?$/.exec(path);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (!(await podOwnedBy(env, login, id))) return apiJson(404, { error: 'no such pod', code: 'not_found', hint: 'List your pods with GET /v1/pods.' });
    if (m[2] === '/run' && request.method === 'POST') {
      const body = await readJson(request);
      if (!body) return apiJson(400, { error: 'body is not JSON' });
      return apiOut(await runPod(providers, keys, id, body, ctx));
    }
    if (m[2] === '/files' && request.method === 'PUT') {
      const body = await readJson(request);
      if (!body) return apiJson(400, { error: 'body is not JSON' });
      return apiOut(await writeFile(providers, keys, id, body, ctx));
    }
    if (m[2] === '/files' && request.method === 'GET') return apiOut(await readFile(providers, keys, id, { path: url.searchParams.get('path') }, ctx));
    if (m[2] === '/public' && request.method === 'POST') {
      const body = await readJson(request);
      if (!body) return apiJson(400, { error: 'body is not JSON' });
      return apiOut(await publicUrl(providers, keys, id, body, ctx));
    }
    if (!m[2] && request.method === 'DELETE') return apiOut(await stopPod(providers, keys, id, ctx));
  }
  return apiJson(404, { error: 'no such API route', code: 'not_found', hint: 'See https://fleet.flisk.si/openapi.json for the route list.' });
}

// The second-level header carries an empty [data-flisk-login] element; for a signed-in visitor it is filled with the login, so the
// org bar's profile icon can read it. Those responses are per-visitor, so they are private and never cached. Signed-out pages are untouched.
const LOGIN_HOOK = '<span data-flisk-login hidden></span>';
export async function handle(request, env = {}, opts = {}) {
  const res = await route(request, env, opts);
  if (request.method !== 'GET' || !/_sess=/.test(request.headers.get('cookie') || '') || !(res.headers.get('content-type') || '').startsWith('text/html')) return res;
  const login = (await readSession(env, request))?.login;
  if (!login) return res;
  const body = await res.text();
  if (!body.includes(LOGIN_HOOK)) return new Response(body, res);
  const out = new Response(body.replace(LOGIN_HOOK, `<span data-flisk-login hidden>${esc(login)}</span>`), res);
  out.headers.set('cache-control', 'private, no-store');
  out.headers.append('vary', 'Cookie');
  return out;
}

export default {
  // waitUntil lets the usage log be written after the answer is sent, so logging adds no time to a call.
  fetch: async (request, env, ectx) =>
    withSecurityHeaders(await handle(request, env, { waitUntil: ectx?.waitUntil ? (p) => ectx.waitUntil(p) : null }).catch((e) => (console.error('fleet failed:', e), json(500, { error: 'fleet failed' })))),
};
