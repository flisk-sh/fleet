// Which Flisk services may call fleet with a signed token, and for what (flisk-sh/connectors ADR 0126, 0127 and 0129).
// The token is a standard JWT (service-jwt.js), sent as Authorization: Bearer <jwt>. It is the only way a service calls fleet.
// A change here changes who can start computers and spend a person's money: keep each list to what the caller uses.
// The public keys are Worker secrets that flisk-sh/secrets sets (FS1_PUB_<CALLER>_<time>). A caller without one is refused.
import { ownsName } from './people.js';
import { CALLERS as PERSON_CALLERS } from './person-data.js';
import { connectedKeys } from './store.js';
import { vaultReady } from './vault.js';
import { callersWithKeys, ServiceJwtError, serviceJwtOf, verifyServiceJwt } from './service-jwt.js';

const POD = ['pod_create', 'pod_run', 'pod_write_file', 'pod_read_file', 'pod_stop'];
export const CALLERS = {
  // Reads, what a person approved in the gateway, and the hourly job that stops due computers.
  connectors: { actions: [...POD, 'pod_share', 'pod_list', 'connections'], why: ['approved', 'cleanup'] },
  chat: { actions: [...POD, 'pod_share', 'connections', 'connect_provider'], why: ['person', 'cleanup'] },
  ship: { actions: ['pod_create', 'pod_run', 'pod_write_file', 'pod_share', 'pod_stop', 'pod_list', 'connections', 'connect_provider', 'disconnect_provider'], why: ['person', 'cleanup'] },
  // code.flisk.si, the browser version of Flisk Code: one computer per signed-in person (flisk-sh/code ADR-186). It writes the
  // start files and never reads one: the person's code reaches them through the app on the computer.
  code: { actions: ['pod_create', 'pod_run', 'pod_write_file', 'pod_share', 'pod_stop', 'pod_list', 'connections', 'connect_provider'], why: ['person', 'cleanup'] },
  // platform.flisk.si shows a person their computers and stops one when they press the button (ADR 0132). It never starts one and never sees a key.
  platform: { actions: ['pod_list', 'connections', 'pod_stop'], why: ['person'] },
  learn: { actions: [...POD, 'connections', 'connect_provider'], why: ['person'] },
  // A model picks bot's commands and nobody approves them, so it acts for its own login only.
  // chat's daily live test (flisk-sh/chat scripts/e2e-live.mjs): its own key, made by flisk-sh/secrets, and only its own test login.
  'chat-e2e': { actions: [...POD, 'pod_share'], why: ['person'], logins: ['flisk-chat-e2e'] },
  bot: { actions: POD, why: ['person'], logins: ['flisk-bot'] },
};

const ROUTES = [
  ['POST', /^\/v1\/pods$/, 'pod_create'],
  ['GET', /^\/v1\/pods$/, 'pod_list'],
  ['POST', /^\/v1\/pods\/[^/]+\/run$/, 'pod_run'],
  ['PUT', /^\/v1\/pods\/[^/]+\/files$/, 'pod_write_file'],
  ['GET', /^\/v1\/pods\/[^/]+\/files$/, 'pod_read_file'],
  ['POST', /^\/v1\/pods\/[^/]+\/public$/, 'pod_share'],
  ['DELETE', /^\/v1\/pods\/[^/]+$/, 'pod_stop'],
  ['GET', /^\/v1\/connections$/, 'connections'],
  ['PUT', /^\/v1\/connections\/[^/]+$/, 'connect_provider'],
  ['DELETE', /^\/v1\/connections\/[^/]+$/, 'disconnect_provider'],
];
// The action a route runs, or null: /mcp and the call history have none, so no service token opens them.
export const actionOf = (method, path) => ROUTES.find(([m, re]) => m === method && re.test(path))?.[2] ?? null;

// flisk-sh/secrets tests a new service key at this path (its ADR 0033).
export const CHECK_PATH = '/fs1/check';

// bot has no person to connect a provider, so its computers run on the Daytona account its owner (BOT_OWNER) connected in the
// Console. Only a call bot itself signed gets that key, so signing in as "flisk-bot" does not, and no other provider is shared.
export async function ownKeys(env, service) {
  if (service !== 'bot' || !env.BOT_OWNER || !vaultReady(env)) return {};
  const { daytona } = await connectedKeys(env, env.BOT_OWNER).catch(() => ({}));
  return daytona ? { daytona } : {};
}

export const callersOf = (env) => callersWithKeys(CALLERS, env);
// Everyone with a key here. account opens /person-data and nothing else (person.js).
export const testersOf = (env) => callersWithKeys({ ...CALLERS, ...PERSON_CALLERS }, env);

const refusal = (err) => {
  if (err instanceof ServiceJwtError) return { refused: err.reason };
  throw err;
};

// The JWT check for GET /fs1/check, where flisk-sh/secrets tests a new key: null when the request carries no JWT.
export async function checkJwt(request, { callers, aud, now }) {
  const testers = Object.fromEntries(Object.entries(callers).map(([iss, { keys }]) => [iss, { keys, actions: ['check'], why: ['cleanup'] }]));
  try {
    const jwt = serviceJwtOf(request);
    return jwt && (await verifyServiceJwt(jwt, { callers: testers, aud, action: 'check', now }));
  } catch (err) {
    return refusal(err);
  }
}

// Anything that is not a read runs once per token, so a copied token cannot start a second computer or run a second command.
export async function firstUse(env, { jti, exp }, now) {
  await env.DB.prepare('DELETE FROM fleet_service_tokens WHERE exp <= ?').bind(now).run();
  const { meta } = await env.DB.prepare('INSERT OR IGNORE INTO fleet_service_tokens (jti, exp) VALUES (?, ?)').bind(jti, exp).run();
  return meta.changes === 1;
}

// null when the request carries no service token. Else {access: {login, scope, service}} or {refused: reason}.
export async function tokenAccess(env, request, { path, origin, now = Math.floor(Date.now() / 1000) }) {
  try {
    const jwt = serviceJwtOf(request);
    if (!jwt) return null;
    const rules = { callers: callersOf(env), aud: origin, action: actionOf(request.method, path), now };
    const got = await verifyServiceJwt(jwt, rules);
    if (got.why === 'cleanup' && got.action !== 'pod_stop') return { refused: 'why' };
    // A token that names the GitHub id (sub_id) is held to it like a sign-in: rows of another account stay shut.
    if (!(await ownsName(env, got.login, got.githubId))) return { refused: 'sub_id' };
    if (request.method !== 'GET' && !(await firstUse(env, got, now))) return { refused: 'used' };
    console.log(JSON.stringify({ service: got.iss, login: got.login, action: got.action, why: got.why, jti: got.jti }));
    return { access: { login: got.login, scope: 'full', service: got.iss } };
  } catch (err) {
    return refusal(err);
  }
}
