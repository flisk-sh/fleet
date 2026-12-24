// Which GitHub account each login name belongs to (flisk-sh/connectors ADR 0136). GitHub names can pass to someone else; the
// numeric id cannot. The other fleet_ tables stay keyed by login: fleet_people holds one id a login, filled at sign-in and, for
// rows made before this, by asking GitHub in small batches. An empty id means "not known", and fleet behaves as before.

const BATCH = 5;
const EVERY = 10 * 60_000;

// The oldest row we hold for a login. (fleet_limits and prefs keep only the last change, which can only be later than the first row.)
// One query a table: D1 refuses a UNION of more than five.
const OLDEST = [
  'SELECT MIN(created) AS t FROM fleet_keys WHERE login = ?',
  'SELECT MIN(started) AS t FROM fleet_pods WHERE login = ?',
  'SELECT MIN(at) AS t FROM fleet_calls WHERE login = ?',
  'SELECT MIN(updated) AS t FROM fleet_limits WHERE login = ?',
  'SELECT MIN(created) AS t FROM fleet_provider_keys WHERE login = ?',
  'SELECT MIN(updated) AS t FROM fleet_prefs WHERE login = ?',
  'SELECT MIN(created) AS t FROM fleet_grants WHERE login = ?',
];

// An error's text on one line, so nothing in it can forge a second log line.
const sanitize = (e) => String(e?.message).replace(/[\r\n]+/g, ' ');

const noted = new WeakMap(); // database -> logins this isolate already has a row for

// A login a service call or an older session brought in, so the fill asks about it too. At most one statement a login an isolate.
export async function noteLogin(env, login) {
  if (!env.DB) return;
  const seen = noted.get(env.DB) ?? noted.set(env.DB, new Set()).get(env.DB);
  if (seen.has(login)) return;
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO fleet_people (login) VALUES (?)').bind(login).run();
    seen.add(login);
  } catch (e) {
    console.warn(`people: ${sanitize(e)}`); // never stops the call it came with
  }
}

const storedId = async (env, login) => (await env.DB.prepare('SELECT github_id FROM fleet_people WHERE login = ?').bind(login).first())?.github_id ?? null;

// False only when the rows under this login are known to be another GitHub account's.
export async function ownsName(env, login, id) {
  if (!id) return true;
  const stored = await storedId(env, login);
  return stored === null || stored === id;
}

async function oldestRow(env, login) {
  const firsts = await Promise.all(OLDEST.map((sql) => env.DB.prepare(sql).bind(login).first()));
  return firsts.map((r) => r?.t).filter(Boolean).sort((x, y) => x.localeCompare(y))[0]; // ISO times sort as text
}

// Saves the id where none is stored, unless the account is younger than the oldest row: then somebody else had the name.
async function settle(env, login, id, createdAt) {
  const oldest = await oldestRow(env, login);
  const reused = Boolean(oldest) && !(Date.parse(createdAt) <= Date.parse(oldest));
  if (reused) console.log(JSON.stringify({ event: 'people', result: 'name_reused' })); // no login and no id, on purpose
  await env.DB.prepare('UPDATE fleet_people SET github_id = ?, checked = ? WHERE login = ? AND github_id IS NULL')
    .bind(reused ? null : id, new Date().toISOString(), login)
    .run();
}

// At sign-in, with what login.flisk.si said about the person. False when these rows belong to another account.
export async function recordSignIn(env, { login, id, createdAt }) {
  await env.DB.prepare('INSERT OR IGNORE INTO fleet_people (login) VALUES (?)').bind(login).run();
  if (createdAt && (await storedId(env, login)) === null) await settle(env, login, id, createdAt);
  return ownsName(env, login, id);
}

// Before a person downloads or deletes their data (person.js): their login gets its id when it has rows and no id yet. When GitHub
// does not say the rows are theirs, it throws: "that is all" would not be true.
export async function claimLogin(env, { login, githubId }, fetchImpl) {
  if ((await storedId(env, login)) !== null || !(await oldestRow(env, login))) return;
  const res = await askGithub(env, login, fetchImpl);
  const user = res.ok ? await res.json().catch(() => null) : null;
  if (user?.id === githubId) {
    await env.DB.prepare('INSERT OR IGNORE INTO fleet_people (login) VALUES (?)').bind(login).run();
    await settle(env, login, githubId, user.created_at);
  }
  if ((await storedId(env, login)) !== githubId) throw new Error('some rows have no GitHub id yet');
}

function askGithub(env, login, fetchImpl) {
  const headers = { 'user-agent': 'fleet', accept: 'application/vnd.github+json' };
  // The OAuth app's own id and secret raise GitHub's limit for public reads from 60 an hour a shared address to 5,000 an hour.
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) headers.authorization = `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`;
  return fetchImpl(`https://api.github.com/users/${encodeURIComponent(login)}`, { headers });
}

// One small batch of logins still without an id. Safe to run again and again.
export async function fillPeople(env, fetchImpl = fetch) {
  const { results } = await env.DB.prepare('SELECT login FROM fleet_people WHERE github_id IS NULL AND checked IS NULL LIMIT ?').bind(BATCH).all();
  for (const { login } of results) {
    const res = await askGithub(env, login, fetchImpl);
    if (res.status === 404) {
      await env.DB.prepare('UPDATE fleet_people SET checked = ? WHERE login = ?').bind(new Date().toISOString(), login).run();
      continue;
    }
    const user = res.ok ? await res.json().catch(() => null) : null;
    if (!Number.isInteger(user?.id)) return console.warn(`people: GitHub answered ${res.status}, trying again later`);
    await settle(env, login, user.id, user.created_at);
  }
}

const lastRun = new WeakMap();

// Runs the fill behind a request, at most once in ten minutes an isolate. No cron trigger: the free plan has five for the account.
export function fillLater(env, waitUntil, fetchImpl = fetch, now = Date.now()) {
  try {
    if (!waitUntil || !env.DB || now - (lastRun.get(env.DB) ?? 0) < EVERY) return;
    lastRun.set(env.DB, now);
    waitUntil(fillPeople(env, fetchImpl).catch((e) => console.warn(`people: ${sanitize(e)}`)));
  } catch (e) {
    console.warn(`people: ${sanitize(e)}`); // the request it runs behind answers either way
  }
}
