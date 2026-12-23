// Hides the secrets in the log rows from before redact.js, a few hundred rows behind a request (no cron trigger: the free plan has
// five for the account). fleet_cleanups remembers how far it is. It goes on for a day after the migration, so the rows an old copy
// of the Worker wrote during the deploy are covered too. Remove this file, its table and its call once `until` has passed.
import { hideSecrets } from './redact.js';

const NAME = 'secrets-in-calls';
const ROWS = 300;
const ROUNDS = 3;
const EVERY = 20_000;

/** Returns true when there is nothing left to do, now or later. */
export async function cleanCalls(env, now = Date.now()) {
  for (let round = 0; round < ROUNDS; round++) {
    const job = await env.DB.prepare('SELECT at_n, until FROM fleet_cleanups WHERE name = ?').bind(NAME).first();
    if (!job) return true;
    const { results } = await env.DB.prepare('SELECT n, detail, error FROM fleet_calls WHERE n > ? ORDER BY n LIMIT ?').bind(job.at_n, ROWS).all();
    if (!results.length) return now > Date.parse(job.until);
    const changed = [];
    for (const { n, detail, error } of results) {
      const row = { n, detail: detail && hideSecrets(detail), error: error && hideSecrets(error) };
      if (row.detail !== detail || row.error !== error) changed.push(row);
    }
    if (changed.length) {
      await env.DB.prepare("UPDATE fleet_calls SET detail = j.value ->> 'detail', error = j.value ->> 'error' FROM json_each(?) AS j WHERE fleet_calls.n = j.value ->> 'n'").bind(JSON.stringify(changed)).run();
    }
    await env.DB.prepare('UPDATE fleet_cleanups SET at_n = MAX(at_n, ?) WHERE name = ?').bind(results.at(-1).n, NAME).run();
  }
  return false;
}

const next = new WeakMap(); // database -> when this isolate looks again
export function cleanLater(env, waitUntil, now = Date.now()) {
  if (!waitUntil || !env.DB || now < (next.get(env.DB) ?? 0)) return;
  next.set(env.DB, now + EVERY);
  waitUntil(cleanCalls(env, now).then((done) => { if (done) next.set(env.DB, Infinity); }, (e) => console.warn(`clean calls: ${String(e?.message).replace(/[\r\n]+/g, ' ')}`)));
}
