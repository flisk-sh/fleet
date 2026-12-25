// Windows pods: os "windows" goes only to a provider that has them, and the pod's id decides that its commands are PowerShell.
import { describe, expect, test } from 'bun:test';
import { agentStart } from '../src/grants.js';
import daytona, { snapshotFor } from '../src/providers/daytona.js';
import { createPod, parseSize, pickOrder, readFile, runPod, stopPod, wrapPowerShell, writeFile } from '../src/route.js';

function fakeFetch(answers) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method || 'GET', body: init.body });
    const a = answers.shift();
    if (!a) throw new Error(`unexpected call to ${url}`);
    return new Response(a.bytes ?? JSON.stringify(a.body ?? null), { status: a.status ?? 200 });
  };
  return { calls, fetchImpl, wait: async () => {} };
}
const json = (c) => JSON.parse(c.body);
const decode = (command) => Buffer.from(command.split('-EncodedCommand ')[1], 'base64').toString('utf16le');
const providers = { daytona, linuxonly: { keyHeader: 'X-L', price: () => 0.01 } };
const keys = { daytona: 'k', linuxonly: 'k' };
const windows = { cpu: 4, ram: 16, os: 'windows' };
const ID = 'pod_daytona_win-d1';

describe('starting a Windows pod', () => {
  test('sizes and price, with the Windows charge', () => {
    expect(snapshotFor(windows).name).toBe('windows-large');
    expect(snapshotFor({ cpu: 2, ram: 4, os: 'windows' }).name).toBe('windows-medium');
    expect(snapshotFor({ cpu: 1, ram: 4, os: 'windows' }).name).toBe('windows-small');
    expect(snapshotFor({ cpu: 8, ram: 16, os: 'windows' })).toBeNull();
    expect(daytona.price(windows)).toBe(0.804);
  });
  test('only a provider that has Windows is used, whatever is cheaper', () => {
    expect(pickOrder(providers, keys, windows)).toEqual({ order: ['daytona'] });
    expect(pickOrder(providers, keys, windows, { provider: 'linuxonly' }).error).toBe('linuxonly has no Windows pods. Providers that do: daytona');
    expect(pickOrder(providers, keys, windows, { order: ['daytona', 'linuxonly'] }).error).toContain('no Windows pods');
    expect(pickOrder(providers, keys, { cpu: 1, ram: 1 }).order[0]).toBe('linuxonly');
  });
  test('an unknown os is refused, linux stays as it was', () => {
    expect(parseSize({ os: 'macos' }).error).toContain('os must be');
    expect(parseSize({ os: 'linux' })).toEqual({ cpu: 2, ram: 4 });
  });
  test('it has a hard end, and its id says Windows', async () => {
    const f = fakeFetch([{ body: { id: 'd1', state: 'starting' } }, { body: { id: 'd1', state: 'started' } }]);
    const r = await createPod(providers, keys, { os: 'windows', cpu: 4, ram: 16 }, f);
    expect(r.pod).toMatchObject({ id: ID, provider: 'daytona', pricePerHour: 0.804 });
    expect(json(f.calls[0])).toEqual({ snapshot: 'windows-large', autoStopInterval: 60, autoDeleteInterval: 0, ttlMinutes: 60, target: 'us' });
  });
  test('an account without Windows quota hears where to look', async () => {
    const f = fakeFetch([{ status: 403, body: { message: 'Region us is not available to the organization for class windows' } }]);
    const r = await createPod(providers, keys, { os: 'windows' }, f);
    expect(r.failed[0].error).toContain('has no Windows quota yet: see https://app.daytona.io/dashboard/limits');
  });
  test('one that does not start is deleted', async () => {
    const f = fakeFetch([{ body: { id: 'd1', state: 'error', errorReason: 'quota' } }, { body: {} }]);
    expect((await createPod(providers, keys, { os: 'windows' }, f)).status).toBe(502);
    expect(f.calls[1]).toMatchObject({ method: 'DELETE', url: 'https://app.daytona.io/api/sandbox/d1' });
  });
  test('an agent key cannot start one', async () => {
    expect(await agentStart({}, { grant: {}, keyId: 'x' }, { os: 'windows' }, { providers })).toMatchObject({ status: 403, code: 'not_for_agents' });
  });
});

describe('using a Windows pod', () => {
  test('a command is PowerShell with cwd, env and timeout', async () => {
    const f = fakeFetch([{ body: { result: 'hi', exitCode: 0 } }]);
    const r = await runPod(providers, keys, ID, { command: 'echo hi', cwd: "C:\\it's", env: { A: 'x’y' }, timeout: 5 }, f);
    expect(r.result).toEqual({ stdout: 'hi', stderr: '', exitCode: 0, timedOut: false });
    expect(f.calls[0].url).toBe('https://proxy.app.daytona.io/toolbox/d1/process/execute');
    expect(json(f.calls[0]).timeout).toBe(5);
    const script = decode(json(f.calls[0]).command);
    expect(script).toContain("Set-Location -LiteralPath 'C:\\it''s' -ErrorAction Stop");
    expect(script).toContain("$env:A = 'x’’y'");
    expect(script).toContain('\necho hi\n');
    expect(script).not.toContain('sh -c');
  });
  test('running out of time is exit 124', async () => {
    const f = fakeFetch([{ status: 408, body: { message: 'command execution timeout' } }]);
    expect((await runPod(providers, keys, ID, { command: 'sleep 9', timeout: 1 }, f)).result).toMatchObject({ exitCode: 124, timedOut: true });
  });
  test('a long script goes in as a file, which is deleted after it', async () => {
    const f = fakeFetch([{ body: {} }, { body: { result: '', exitCode: 3 } }, { body: {} }]);
    expect((await runPod(providers, keys, ID, { command: `echo ${'x'.repeat(5000)}` }, f)).result.exitCode).toBe(3);
    expect(f.calls[0].url).toContain('/files/upload-v2?path=C%3A%5CUsers%5CPublic%5Cfleet-');
    expect(json(f.calls[1]).command).toMatch(/-File C:\\Users\\Public\\fleet-[0-9a-f-]+\.ps1$/);
    expect(f.calls[2].method).toBe('DELETE');
  });
  test('the same bad options are refused as for Linux', () => {
    expect(wrapPowerShell('x', { env: { 'a b': 1 } }).error).toContain('not a valid variable name');
    expect(wrapPowerShell('x', { timeout: 0 }).error).toContain('timeout');
  });
  test('files go through the file calls, text and bytes', async () => {
    const f = fakeFetch([{ body: {} }, { bytes: 'привіт' }, { bytes: new Uint8Array([255, 0]) }, { status: 404, body: {} }, { bytes: new Uint8Array(256 * 1024 + 1) }]);
    expect((await writeFile(providers, keys, ID, { path: 'C:\\a.txt', content: 'привіт' }, f)).result).toEqual({ path: 'C:\\a.txt', bytes: 12 });
    expect((await readFile(providers, keys, ID, { path: 'C:\\a.txt' }, f)).result).toMatchObject({ encoding: 'utf8', content: 'привіт' });
    expect((await readFile(providers, keys, ID, { path: 'C:\\b' }, f)).result).toMatchObject({ encoding: 'base64', content: '/wA=' });
    expect((await readFile(providers, keys, ID, { path: 'C:\\c' }, f)).status).toBe(404);
    expect((await readFile(providers, keys, ID, { path: 'C:\\d' }, f)).status).toBe(413);
  });
  test('stop deletes the sandbox by Daytona’s own id', async () => {
    const f = fakeFetch([{ body: {} }]);
    expect((await stopPod(providers, keys, ID, f)).status).toBe(200);
    expect(f.calls[0].url).toBe('https://app.daytona.io/api/sandbox/d1');
  });
});
