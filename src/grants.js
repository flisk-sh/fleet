// How an agent gets into Fleet without a secret that a person types or pastes (docs/adr/agent-access.md).
//   1. The agent asks:      POST /v1/link            -> a link for the person, and a device code it keeps
//   2. The person approves: /console?section=link    -> one click makes a grant: which account pays, how much a day, until when
//   3. The agent collects:  POST /v1/link/token      -> a grant token (flg_), shown once
//   4. It makes its keys:   POST /v1/agent-keys      -> a key (fla_) for an hour, as often as it needs, all under the one budget
// A grant token manages keys and starts nothing. A key works on pods and makes no keys. Only hashes are stored.
import { jwtVerify, SignJWT } from 'jose';
import { sha256 } from './auth.js';
import { minuteLimitState, untilMidnight } from './limit.js';
import { createPod, stopPod } from './route.js';
import { connectedKeys, getDefaultProvider, getLimits, listConnections, podRef } from './store.js';
import { vaultReady } from './vault.js';

export const LIMITS = {
  days: 7, maxDays: 30, usdDay: 1, maxUsdDay: 5, // what a grant may cost: the person picks within this
  open: 2, size: { cpu: 2, ram: 4 }, lifeMin: 30, // one size, because the cost is counted for it
  startsPerDay: 200, // tries that a provider refused count too: each is a row in a shared database
  keyMin: 60, maxKeyMin: 1440, liveKeys: 10, keysPerDay: 50, liveGrants: 5, perMinute: 60, linksPerMinute: 10,
};
const LINK_SECONDS = 600; // anybody who sees the link can approve it, so it ends soon
const NAMED_LINK_SECONDS = 86400; // only the person it is `for` can approve it, so it may wait until they are back at a screen
const COLLECT_SECONDS = 300; // after the link has ended, for a person who pressed Approve in the last second
const NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/;
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const MICRO = 1_000_000;

const iso = (ms) => new Date(ms).toISOString();
const secret = (prefix) => `${prefix}_${[...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
const bad = (status, code, error, extra = {}) => ({ status, body: { error, code, ...extra } });
const day = (now) => iso(now).slice(0, 10);
const usd = (micro) => Math.round(micro / 10_000) / 100;

// A provider ends the pod at the time fleet gave it, whatever runs there. Only such a one can keep a budget.
const usable = (providers, connected) => Object.keys(connected).filter((p) => providers[p]?.hardStop === true);

// ---- the link. Everything in it is signed, so a request that nobody approves is stored nowhere.
const linkKey = async (env) => new TextEncoder().encode(await sha256(`fleet-agent-link:${env.SESSION_SECRET}`));
const codeOf = (hash) => `${hash.slice(0, 4)}-${hash.slice(4, 8)}`.toUpperCase();

export async function readLink(env, r, now = Date.now(), slack = 0) {
  try {
    const { payload } = await jwtVerify(String(r), await linkKey(env), { algorithms: ['HS256'], typ: 'fleet-link', currentDate: new Date(now), clockTolerance: slack });
    return { hash: payload.h, name: payload.n, only: payload.f ?? null, days: payload.d, usdDay: payload.u, from: payload.c ?? '', at: payload.iat * 1000, code: codeOf(payload.h) };
  } catch {
    return null;
  }
}

const whole = (v, fallback, max) => (v === undefined ? fallback : Number.isInteger(v) && v >= 1 && v <= max ? v : null);

export async function startLink(env, request, body, { origin, now = Date.now() }) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const rate = await minuteLimitState(`link:${ip}`, { cache: env.LIMIT_CACHE, now, limit: LIMITS.linksPerMinute });
  if (rate.over) return { ...bad(429, 'slow_down', 'too many requests for a link from this address. Wait a minute'), retryAfter: rate.reset };
  const name = String(body?.name ?? 'agent');
  if (!NAME.test(name)) return bad(400, 'bad_name', 'name: 1 to 40 letters, digits, spaces, dots, dashes or underscores');
  const only = body?.for;
  if (only !== undefined && !(typeof only === 'string' && LOGIN.test(only))) return bad(400, 'bad_for', 'for: the GitHub name of the person who should approve');
  const days = whole(body?.days, LIMITS.days, LIMITS.maxDays);
  const usdDay = whole(body?.usd_per_day, LIMITS.usdDay, LIMITS.maxUsdDay);
  if (!days || !usdDay) return bad(400, 'bad_limits', `days: 1 to ${LIMITS.maxDays}; usd_per_day: 1 to ${LIMITS.maxUsdDay}, whole numbers`);
  const seconds = only ? NAMED_LINK_SECONDS : LINK_SECONDS;
  const s = secret('fld');
  const h = await sha256(s);
  const place = [request.cf?.city, request.cf?.country].filter(Boolean).join(', ').slice(0, 40);
  const r = await new SignJWT({ h, n: name, d: days, u: usdDay, ...(only && { f: only }), ...(place && { c: place }) })
    .setProtectedHeader({ alg: 'HS256', typ: 'fleet-link' }).setIssuedAt(Math.floor(now / 1000)).setExpirationTime(Math.floor(now / 1000) + seconds).sign(await linkKey(env));
  const link = `${origin}/console?section=link&r=${r}`;
  return { status: 200, body: {
    device_code: `${s}.${r}`, user_code: codeOf(h), verification_uri: `${origin}/console`, verification_uri_complete: link, interval: 10, expires_in: seconds,
    next: `Show the person this link and the code ${codeOf(h)}. Then call POST ${origin}/v1/link/token with {"device_code": "..."} every 10 seconds. Keep device_code to yourself.`,
  } };
}

export async function collect(env, body, { origin, now = Date.now() }) {
  const code = String(body?.device_code ?? '');
  const at = code.indexOf('.');
  const link = at > 0 ? await readLink(env, code.slice(at + 1), now, COLLECT_SECONDS) : null;
  if (!link) return bad(400, 'expired_token', 'expired_token');
  if ((await sha256(code.slice(0, at))) !== link.hash) return bad(400, 'invalid_grant', 'invalid_grant');
  const rate = await minuteLimitState(`poll:${link.hash}`, { cache: env.LIMIT_CACHE, now, limit: 12 });
  if (rate.over) return bad(400, 'slow_down', 'slow_down');
  const row = await env.DB.prepare('SELECT * FROM fleet_grants WHERE request_hash = ?').bind(link.hash).first();
  if (!row) return bad(400, 'authorization_pending', 'authorization_pending');
  if (row.state !== 'approved') return bad(400, 'access_denied', 'access_denied');
  const token = secret('flg');
  const got = await env.DB.prepare("UPDATE fleet_grants SET token_hash = ? WHERE id = ? AND token_hash IS NULL AND state = 'approved'").bind(await sha256(token), row.id).run();
  if (got.meta.changes !== 1) return bad(400, 'invalid_grant', 'this grant was collected already. Ask for a new link');
  return { status: 200, body: {
    grant_token: token, approved_by: row.login, ends: row.ends, limits: limitsOf(row),
    next: `Write grant_token to a file only you can read, and do not print it. Check that ${row.login} is the person you work for before you upload anything. Then POST ${origin}/v1/agent-keys with it as the Bearer token.`,
  } };
}

const limitsOf = (g) => ({ usd_per_day: usd(g.usd_day_micro), open_pods: LIMITS.open, pod: { ...LIMITS.size, minutes: LIMITS.lifeMin } });

// ---- the person's side
export async function decide(env, { login, githubId, r, approve, days, usdDay, providers, now = Date.now() }) {
  const link = await readLink(env, r, now);
  if (!link) return { error: 'This link has ended. Ask the agent for a new one.' };
  if (link.only && link.only.toLowerCase() !== login.toLowerCase()) return { error: `This link is for ${link.only}, and you are signed in as ${login}.` };
  if (!Number.isSafeInteger(githubId)) return { error: 'Sign out and in again, then open the link once more.' };
  const d = whole(Number(days), null, LIMITS.maxDays), u = whole(Number(usdDay), null, LIMITS.maxUsdDay);
  if (approve && (!d || !u)) return { error: 'Pick the days and the money again.' };
  if (approve && !usable(providers, vaultReady(env) ? await listConnections(env, login) : {}).length) return { error: 'Connect E2B first: an agent needs an account that a computer can run on.' };
  const id = (await sha256(`grant:${link.hash}`)).slice(0, 12);
  const made = await env.DB.prepare('INSERT OR IGNORE INTO fleet_grants (id, login, github_id, request_hash, name, state, usd_day_micro, created, ends) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ? = 0 OR (SELECT COUNT(*) FROM fleet_grants WHERE login = ? AND state = \'approved\' AND ends > ?) < ?')
    .bind(id, login, githubId, link.hash, link.name, approve ? 'approved' : 'denied', (u || 0) * MICRO, iso(now), iso(now + (d || 0) * 86400_000), approve ? 1 : 0, login, iso(now), LIMITS.liveGrants).run();
  if (made.meta.changes === 1) return { done: approve ? 'approved' : 'denied', name: link.name };
  // A double click, or Back and the other button: say what is true now, not what this click asked.
  const was = await env.DB.prepare('SELECT state FROM fleet_grants WHERE request_hash = ? AND login = ?').bind(link.hash, login).first();
  if (was) return { done: was.state, name: link.name };
  const taken = await env.DB.prepare('SELECT 1 AS ok FROM fleet_grants WHERE request_hash = ?').bind(link.hash).first();
  return { error: taken ? 'This link was used already.' : `You have ${LIMITS.liveGrants} agents with access. End one first.` };
}

export async function liveGrants(env, login, now = Date.now()) {
  const { results } = await env.DB.prepare("SELECT * FROM fleet_grants WHERE login = ? AND state = 'approved' AND ends > ? ORDER BY created DESC").bind(login, iso(now)).all();
  return results;
}

export async function linkPage(env, { login, r, providers, now = Date.now() }) {
  const link = await readLink(env, r, now);
  const connected = vaultReady(env) ? await listConnections(env, login) : {};
  return { link, r, login, wrongPerson: Boolean(link?.only && link.only.toLowerCase() !== login.toLowerCase()), accounts: usable(providers, connected).map((p) => providers[p].label) };
}

// Keys first, so nothing new starts, then the pods that still run. Says which ones it could not stop, and until when a start that
// was not finished may leave one running: agentStart stops such a pod itself as soon as it has an id.
export async function endGrant(env, grant, { providers, fetchImpl, record, now = Date.now() }) {
  await env.DB.batch([
    env.DB.prepare("UPDATE fleet_grants SET state = 'ended' WHERE id = ?").bind(grant.id),
    env.DB.prepare('DELETE FROM fleet_agent_keys WHERE grant_id = ?').bind(grant.id),
  ]);
  const { results } = await env.DB.prepare('SELECT * FROM fleet_agent_starts WHERE grant_id = ? AND stopped IS NULL AND ends > ?').bind(grant.id, iso(now)).all();
  const keys = results.length ? await connectedKeys(env, grant.login) : {};
  const left = [];
  for (const s of results.filter((x) => x.ref)) {
    if ((await stopPod(providers, keys, s.ref, { fetchImpl, record })).status !== 200) left.push(s.ref);
  }
  const starting = results.filter((x) => !x.ref).map((x) => x.ends).sort((a, b) => b.localeCompare(a))[0];
  return { ended: true, could_not_stop: left, ...(starting && { one_was_starting_until: starting }) };
}

// ---- the agent's side
const liveGrantBy = (env, where, value, now) => env.DB.prepare(`SELECT g.* FROM ${where} AND g.state = 'approved' AND g.ends > ?`).bind(value, iso(now)).first();

export async function grantFor(env, token, now = Date.now()) {
  return liveGrantBy(env, 'fleet_grants g WHERE g.token_hash = ?', await sha256(token), now);
}

export async function agentFor(env, key, now = Date.now()) {
  const row = await env.DB.prepare("SELECT g.*, k.id AS key_id FROM fleet_agent_keys k JOIN fleet_grants g ON g.id = k.grant_id WHERE k.hash = ? AND k.expires > ? AND g.state = 'approved' AND g.ends > ?")
    .bind(await sha256(key), iso(now), iso(now)).first();
  return row ? { login: row.login, scope: 'full', grant: row, keyId: row.key_id } : null;
}

const spentToday = async (env, id, now) => (await env.DB.prepare('SELECT COALESCE(SUM(cost_micro), 0) AS s FROM fleet_agent_starts WHERE grant_id = ? AND started >= ?').bind(id, day(now)).first()).s;
const openNow = async (env, id, now) => (await env.DB.prepare('SELECT COUNT(*) AS c FROM fleet_agent_starts WHERE grant_id = ? AND stopped IS NULL AND ends > ?').bind(id, iso(now)).first()).c;

export async function grantState(env, g, now = Date.now()) {
  return { approved_by: g.login, name: g.name, ends: g.ends, limits: limitsOf(g), used_today_usd: usd(await spentToday(env, g.id, now)), open_pods: await openNow(env, g.id, now) };
}

// Seconds until a new key may be made: when the first live one ends, or tomorrow when the number of a day is used up.
async function untilNextKey(env, grantId, now) {
  const { today } = await env.DB.prepare('SELECT COUNT(*) AS today FROM fleet_agent_keys WHERE grant_id = ? AND created >= ?').bind(grantId, day(now)).first();
  if (today >= LIMITS.keysPerDay) return untilMidnight(now);
  const { ends } = await env.DB.prepare('SELECT MIN(expires) AS ends FROM fleet_agent_keys WHERE grant_id = ? AND expires > ?').bind(grantId, iso(now)).first();
  return ends ? Math.max(1, Math.ceil((Date.parse(ends) - now) / 1000)) : 1;
}

export async function makeKey(env, g, body, now = Date.now()) {
  const name = String(body?.name ?? 'work');
  if (!NAME.test(name)) return bad(400, 'bad_name', 'name: 1 to 40 letters, digits, spaces, dots, dashes or underscores');
  const minutes = whole(body?.minutes, LIMITS.keyMin, LIMITS.maxKeyMin);
  if (!minutes) return bad(400, 'bad_minutes', `minutes: a whole number from 1 to ${LIMITS.maxKeyMin}`);
  const key = secret('fla');
  const hash = await sha256(key);
  const expires = iso(Math.min(now + minutes * 60_000, Date.parse(g.ends)));
  // One statement counts and writes, so keys asked for at the same moment cannot pass the limits.
  const made = await env.DB.prepare(`INSERT INTO fleet_agent_keys (hash, id, grant_id, login, name, created, expires) SELECT ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM fleet_agent_keys WHERE grant_id = ? AND expires > ?) < ? AND (SELECT COUNT(*) FROM fleet_agent_keys WHERE grant_id = ? AND created >= ?) < ?`)
    .bind(hash, hash.slice(0, 12), g.id, g.login, name, iso(now), expires, g.id, iso(now), LIMITS.liveKeys, g.id, day(now), LIMITS.keysPerDay).run();
  if (made.meta.changes !== 1) return { ...bad(429, 'too_many_keys', `at most ${LIMITS.liveKeys} live keys and ${LIMITS.keysPerDay} new ones a day. End one with DELETE /v1/agent-keys/<id>`), retryAfter: await untilNextKey(env, g.id, now) };
  return { status: 201, body: { key, id: hash.slice(0, 12), expires_at: expires } };
}

// An ended key stays as a row without power until tomorrow, so ending keys does not reset the count of a day.
export async function endKey(env, grantId, id, now = Date.now()) {
  const r = await env.DB.prepare('UPDATE fleet_agent_keys SET expires = ? WHERE grant_id = ? AND id = ? AND expires > ?').bind(iso(now), grantId, id, iso(now)).run();
  return r.meta.changes === 1 ? { status: 200, body: { ended: true } } : bad(404, 'not_found', 'no such live key');
}

export async function agentOwns(env, grantId, id) {
  return Boolean(await env.DB.prepare('SELECT 1 AS ok FROM fleet_agent_starts WHERE grant_id = ? AND ref = ? LIMIT 1').bind(grantId, podRef(id)).first());
}
export async function agentRefs(env, grantId) {
  const { results } = await env.DB.prepare('SELECT ref FROM fleet_agent_starts WHERE grant_id = ? AND ref IS NOT NULL').bind(grantId).all();
  return new Set(results.map((r) => r.ref));
}

// Whoever stops an agent's pod, it costs what it ran, one minute at least. A pod that the provider no longer knows keeps its whole
// cost: it may be on another account and still run.
export async function settle(env, login, id, { gone = false, now = Date.now() } = {}) {
  const s = await env.DB.prepare('SELECT * FROM fleet_agent_starts WHERE login = ? AND ref = ? AND stopped IS NULL').bind(login, podRef(id)).first();
  if (!s) return;
  const full = Date.parse(s.ends) - Date.parse(s.started), ran = Math.min(full, Math.max(60_000, now - Date.parse(s.started)));
  await env.DB.prepare('UPDATE fleet_agent_starts SET stopped = ?, cost_micro = ? WHERE id = ? AND stopped IS NULL').bind(iso(now), gone ? s.cost_micro : Math.ceil(s.cost_micro * (ran / full)), s.id).run();
}

const CLEAR_NO = /^HTTP (?:400|401|402|403|429)\b/; // the provider said no: nothing runs there

// Starts a pod for an agent. The money for its whole life is taken from the day's budget before the provider is asked.
export async function agentStart(env, { grant: g, keyId }, body, { providers, ctx, now = Date.now() }) {
  const no = (status, code, error) => ({ status, error, code });
  if (body?.public) return no(403, 'not_for_agents', 'an agent key cannot make a public pod');
  if (body?.os !== undefined && body.os !== 'linux') return no(403, 'not_for_agents', 'an agent key starts Linux pods only');
  const { cpu, ram } = LIMITS.size;
  if (Number(body?.cpu ?? cpu) > cpu || Number(body?.ram ?? ram) > ram) return no(400, 'too_big', `an agent key starts pods of ${cpu} vCPU and ${ram} GB`);
  let limits, stored, preferred;
  try {
    [limits, stored, preferred] = await Promise.all([getLimits(env, g.login), connectedKeys(env, g.login), getDefaultProvider(env, g.login)]);
  } catch {
    return no(503, 'try_again', 'fleet could not read the limits of this account, so it starts nothing. Try again');
  }
  if (limits.maxCpu < cpu || limits.maxRam < ram) return no(403, 'over_own_limit', `${g.login} allows at most ${limits.maxCpu} vCPU and ${limits.maxRam} GB a pod, and an agent's pod has ${cpu} and ${ram}. They can change it in the Console under Limits`);
  const can = usable(providers, stored).filter((p) => providers[p].price(LIMITS.size) > 0);
  if (body?.provider !== undefined && !can.includes(body.provider)) return no(400, 'provider_not_for_agents', `an agent key can use: ${can.join(', ') || 'no provider of this account'}`);
  const provider = body?.provider ?? (can.includes(preferred) ? preferred : can.sort((a, b) => providers[a].price(LIMITS.size) - providers[b].price(LIMITS.size))[0]);
  if (!provider) return no(409, 'no_provider', `${g.login} has no connected provider that an agent can use. Ask them to connect E2B in the Console. Nothing was started`);
  // No pod outlives the grant: after its end nobody but the person's own account could stop it.
  const minutes = Math.min(LIMITS.lifeMin, limits.lifetimeMin, Math.floor((Date.parse(g.ends) - now) / 60_000));
  if (minutes < 1) return no(403, 'grant_ending', 'this grant ends in less than a minute. Ask for a new link');
  const cost = Math.ceil((providers[provider].price(LIMITS.size) * MICRO * minutes) / 60);
  const id = crypto.randomUUID(), t = iso(now);
  const took = await env.DB.prepare(`INSERT INTO fleet_agent_starts (id, grant_id, key_id, login, provider, cost_micro, started, ends) SELECT ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COALESCE(SUM(cost_micro), 0) FROM fleet_agent_starts WHERE grant_id = ? AND started >= ?) + ? <= ?
      AND (SELECT COUNT(*) FROM fleet_agent_starts WHERE grant_id = ? AND stopped IS NULL AND ends > ?) < ?
      AND (SELECT COUNT(*) FROM fleet_agent_starts WHERE grant_id = ? AND started >= ?) < ?
      AND EXISTS (SELECT 1 FROM fleet_grants WHERE id = ? AND state = 'approved' AND ends > ?)`)
    .bind(id, g.id, keyId, g.login, provider, cost, t, iso(now + minutes * 60_000), g.id, day(now), cost, g.usd_day_micro, g.id, t, LIMITS.open, g.id, day(now), LIMITS.startsPerDay, g.id, t).run();
  if (took.meta.changes !== 1) {
    if ((await openNow(env, g.id, now)) >= LIMITS.open) return no(409, 'too_many_open', `at most ${LIMITS.open} pods at once. Stop one first`);
    if ((await spentToday(env, g.id, now)) + cost <= g.usd_day_micro) return { ...no(429, 'too_many_starts', `at most ${LIMITS.startsPerDay} starts a day. It starts again at midnight UTC`), retryAfter: untilMidnight(now) };
    return no(402, 'budget_reached', `the ${usd(g.usd_day_micro)} USD a day of this grant are used. It starts again at midnight UTC. Only a new approval gives more`);
  }
  const free = () => env.DB.prepare('UPDATE fleet_agent_starts SET stopped = ?, cost_micro = 0 WHERE id = ?').bind(iso(now), id).run();
  const made = await createPod(providers, { [provider]: stored[provider] }, { cpu, ram, provider }, { ...ctx, getLimits: async () => ({ ...limits, lifetimeMin: minutes }) });
  if (made.status === 201) {
    // The person may have ended the access while the provider was starting it. Then the pod goes again, and the agent never gets its id.
    let kept = false;
    try {
      const r = await env.DB.prepare("UPDATE fleet_agent_starts SET ref = ? WHERE id = ? AND EXISTS (SELECT 1 FROM fleet_grants WHERE id = ? AND state = 'approved')").bind(podRef(made.pod.id), id, g.id).run();
      kept = r.meta.changes === 1;
    } catch { /* fleet cannot note this pod, so nobody could end it: it goes too */ }
    if (!kept) {
      const gone = await stopPod(providers, { [provider]: stored[provider] }, made.pod.id, ctx);
      if (gone.status === 200) await free().catch(() => {});
      return no(409, 'grant_ended', gone.status === 200 ? 'the access was ended while this pod started, or fleet could not note it, so it was stopped' : `the access was ended while this pod started, and the pod could not be stopped. It ends by ${iso(now + minutes * 60_000)}`);
    }
    return { ...made, pod: { ...made.pod, paid_by: g.login, ends: iso(now + minutes * 60_000) } };
  }
  // Refused by fleet or clearly by the provider: the money goes back. Anything else may have left a pod running, so it stays taken.
  if (!made.failed || made.failed.every((f) => CLEAR_NO.test(f.error))) await free();
  return made;
}
