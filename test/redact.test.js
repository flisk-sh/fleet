// Secrets in a command are not kept in the usage log, and the rows from before are cleaned (src/redact.js, src/clean-calls.js).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { cleanCalls } from '../src/clean-calls.js';
import { hideSecrets } from '../src/redact.js';
import { logCall } from '../src/store.js';
import { fakeD1 } from './d1.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const VALUE = 'Zx9Qw3Er7Ty1Ui5Op2As';
const envFile = Buffer.from(`export DATABASE_URL='postgres://app:${VALUE}@db/app'\nexport API_KEY='${VALUE}'\n`).toString('base64');
const PEM = `-----BEGIN PRIVATE KEY-----`;

test.each([
  `umask 077; echo ${envFile} | base64 -d > "$HOME/.ship.env"`,
  `API_KEY=${VALUE} node x.js`, `export GITHUB_TOKEN='${VALUE}'`, `MY_SECRET="${VALUE} two words" run`, `curl -d '{"password": "${VALUE}"}' localhost`,
  `curl -H "Authorization: Bearer ${VALUE}" https://x.y`, `curl -u ana:${VALUE} https://x.y`, `psql postgres://app:${VALUE}@db/app`,
  `login --token ${VALUE}`, `git clone https://x:ghp_${VALUE}aaaa@github.com/a/b`, `echo sk-${VALUE}`, `echo eyJhbGciOiJ.${VALUE}.${VALUE}`,
  `echo ${'word '.repeat(816)}${envFile}`,
])('hidden: %p', (command) => {
  const kept = hideSecrets(command);
  expect(kept).not.toContain(VALUE);
  expect(kept).not.toContain(envFile.slice(0, 16));
  expect(kept.split(' ')[0].length).toBeGreaterThan(2);
});

test.each([
  'ls -la /srv', 'git checkout 8ec199640033892ae547d65e3301de1456e4a8e1', 'cat ~/.ship.env | grep "$API_KEY"', 'FLISK_SECRET_FILE=$HOME/flisk/secret flisk up',
  'cd /home/user/Projects/My-App2/packages/Web/src/components && ls', 'if grep -rqs GITHUB_TOKEN .; then echo yes; fi', 'curl -s http://127.0.0.1:3000/token',
  'export npm_config_prefix=$HOME/.npm-global', 'docker run postgres:16 --name db', `echo ${PEM}`, 'npm test -- --token $TOKEN',
])('kept as it is: %p', (command) => expect(hideSecrets(command)).toBe(command));

test('it is hidden before the text is cut, so half a secret does not stay', async () => {
  const env = { DB: fakeD1(read('../schema.sql')) };
  await logCall(env, 'ana', { kind: 'run', status: 502, ms: 1, detail: `${'x '.repeat(95)}API_KEY=${VALUE}`, error: `refused: token=${VALUE}` });
  const row = env.DB.raw.query('SELECT * FROM fleet_calls').get();
  expect(JSON.stringify(row)).not.toContain(VALUE.slice(0, 4));
  expect(row.detail.length).toBeLessThanOrEqual(200);
});

describe('the old rows', () => {
  const setup = (rows) => {
    const env = { DB: fakeD1(read('../schema.sql').replace(/CREATE TABLE IF NOT EXISTS fleet_cleanups[\s\S]*?\);/, '')) };
    for (let i = 0; i < rows; i++) env.DB.raw.query("INSERT INTO fleet_calls (login, at, kind, status, ms, error, detail, exit_code) VALUES ('ana', ?, 'run', 200, 5, NULL, ?, 0)").run(String(i), i % 2 ? `API_KEY=${VALUE} run ${i}` : 'ls');
    env.DB.raw.exec(read('../migrations/0002_hide_secrets_in_calls.sql'));
    return { env, all: () => env.DB.raw.query('SELECT * FROM fleet_calls ORDER BY n').all() };
  };
  test('are cleaned in rounds; only the secret goes, and nothing else changes', async () => {
    const { env, all } = setup(1000);
    const before = all();
    const now = Date.parse(env.DB.raw.query("SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now') AS t").get().t); // the migration's "for a day" starts on the database's clock
    expect(await cleanCalls(env, now)).toBe(false);
    expect(all().filter((r) => r.detail.includes(VALUE)).length).toBe(50); // three rounds of 300
    expect(await cleanCalls(env, now)).toBe(false); // it goes on for a day
    expect(all()).toEqual(before.map((r) => ({ ...r, detail: r.detail.replace(VALUE, '<hidden>') })));
    env.DB.raw.exec(`INSERT INTO fleet_calls (login, at, kind, status, ms, detail) VALUES ('ana', 'x', 'run', 200, 5, 'API_KEY=${VALUE}')`);
    await cleanCalls(env, now);
    expect(JSON.stringify(all())).not.toContain(VALUE);
    expect(await cleanCalls(env, now + 2 * 86400_000)).toBe(true);
  });
  test('a database without the row or the table: nothing to do, or it is tried again', async () => {
    const { env } = setup(1);
    env.DB.raw.exec('DELETE FROM fleet_cleanups');
    expect(await cleanCalls(env)).toBe(true);
    env.DB.raw.exec('DROP TABLE fleet_cleanups');
    await expect(cleanCalls(env)).rejects.toThrow('no such table');
  });
});
