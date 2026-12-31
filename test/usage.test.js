// What fleet tells Flisk Usage when a computer ends (src/usage.js).
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { noteProject, projectOf, reportEnd } from '../src/usage.js';
import { recordPod } from '../src/store.js';
import { fakeD1 } from './d1.js';

const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');

async function start(said = { ok: true }) {
  const told = [];
  const env = { DB: fakeD1(SCHEMA), USAGE: { report: async (list) => { told.push(...list); return said; } } };
  env.DB.raw.query("INSERT INTO fleet_people (login, github_id) VALUES ('alice', 42)").run();
  return { env, told };
}
const HOUR_AGO = () => new Date(Date.now() - 3600_000).toISOString();
const made = async (env, id, provider = 'e2b') => {
  await recordPod(env, 'alice', 'created', { id, provider, cpu: 2, ram: 4, pricePerHour: 0.1 });
  env.DB.raw.query('UPDATE fleet_pods SET started = ? WHERE ref = ?').run(HOUR_AGO(), id);
};

test('a stopped computer is told once by the same id and time, with its price and project', async () => {
  const { env, told } = await start();
  await made(env, 'pod_e2b_1');
  await noteProject(env, 'alice', 'pod_e2b_1~token', 'prj-12345678');
  await recordPod(env, 'alice', 'stopped', { id: 'pod_e2b_1' });
  await reportEnd(env, 'alice', 'pod_e2b_1');
  await reportEnd(env, 'alice', 'pod_e2b_1');
  expect(told[0]).toEqual(told[1]);
  expect(told[0]).toMatchObject({ id: 'fleet-pod:1', person: 42, meter: 'computer_seconds', pays: 'own_account', provider: 'e2b', how: 'reported', price_hour: 0.1, project: 'prj-12345678' });
  expect(Math.abs(told[0].amount - 3600)).toBeLessThan(5);
});

test('a computer the provider ended ran at most until fleet noticed', async () => {
  const { env, told } = await start();
  await made(env, 'pod_e2b_1');
  await recordPod(env, 'alice', 'gone', { id: 'pod_e2b_1' });
  await reportEnd(env, 'alice', 'pod_e2b_1');
  expect(told[0].how).toBe('at_most');
  expect(told[0].project).toBeUndefined();
});

test('a demo pod, and a login without a GitHub id, are not told', async () => {
  const { env, told } = await start();
  await made(env, 'pod_demo_1', 'demo');
  await recordPod(env, 'alice', 'stopped', { id: 'pod_demo_1' });
  await reportEnd(env, 'alice', 'pod_demo_1');
  env.DB.raw.query('UPDATE fleet_people SET github_id = NULL').run();
  await made(env, 'pod_e2b_1');
  await recordPod(env, 'alice', 'stopped', { id: 'pod_e2b_1' });
  await reportEnd(env, 'alice', 'pod_e2b_1');
  expect(told).toEqual([]);
});

test('a Usage that does not answer breaks nothing, and only an id is taken as a project', async () => {
  const { env } = await start();
  env.USAGE.report = async () => { throw new Error('down'); };
  await made(env, 'pod_e2b_1');
  await recordPod(env, 'alice', 'stopped', { id: 'pod_e2b_1' });
  await reportEnd(env, 'alice', 'pod_e2b_1');
  expect(projectOf({ project: 'prj-12345678' })).toBe('prj-12345678');
  expect(projectOf({ project: 'my project; drop' })).toBe(null);
});
