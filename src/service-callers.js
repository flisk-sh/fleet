// Which Flisk services may call fleet with an fs1 token, and for what (flisk-sh/connectors ADR 0126 and 0127).
// A change here changes who can start computers and spend a person's money: keep each list to what the caller uses.
// The public keys are Worker secrets that flisk-sh/secrets sets (FS1_PUB_<CALLER>_<time>). A caller without one is refused.
import { ServiceTokenError, serviceTokenOf, verifyServiceToken, withPublicKeys } from './service-token.js';

const POD = ['pod_create', 'pod_run', 'pod_write_file', 'pod_read_file', 'pod_stop'];
export const CALLERS = {
  // Reads, what a person approved in the gateway, and the hourly job that stops due computers.
  connectors: { actions: [...POD, 'pod_share', 'pod_list', 'connections'], why: ['approved', 'cleanup'] },
  chat: { actions: [...POD, 'pod_share', 'connections', 'connect_provider'], why: ['person', 'cleanup'] },
  ship: { actions: ['pod_create', 'pod_run', 'pod_write_file', 'pod_share', 'pod_stop', 'pod_list', 'connections', 'connect_provider', 'disconnect_provider'], why: ['person', 'cleanup'] },
  learn: { actions: [...POD, 'connections', 'connect_provider'], why: ['person'] },
  // A model picks bot's commands and nobody approves them, so it acts for its own login only.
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

export const callersOf = (env) => withPublicKeys(CALLERS, env);

// Anything that is not a read runs once per token, so a copied token cannot start a second computer or run a second command.
async function firstUse(env, { jti, exp }, now) {
  await env.DB.prepare('DELETE FROM fleet_service_tokens WHERE exp <= ?').bind(now).run();
  const { meta } = await env.DB.prepare('INSERT OR IGNORE INTO fleet_service_tokens (jti, exp) VALUES (?, ?)').bind(jti, exp).run();
  return meta.changes === 1;
}

// null when the request carries no service token. Else {access} like serviceAccess() in index.js, or {refused: reason}.
export async function tokenAccess(env, request, { path, origin, now = Math.floor(Date.now() / 1000) }) {
  if (!/^Service(\s|$)/i.test(request.headers.get('authorization') || '')) return null;
  try {
    const got = await verifyServiceToken(serviceTokenOf(request), { callers: callersOf(env), aud: origin, action: actionOf(request.method, path), now });
    if (got.why === 'cleanup' && got.action !== 'pod_stop') return { refused: 'why' };
    if (request.method !== 'GET' && !(await firstUse(env, got, now))) return { refused: 'used' };
    console.log(JSON.stringify({ fs1: got.iss, login: got.login, action: got.action, why: got.why, jti: got.jti }));
    return { access: { login: got.login, scope: 'full', service: true } };
  } catch (err) {
    if (!(err instanceof ServiceTokenError)) throw err;
    return { refused: err.reason };
  }
}
