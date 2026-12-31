// Tells usage.flisk.si (flisk-sh/usage) how long a computer ran, when fleet learns that it ended (flisk-sh/connectors ADR 0177).
// The person pays their provider, so the hours go with the provider's list price an hour. Never a command, a file or a key.
// Nothing waits on it: a computer stops the same way when Usage does not answer.
import { podRef } from './store.js';

const PROJECT = /^[A-Za-z0-9_-]{8,64}$/;
const quiet = (error) => console.warn(JSON.stringify({ usage: 'not counted', error: String(error).slice(0, 100) }));

/** The Flisk project a computer is for: a pointer that whoever starts it may give, and never a right. */
export const projectOf = (body) => (PROJECT.test(body?.project ?? '') ? body.project : null);

export async function noteProject(env, login, id, project) {
  if (!project) return;
  try {
    await env.DB.prepare('INSERT OR REPLACE INTO fleet_pod_projects (login, ref, project) VALUES (?, ?, ?)').bind(login, podRef(id), project).run();
  } catch (e) {
    console.warn(`project: ${String(e?.message).replace(/[\r\n]+/g, ' ')}`);
  }
}

// One report a computer: the same id and time however often the end is noticed, so Usage counts it once.
export async function reportEnd(env, login, id) {
  if (!env.USAGE) return;
  try {
    const pod = await env.DB.prepare(
      `SELECT p.n, p.provider, p.price, p.started, p.stopped, p.gone, f.github_id AS person, j.project
       FROM fleet_pods p LEFT JOIN fleet_people f ON f.login = p.login LEFT JOIN fleet_pod_projects j ON j.login = p.login AND j.ref = p.ref
       WHERE p.login = ? AND p.ref = ? LIMIT 1`,
    ).bind(login, podRef(id)).first();
    // Without a GitHub id it would be counted as Flisk's own use, which it is not. A demo pod is not a computer.
    if (!pod?.person || pod.provider === 'demo') return;
    // "gone": the provider ended it and fleet noticed later, so it ran at most this long.
    const at = Date.parse(pod.stopped || pod.gone);
    const amount = Math.round((at - Date.parse(pod.started)) / 1000);
    if (!(amount > 0)) return;
    const said = await env.USAGE.report([{
      id: `fleet-pod:${pod.n}`, person: pod.person, at, meter: 'computer_seconds', amount, pays: 'own_account', provider: pod.provider,
      how: pod.stopped ? 'reported' : 'at_most',
      ...(typeof pod.price === 'number' && { price_hour: pod.price }),
      ...(pod.project && { project: pod.project }),
    }]);
    if (!said?.ok) quiet(said?.error);
  } catch (e) {
    quiet(e?.message ?? e);
  }
}
