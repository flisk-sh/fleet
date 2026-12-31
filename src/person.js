// How fleet answers account.flisk.si when a person downloads or deletes their data (flisk-sh/connectors ADR 0136). The rules of the
// two calls are in person-data.js, which is shared. This file says what fleet keeps, and in which order it goes.
import { claimLogin } from './people.js';
import { personData } from './person-data.js';
import { stopPod } from './route.js';
import { firstUse } from './service-callers.js';
import * as jwt from './service-jwt.js';
import { connectedKeys, recordPod } from './store.js';

const HOUR = 3600;
const BACKUP_DAYS = 30;
const MAX_CALLS = 10_000; // rows of the usage log in one download
const STOPS_PER_CALL = 30; // Cloudflare allows 50 outgoing calls a request; account asks again for the rest

// Every table is kept by login. fleet_people says which logins are this account's: it can have more than one, after a new name.
const MINE = 'login IN (SELECT login FROM fleet_people WHERE github_id = ?)';
const TABLES = ['fleet_keys', 'fleet_provider_keys', 'fleet_pods', 'fleet_calls', 'fleet_limits', 'fleet_prefs', 'fleet_grants', 'fleet_agent_keys', 'fleet_agent_starts', 'fleet_pod_projects'];
const OPEN = `SELECT login, provider, ref FROM fleet_pods WHERE ${MINE} AND ref IS NOT NULL AND stopped IS NULL AND gone IS NULL ORDER BY n DESC`;

async function read({ env, fetchImpl }, person) {
  await claimLogin(env, person, fetchImpl);
  const mine = async (sql) => (await env.DB.prepare(sql).bind(person.githubId).all()).results;
  const [keys, providers, pods, calls, limits, prefs, agents, starts, projects] = await Promise.all([
    mine(`SELECT name, hint, scope, created, last_used FROM fleet_keys WHERE ${MINE} ORDER BY created`),
    mine(`SELECT provider, created FROM fleet_provider_keys WHERE ${MINE} ORDER BY provider`),
    mine(`SELECT ref, provider, cpu, ram, price, started, stopped, gone, moved_from, failed_start FROM fleet_pods WHERE ${MINE} ORDER BY n`),
    mine(`SELECT at, kind, provider, ref, status, ms, error, detail, exit_code FROM fleet_calls WHERE ${MINE} ORDER BY n DESC LIMIT ${MAX_CALLS + 1}`),
    mine(`SELECT pods_per_day, max_cpu, max_ram, lifetime_min, updated FROM fleet_limits WHERE ${MINE}`),
    mine(`SELECT default_provider, updated FROM fleet_prefs WHERE ${MINE}`),
    mine(`SELECT name, state, usd_day_micro, created, ends FROM fleet_grants WHERE ${MINE} ORDER BY created`),
    mine(`SELECT ref, provider, cost_micro, started, ends, stopped FROM fleet_agent_starts WHERE ${MINE} ORDER BY started`),
    mine(`SELECT ref, project FROM fleet_pod_projects WHERE ${MINE} ORDER BY ref`),
  ]);
  return {
    fleet_keys: keys,
    connected_providers: providers,
    computers: pods.map(({ moved_from, failed_start, ...p }) => ({ ...p, moved_from: JSON.parse(moved_from), failed_start: failed_start && JSON.parse(failed_start) })),
    calls: calls.slice(0, MAX_CALLS),
    limits,
    default_provider: prefs,
    agents_with_access: agents,
    computers_started_by_agents: starts,
    computer_projects: projects,
    not_in_this_file: ['The keys themselves.', ...(calls.length > MAX_CALLS ? [`Calls older than the last ${MAX_CALLS}.`] : [])],
  };
}

async function remove({ env, fetchImpl, providers }, person, seconds) {
  await claimLogin(env, person, fetchImpl);
  const id = person.githubId;
  const db = env.DB;
  const rows = async (sql) => (await db.prepare(sql).bind(id).all()).results;
  const { results: logins } = await db.prepare('SELECT login FROM fleet_people WHERE github_id = ?').bind(id).all();
  const keys = Object.fromEntries(await Promise.all(logins.map(async ({ login }) => [login, await connectedKeys(env, login)])));
  const canStop = (pod) => Boolean(providers[pod.provider] && keys[pod.login]?.[pod.provider]);

  // 0. End what agents may do, so none starts a computer meanwhile.
  await db.prepare(`UPDATE fleet_grants SET state = 'ended' WHERE ${MINE}`).bind(id).run();
  // 1. Stop the computers. If one cannot be stopped, nothing is deleted. A demo pod is not a computer.
  const openPods = async () => (await rows(OPEN)).filter((p) => !providers[p.provider]?.demo);
  const results = await Promise.all((await openPods()).filter(canStop).slice(0, STOPS_PER_CALL).map((pod) =>
    stopPod(providers, keys[pod.login], pod.ref, { fetchImpl, record: (type, data) => recordPod(env, pod.login, type, data) })));
  if (!results.every((r) => r.status === 200)) throw new Error('a computer could not be stopped');
  // A start that is not finished writes its rows after us. It has two minutes; then it was a start that failed.
  const starting = await rows(`SELECT 1 FROM fleet_agent_starts WHERE ${MINE} AND ref IS NULL AND stopped IS NULL AND started > '${new Date((seconds - 120) * 1000).toISOString()}'`);
  if (starting.length) return { status: 'in_progress', stays: [] };
  const left = await openPods();
  if (left.some(canStop)) return { status: 'in_progress', stays: [] }; // more than one round, or one started meanwhile

  // 2 and 3 of ADR 0136: fleet has no access to give back (a provider key is ended at the provider) and no public pages.
  const saved = await rows(`SELECT DISTINCT provider FROM fleet_provider_keys WHERE ${MINE} ORDER BY provider`);
  // 4. The rows. fleet_people last: the others are found through it.
  await db.batch([
    ...TABLES.map((t) => db.prepare(`DELETE FROM ${t} WHERE ${MINE}`).bind(id)),
    db.prepare('DELETE FROM fleet_people WHERE github_id = ?').bind(id),
  ]);

  const label = (provider) => providers[provider]?.label || provider;
  const unknown = Object.groupBy(left, (p) => p.provider);
  return {
    status: 'completed',
    stays: [
      ...Object.entries(unknown).map(([provider, pods]) => ({
        what: `${pods.length === 1 ? 'A computer' : `${pods.length} computers`} at ${label(provider)}, if still running: ${pods.slice(0, 5).map((p) => p.ref).join(', ')}${pods.length > 5 ? ' and older ones' : ''}`,
        why: 'Fleet never saw it stop and has no key to stop it. Look in your account there, because it can cost you money.', until: null,
      })),
      ...saved.map(({ provider }) => ({ what: `Your key for ${label(provider)}`, why: 'Fleet deleted its copy. Only you can end the key itself, in your account there.', until: null })),
      { what: "Copies in our provider's backups", why: 'They cannot be deleted one by one. They expire by themselves.', until: new Date((seconds + BACKUP_DAYS * 24 * HOUR) * 1000).toISOString().slice(0, 10) },
    ],
  };
}

// The people deleted in the last hour, in the table of used tokens: a row there goes away by itself after its time.
const recent = async (db, seconds) => (await db.prepare("SELECT COUNT(*) AS n FROM fleet_service_tokens WHERE jti LIKE 'person:%' AND exp > ?").bind(seconds).first()).n;
async function countDelete(db, { githubId }, seconds) {
  await db.prepare('INSERT INTO fleet_service_tokens (jti, exp) VALUES (?, ?) ON CONFLICT(jti) DO UPDATE SET exp = excluded.exp').bind(`person:${githubId}`, seconds + HOUR).run();
  return recent(db, seconds);
}

/** The answer to /person-data, or null for every other path. */
export function personRoute(env, request, { origin, providers, fetchImpl, now = Date.now() }) {
  const seconds = Math.floor(now / 1000);
  const ctx = { env, providers, fetchImpl };
  return personData(request, {
    jwt, env, now, service: 'fleet', origin,
    read: (person) => read(ctx, person),
    remove: (person) => remove(ctx, person, seconds),
    firstUse: (used) => firstUse(env, used, seconds),
    countDelete: (person) => countDelete(env.DB, person, seconds),
    recent: () => recent(env.DB, seconds),
  });
}
