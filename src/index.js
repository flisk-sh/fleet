import { traced } from './trace.js';
import { fromBrowser } from './shared/trace.js';
import { PROVIDERS } from './providers/index.js';
import { createPod, publicUrl, readFile, runPod, stopPod, priceTable, writeFile, DEFAULT_SIZE } from './route.js';
import { handleMcp } from './mcp.js';
import { addCall, CallCounter, totalCalls } from './counter.js';
import { isProbeKey } from './probe-key.js';
import { CHECK_PATH, checkJwt, ownKeys, testersOf, tokenAccess } from './service-callers.js';
import { personRoute } from './person.js';
import { SERVER_CARD_PATHS, serverCardJson } from './server-card.js';
import { bearer } from './auth.js';
import { homePage } from './home.js';
import { esc, messagePage, notFoundPage, shell } from './page.js';
import { pickLang } from './i18n.js';
import { docsPage, skillMd, DOCS_CSS } from './docs.js';
import { pricingPage, PRICING_CSS } from './pricing.js';
import { measured, podlyticsData, podlyticsPage } from './podlytics.js';
import { cabinetPage } from './console.js';
import { getDefaultProvider, setDefaultProvider, connectedKeys, connectProvider, keyShapeError, disconnectProvider, listConnections, checkLimits, createKey, getLimits, LIMIT_DEFAULTS, callItem, listCalls, listKeys, listPodCalls, listPods, logCall, accessForKey, podListItem, podOwnedBy, podRef, podStatus, podsStartedToday, recordPod, revokeKey, setLimits } from './store.js';
import { checkKey, keyAnswer } from './key-check.js';
import { minuteLimitState, rateHeaders, PODS_PER_DAY } from './limit.js';
import { vaultReady } from './vault.js';
import { assetResponse, llmsTxt, robotsTxt, securityTxt, sitemapXml } from './seo.js';
import { acceptVary, markdownNotFound, wantsMarkdown } from './negotiate.js';
import { homeMarkdown } from './home-md.js';
import { openapiJson } from './openapi.js';
import { developersPage } from './trust.js';
import { DEMO_PROVIDERS, demoPage, demoRun } from './demo.js';
import { fieldsOf, joinFields } from './providers/fields.js';
import { fliskSession } from './flisk-session.js';
import { forAccount, isOldTab } from './old-tab.js';
import { cleanLater } from './clean-calls.js';
import { noteProject, reportEnd } from './usage.js';
import { fillLater, noteLogin, ownsName, recordSignIn } from './people.js';
import { agentFor, agentOwns, agentRefs, agentStart, collect, decide, endGrant, endKey, grantFor, grantState, LIMITS, linkPage, liveGrants, makeKey, settle, startLink } from './grants.js';
import { approvePage, decidedPage } from './approve-page.js';
import { withSecurityHeaders } from './security-headers.js';

export { CallCounter };

const SECURITY = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000',
  'content-security-policy': "default-src 'none'; style-src 'self' 'unsafe-inline' https://flisk.si; font-src 'self' https://raw.githubusercontent.com; script-src 'self' 'unsafe-inline' https://flisk.si https://flisk.sh; img-src 'self' data: https://flisk.si; form-action 'self' https://login.flisk.si https://github.com; connect-src 'self' https://analytics.flisk.si https://flisk.sh; frame-ancestors https://analytics.flisk.si; base-uri 'none'",
};
// `retryAfter`: seconds to wait, for a 429.
const json = (status, body, retryAfter) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(retryAfter && { 'retry-after': String(retryAfter) }) } });
const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...SECURITY, ...extra } });
// DEV_LOGIN signs anyone in without GitHub, so it only works on a local or test host, never on a real domain.
export const isLocalHost = (h) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || /\.(localhost|test)$/.test(h);
const redirect = (location, extra = {}) => new Response(null, { status: 303, headers: { location, ...extra } });

// The provider keys for one call: keys the user connected in the Console, then any sent in headers (headers win).
// Header keys are never written anywhere.
// Sign-in by someone whose GitHub name another account had when fleet's rows were made (src/people.js).
const OTHER_ACCOUNT = ['This name has data from another account', 'Fleet already holds data under your GitHub name for a different GitHub account, so it cannot sign you in. Write to us privately: github.com/flisk-sh/fleet/security/advisories/new'];

const auth = fliskSession({ slug: 'fleet', days: 7 });

async function keysFor(request, env, login, providers) {
  const stored = vaultReady(env) ? await connectedKeys(env, login).catch(() => ({})) : {};
  return { ...stored, ...providerKeys(request, providers) };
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

// Only our own Console pages: never another site, never a protocol-relative "//host".
// The console's pages: each has its own path (flisk-sh/.github ADR-0024). /console picks the first one to show.
const PAGES = ['start', 'overview', 'pods', 'activity', 'keys', 'try', 'providers', 'limits', 'link'];
const NEXT = new RegExp(`^/(console|${PAGES.join('|')})(\\?[\\w=&%.-]*)?$`);

/** The path of an address these pages had before, `/console?section=x` or `/console/x`; null when it is not one. */
function oldPage(url) {
  const under = /^\/console\/([a-z]+)$/.exec(url.pathname)?.[1];
  const asked = under ?? (url.pathname === '/console' ? url.searchParams.get('section') : null);
  if (asked === null || (under && !PAGES.includes(under))) return null;
  const name = asked === 'usage' ? 'activity' : asked;
  const query = new URLSearchParams(url.searchParams);
  query.delete('section');
  const to = name === 'docs' ? '/docs' : PAGES.includes(name) ? `/${name}` : '/console';
  return `${to}${query.size ? `?${query}` : ''}`;
}

export function safeNext(next) {
  const n = String(next || '');
  return NEXT.test(n) ? n : '/console';
}

// A 404 kept its "error" string and gained a machine-readable code and a hint; no other status changes shape.
const out = (r) =>
  json(
    r.status,
    r.status < 400
      ? r.pod || r.result
      : { error: r.error, failed: r.failed, ...(r.code && { code: r.code }), ...(r.status === 404 ? { code: 'not_found', hint: 'See https://fleet.flisk.si/openapi.json for the API reference.' } : {}) },
    r.retryAfter,
  );

async function cabinet(env, origin, login, section, providers, extra = {}) {
  const [keys, pods, calls, limits] = await Promise.all([
    extra.keys ? extra.keys : listKeys(env, login),
    listPods(env, login),
    section === 'activity' ? listCalls(env, login, { errorsOnly: extra.errorsOnly }) : [],
    extra.limits ? extra.limits : getLimits(env, login),
  ]);
  const connections = vaultReady(env) ? await listConnections(env, login) : {};
  const defaultProvider = await getDefaultProvider(env, login);
  const agents = section === 'keys' ? await liveGrants(env, login) : [];
  const history = section === 'pods' && extra.pod ? await listPodCalls(env, login, extra.pod) : null;
  return html(cabinetPage({ origin, login, section, agents, keys, pods, calls, history, limits, connections, canConnect: vaultReady(env), defaultProvider, prices: priceTable(providers), providers, ...extra }), 200, { 'cache-control': 'no-store' });
}

// Every pod call records pod facts, goes to the usage log, and follows the account's own limits.
// Limits are read only when a pod starts (run and stop don't need them). The usage log is written after the answer
// when the runtime allows it (waitUntil); pod facts stay in line, because a stop right after a start must find the pod.
const recorder = (env, login, waitUntil = null) => async (type, data) => {
  await recordPod(env, login, type, data);
  if (type === 'created') await noteProject(env, login, data.id, data.project);
  if (type !== 'stopped' && type !== 'gone') return;
  await settle(env, login, data.id, { gone: type === 'gone' });
  const told = reportEnd(env, login, data.id);
  if (waitUntil) waitUntil(told);
  else await told;
};
const podCtx = (env, login, fetchImpl, waitUntil = null) => {
  let limits = null;
  const getLimitsOnce = async () => (limits ??= await getLimits(env, login).catch(() => ({ ...LIMIT_DEFAULTS })));
  return {
    fetchImpl,
    getLimits: getLimitsOnce,
    record: recorder(env, login, waitUntil),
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

// "Try a pod" in the Console: start, run one command, always stop, and time each step. The provider key is used for this call only.
async function tryPod(request, env, login, providers, fetchImpl, waitUntil = null) {
  const body = await readJson(request);
  const provider = String(body?.provider || '');
  let key = String(body?.key || '').trim() || (providers[body?.provider]?.demo ? 'demo' : '');
  if (!key && providers[provider] && vaultReady(env)) key = (await connectedKeys(env, login).catch(() => ({})))[provider] || '';
  const command = String(body?.command || '').trim() || 'uname -sr; nproc; free -m | head -2';
  if (!providers[provider]) return json(400, { error: 'pick a provider' });
  if (!key) return json(400, { error: 'paste your provider API key, or connect this provider on the Providers page' });
  if (command.length > 4000) return json(400, { error: 'keep the command under 4000 characters' });
  const windows = body?.os === 'windows';
  const keys = { [provider]: key };
  const ctx = podCtx(env, login, fetchImpl, waitUntil);
  const t0 = Date.now();
  const made = await createPod(providers, keys, windows ? { provider, os: 'windows', cpu: 4, ram: 16 } : { provider, cpu: 2, ram: 4 }, ctx);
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

// The page where a person lets an agent in: no script runs on it and no other page can show it in a frame.
const APPROVE_HEADERS = { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", 'cache-control': 'no-store', 'referrer-policy': 'same-origin' };

// An agent sees and starts only the pods of its own grant. Everything else is as for a person's key.
function forAgent(env, ctx, agent, providers) {
  const { listPods: all } = ctx;
  const id = agent.grant.id;
  ctx.owns = (pod) => agentOwns(env, id, pod);
  ctx.listPods = async () => {
    const [pods, refs] = await Promise.all([all(), agentRefs(env, id)]);
    return pods.filter((p) => refs.has(p.id));
  };
  const inner = { ...ctx };
  ctx.start = (body) => agentStart(env, agent, body, { providers, ctx: inner });
}

// What a grant token opens: its own state and its keys. Never a pod.
async function grantRoute(env, request, path, token, { providers, fetchImpl }) {
  const g = env.DB ? await grantFor(env, token) : null;
  if (!g) return json(401, { error: 'this grant has ended. Ask for a new link: POST /v1/link', code: 'grant_ended' });
  const rate = await minuteLimitState(`grant:${g.id}`, { cache: env.LIMIT_CACHE, limit: LIMITS.perMinute });
  if (rate.over) return json(429, { error: 'too many requests for this grant. Wait a minute', code: 'slow_down' }, rate.reset);
  if (path === '/v1/grant' && request.method === 'GET') return json(200, await grantState(env, g));
  if (path === '/v1/grant' && request.method === 'DELETE') return json(200, await endGrant(env, g, { providers, fetchImpl, record: recorder(env, g.login) }));
  if (path === '/v1/agent-keys' && request.method === 'POST') {
    const body = await readJson(request);
    const r = body ? await makeKey(env, g, body) : { status: 400, body: { error: 'body is not JSON' } };
    return json(r.status, r.body, r.retryAfter);
  }
  const k = /^\/v1\/agent-keys\/([a-f0-9]{12})$/.exec(path);
  if (k && request.method === 'DELETE') {
    const r = await endKey(env, g.id, k[1]);
    return json(r.status, r.body, r.retryAfter);
  }
  return json(403, { error: 'a grant token only makes and ends keys. Make one with POST /v1/agent-keys and use that here', code: 'agent_key_needed' });
}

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
  return handleCore(request, env, opts);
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
  const site = { ...env, PUBLIC_ORIGIN: origin };

  // The home page speaks the visitor's language in place, without a redirect: src/i18n.js picks it. Such an answer is
  // private, so no shared cache gives one visitor's page to another. /nl and /hi/ (also /hi) are always Dutch and Hindi,
  // so they can be linked and indexed; they vary only by who is signed in.
  // An agent that asks for Markdown on the English home page gets a Markdown mirror. Dutch and Hindi visitors keep their
  // HTML page.
  if (request.method === 'GET' && path === '/' && wantsMarkdown(request.headers.get('accept')) && pickLang(request) === 'en') {
    return new Response(homeMarkdown(), {
      status: 200,
      headers: { 'content-type': 'text/markdown; charset=utf-8', vary: acceptVary('Accept-Language, Cookie'), 'cache-control': 'private, max-age=0' },
    });
  }
  if (request.method === 'GET' && (path === '/' || path === '/nl' || path === '/hi')) {
    const lang = path === '/' ? pickLang(request) : path.slice(1);
    const headers = path === '/' ? { 'cache-control': 'private, max-age=300', vary: acceptVary('Accept-Language, Cookie') } : { 'cache-control': 'public, max-age=300', vary: 'Cookie' };
    return html(homePage({ origin, prices: priceTable(providers), size: DEFAULT_SIZE, lang }), 200, { ...headers, 'content-language': lang });
  }
  // Liveness for uptime probes: no key, no database read, so it stays up when D1 is slow.
  if (request.method === 'GET' && path === '/health') return json(200, { status: 'ok' });
  // flisk-sh/secrets tests a new service key here before it gives the caller its half (its ADR 0033).
  if (request.method === 'GET' && path === CHECK_PATH) {
    const rules = { callers: testersOf(env), aud: origin, now: Math.floor(Date.now() / 1000) };
    const jwt = await checkJwt(request, rules);
    return new Response(null, { status: jwt && !jwt.refused ? 204 : 401, headers: { 'cache-control': 'no-store' } });
  }
  // A person downloads or deletes their data on account.flisk.si (flisk-sh/connectors ADR 0136).
  const person = await personRoute(env, request, { origin, providers, fetchImpl });
  if (person) return person;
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
  // About, contact and privacy are one page each for every Flisk site (flisk-sh/gel ADR 0023).
  if (request.method === 'GET' && ['/about', '/contact', '/privacy'].includes(path)) return Response.redirect(`https://flisk.si${path}/`, 301);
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
    const key = new Request(new URL('/podlytics?rev=flisk-sans-v5', request.url).href);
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
    const switching = url.searchParams.get('switch') === '1';
    if (!switching && (await auth.read(request, site))) return redirect(next);
    if (env.DEV_LOGIN && isLocalHost(url.hostname)) return redirect(next, { 'set-cookie': await auth.cookie(site, { login: env.DEV_LOGIN, id: 1 }) });
    if (!auth.ready(env)) return html(messagePage('Sign-in is not set up', 'This copy of fleet does not know the key of login.flisk.si yet.'), 503);
    return auth.start(request, site, { next });
  }
  if (request.method === 'GET' && path === '/auth/done') {
    const { user, next } = await auth.done(request, site);
    if (!env.DB || !user) return html(messagePage('Sign-in failed', 'The sign-in link expired. Start again.'), 400, { 'set-cookie': auth.clearState(site) });
    if (!(await recordSignIn(env, user))) return html(messagePage(...OTHER_ACCOUNT), 403, { 'set-cookie': auth.clearState(site) });
    // A new account has no key to manage yet, so it lands on the Get started steps, not on the key list.
    const to = safeNext(next);
    const first = to === '/keys' && !(await listKeys(env, user.login)).length && !(await listPods(env, user.login)).length;
    return auth.finish(site, user, first ? '/console' : to);
  }
  if (request.method === 'POST' && path === '/auth/signout') {
    if (!auth.fromOurPages(request, site)) return html(messagePage('Not allowed', 'This form only works from fleet itself.'), 403);
    return redirect('/', { 'set-cookie': auth.signOut(site) });
  }

  // One address for API keys on every Flisk site (flisk-sh/.github docs/GLOSSARY.md).
  // The one address of usage on every Flisk site (flisk-sh/.github ADR-0022). Fleet has a list of events, not usage.
  if (request.method === 'GET' && path === '/usage') return redirect('https://platform.flisk.si/usage');
  const moved = request.method === 'GET' && oldPage(url);
  if (moved) return redirect(moved);

  // ---- cabinet
  const pageName = request.method === 'GET' ? path.slice(1) : '';
  if (path === '/console' || path.startsWith('/console/') || PAGES.includes(pageName)) {
    if (!env.DB) return html(messagePage('Sign-in is not set up', 'This copy of fleet has no key store yet.'), 503);
    const session = await auth.read(request, site);
    if (!session) return request.method === 'GET' ? redirect(`/auth/start?next=${encodeURIComponent(path + url.search)}`) : html(messagePage('Signed out', 'Sign in again.'), 401);
    const { login } = session;
    if (!(await ownsName(env, login, session.id))) return html(messagePage(...OTHER_ACCOUNT), 403, { 'set-cookie': auth.signOut(site) });
    await noteLogin(env, login);
    if (request.method === 'GET' && path === '/console/demo') return html(demoPage(), 200, { 'cache-control': 'no-store' });
    if (request.method === 'POST' && path === '/console/demo') {
      if (!auth.fromOurPages(request, site)) return json(403, { error: 'this only works from fleet itself' });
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
    if (request.method === 'GET' && path === '/link') {
      return html(approvePage({ ...(await linkPage(env, { login, r: url.searchParams.get('r'), providers })), limits: LIMITS }), 200, APPROVE_HEADERS);
    }
    if (request.method === 'GET' && (path === '/console' || PAGES.includes(pageName))) {
      return cabinet(env, origin, login, path === '/console' ? 'auto' : pageName, providers, { errorsOnly: url.searchParams.get('only') === 'errors', pod: (url.searchParams.get('pod') || '').length <= 200 ? url.searchParams.get('pod') : null });
    }
    if (request.method === 'POST') {
      if (!auth.fromOurPages(request, site)) return html(messagePage('Not allowed', 'This form only works from fleet itself.'), 403);
      if (path === '/console/link') {
        const form = await request.formData().catch(() => null);
        const done = await decide(env, { login, githubId: session.id, r: form?.get('r'), approve: form?.get('decision') === 'approve', days: form?.get('days'), usdDay: form?.get('usd_per_day'), providers });
        return html(decidedPage(done), done.error ? 400 : 200, APPROVE_HEADERS);
      }
      const ag = /^\/console\/agents\/([a-f0-9]{12})\/end$/.exec(path);
      if (ag) {
        const grant = (await liveGrants(env, login)).find((g) => g.id === ag[1]);
        const ended = grant && (await endGrant(env, grant, { providers, fetchImpl, record: recorder(env, login) }));
        const left = ended?.could_not_stop.length ? ` These pods could not be stopped and may still run: ${ended.could_not_stop.join(', ')}.` : ended?.one_was_starting_until ? ` One computer was still starting. Fleet stops it when it can; at the latest it ends ${ended.one_was_starting_until.slice(11, 16)} UTC.` : '';
        return cabinet(env, origin, login, 'keys', providers, ended && !left ? { notice: `${grant.name} has no access any more.` } : { error: ended ? `${grant.name} has no access any more.${left}` : 'No such agent.' });
      }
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
        // The answer is shown on the provider's own card, where the form's #p-<id> scrolls to.
        const bad = joined.error || keyShapeError(joined.value);
        if (bad) return cabinet(env, origin, login, 'providers', providers, { answer: { provider, text: bad } });
        const tested = await checkKey(providers[provider], joined.value.trim(), { fetchImpl });
        const replacing = Boolean((await listConnections(env, login))[provider]);
        const { saved, ...answer } = keyAnswer(tested, providers[provider], replacing);
        if (saved) await connectProvider(env, login, provider, joined.value);
        return cabinet(env, origin, login, 'providers', providers, { answer: { provider, ...answer } });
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

  // An agent asks for access and collects it: no key yet (src/grants.js).
  if (path === '/v1/link' || path === '/v1/link/token') {
    if (request.method !== 'POST') return json(405, { error: 'POST only' });
    if (!env.DB || !env.SESSION_SECRET) return json(503, { error: 'agent access is not set up on this copy of fleet' });
    if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return json(415, { error: 'send JSON, with content-type: application/json' });
    const text = await request.text();
    let body = null;
    try { body = text.length <= 2048 ? JSON.parse(text || '{}') : null; } catch { /* answered below */ }
    if (!body || typeof body !== 'object') return json(400, { error: 'body is not JSON, or longer than 2 KB' });
    const r = path === '/v1/link' ? await startLink(env, request, body, { origin }) : await collect(env, body, { origin });
    return json(r.status, r.body, r.retryAfter);
  }
  const sent = bearer(request);
  if (sent.startsWith('flg_')) return grantRoute(env, request, path, sent, { providers, fetchImpl });
  const agent = sent.startsWith('fla_') ? await agentFor(env, sent) : null;
  if (sent.startsWith('fla_') && !agent) return json(401, { error: 'this agent key has ended. Make a new one with your grant token: POST /v1/agent-keys', code: 'key_ended' });
  if (agent && Object.values(providers).some((p) => request.headers.has(p.keyHeader))) return json(400, { error: 'an agent key uses the account of the person who approved it. Leave the provider key header out', code: 'no_provider_headers' });

  // A Flisk service (chat, ship, platform, learn, bot, connectors) signs users in itself and calls the API for them with a signed JWT
  // (src/service-callers.js). The person comes from the token. Such a call is full access for that login and may also connect provider keys.
  const token = agent ? null : await tokenAccess(env, request, { path, origin });
  if (token?.refused) {
    console.warn(`service token refused: ${token.refused}`);
    return json(401, { error: 'service token refused' });
  }
  const service = token?.access;
  if (service) await noteLogin(env, service.login); // a service sends only the name; the fill adds the id
  const access = agent || service || (await accessForKey(env, sent));
  const login = access?.login;
  if (!login) return json(401, { error: `missing, revoked or unknown fleet key. An agent gets access by itself: POST ${origin}/v1/link, and one person presses Approve. A person makes a key at ${origin}/keys and sends it as "Authorization: Bearer fleet_..."`, code: 'no_key', next: { method: 'POST', url: `${origin}/v1/link`, body: { name: 'my-agent' }, docs: `${origin}/SKILL.md` } });
  // Every answer below carries the account's rate-limit headers, and a 429 adds Retry-After, so an agent can
  // slow down before it is stopped (RFC 9331 RateLimit names and the older X-RateLimit- ones).
  const rate = await minuteLimitState(agent ? `grant:${agent.grant.id}` : login, { cache: env.LIMIT_CACHE, ...(agent && { limit: LIMITS.perMinute }) });
  const withRate = (res) => {
    for (const [k, v] of Object.entries(rateHeaders(rate))) if (!res.headers.has(k)) res.headers.set(k, v);
    return res;
  };
  const apiJson = (status, body) => withRate(json(status, body));
  const apiOut = (result) => withRate(out(result));
  const apiRaw = (res) => withRate(res);
  if (rate.over) {
    const res = apiJson(429, { error: 'too many requests for this account: at most ' + rate.limit + ' a minute. Wait a minute' });
    res.headers.set('retry-after', String(rate.reset));
    return res;
  }
  const keys = { ...(await ownKeys(env, access.service)), ...(await keysFor(request, env, login, providers)) };
  // GEL's own checks (user agent "gel-...") are not someone using a tool.
  const counts = env.COUNTER && waitUntil && !request.headers.get('user-agent')?.startsWith('gel-');
  const ctx = { ...podCtx(env, login, fetchImpl, waitUntil), scope: access.scope, onCall: counts ? (tool) => waitUntil(addCall(env.COUNTER, tool)) : undefined };
  if (agent) forAgent(env, ctx, agent, providers);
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
    if (!service) return apiJson(403, { error: 'provider keys can only be connected from the Console or a trusted site' });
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

  const ended = /^\/v1\/agent-keys\/([a-f0-9]{12})$/.exec(path);
  if (agent && ended && request.method === 'DELETE') {
    const r = ended[1] === agent.keyId ? await endKey(env, agent.grant.id, ended[1]) : { status: 403, body: { error: 'an agent key can end only itself', code: 'not_for_agents' } };
    return apiJson(r.status, r.body);
  }
  if (path.startsWith('/v1/agent-keys') || path === '/v1/grant') return apiJson(403, { error: 'this needs the grant token (flg_...)', code: 'grant_token_needed' });

  if (path === '/v1/pods' && request.method === 'POST') {
    const body = await readJson(request);
    if (!body) return apiJson(400, { error: 'body is not JSON' });
    if (ctx.start) return apiOut(await ctx.start(body));
    const def = body.provider === undefined && body.order === undefined && body.os !== 'windows' ? await getDefaultProvider(env, login) : null;
    const reqBody = def && providers[def] && (providers[def].demo || keys[def]) ? { ...body, provider: def } : body;
    return apiOut(await createPod(providers, keys, reqBody, ctx));
  }
  if (path === '/v1/pods' && request.method === 'GET') {
    const want = url.searchParams.get('status');
    const pods = await ctx.listPods();
    return apiJson(200, { pods: want ? pods.filter((p) => p.status === want) : pods });
  }
  const hist = /^\/v1\/pods\/([^/]+)\/history$/.exec(path);
  if (hist && agent && !(await ctx.owns(decodeURIComponent(hist[1])))) return apiJson(404, { error: 'no such pod', code: 'not_found' });
  if (hist && request.method === 'GET') return apiJson(200, { id: decodeURIComponent(hist[1]), history: (await listPodCalls(env, login, decodeURIComponent(hist[1]))).map(callItem) });
  const m = /^\/v1\/pods\/([^/]+)(\/run|\/files|\/public)?$/.exec(path);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (!(await ctx.owns(id))) return apiJson(404, { error: 'no such pod', code: 'not_found', hint: 'List your pods with GET /v1/pods.' });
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
    if (m[2] === '/public' && agent) return apiJson(403, { error: 'an agent key cannot open a pod to the internet', code: 'not_for_agents' });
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
// org bar's profile icon can read it. data-flisk-as is the account the page was drawn for: the bar sends it as ?as= with its Log out,
// so an old tab cannot sign out an account that was switched to later (src/old-tab.js).
// Those responses are per-visitor, so they are private and never cached. Signed-out pages are untouched.
const LOGIN_HOOK = '<span data-flisk-login hidden></span>';
const OLD_TAB = 'You switched to another account in another tab. Nothing was changed.';
const namedForms = async (res, id) => ((res.headers.get('content-type') || '').startsWith('text/html') ? new Response(forAccount(await res.text(), id), res) : res);
export async function handle(request, env = {}, opts = {}) {
  const url = new URL(request.url);
  const own = new RegExp(`^/(console|auth/signout|${PAGES.join('|')})(/|$)`).test(url.pathname) ? await auth.read(request, { ...env, PUBLIC_ORIGIN: env.PUBLIC_ORIGIN || url.origin }) : null;
  if (request.method === 'POST' && isOldTab(url, own)) {
    if (!(request.headers.get('content-type') || '').includes('form') ) return json(409, { error: `${OLD_TAB} Reload this page.` });
    return html(messagePage('You switched account', `${OLD_TAB} You are signed in as ${own.login}.`), 409);
  }
  const res = own ? await namedForms(await route(request, env, opts), own.id) : await route(request, env, opts);
  if (request.method !== 'GET' || !/flisk_fleet=/.test(request.headers.get('cookie') || '') || !(res.headers.get('content-type') || '').startsWith('text/html')) return res;
  const person = own || (await auth.read(request, { ...env, PUBLIC_ORIGIN: env.PUBLIC_ORIGIN || new URL(request.url).origin }));
  if (!person?.login) return res;
  const body = await res.text();
  if (!body.includes(LOGIN_HOOK)) return new Response(body, res);
  const out = new Response(body.replace(LOGIN_HOOK, `<span data-flisk-login data-flisk-as="${esc(person.id)}" hidden>${esc(person.login)}</span>`), res);
  out.headers.set('cache-control', 'private, no-store');
  out.headers.append('vary', 'Cookie');
  return out;
}

export default {
  // waitUntil lets the usage log be written after the answer is sent, so logging adds no time to a call.
  fetch: async (request, env, ectx) => {
    const waitUntil = ectx?.waitUntil ? (p) => ectx.waitUntil(p) : null;
    fillLater(env, waitUntil);
    cleanLater(env, waitUntil);
    // A script of a page that fails in the visitor's browser goes to traces.flisk.si (src/shared/trace.js); the rest is src/trace.js.
    const browser = await fromBrowser(request, { TRACES: env.TRACES_INTAKE, CF_VERSION_METADATA: env.CF_VERSION_METADATA }, ectx);
    return withSecurityHeaders(browser ?? await handle(request, env, { waitUntil }).catch((e) => (console.error(`fleet failed: ${String(e)}`, e?.stack ?? e), json(500, { error: 'fleet failed' }))));
  },
};
