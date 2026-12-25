// Daytona (daytona.io). Documented API: https://app.daytona.io/api · toolbox: https://proxy.app.daytona.io/toolbox/{id}
// Prices: https://www.daytona.io/pricing. One sandbox is at most 4 vCPU / 8 GB.
import { UA, call, sleep } from './http.js';

const API = 'https://app.daytona.io/api';
const TOOLBOX = 'https://proxy.app.daytona.io/toolbox';
const CPU_HOUR = 0.0504;
const GIB_HOUR = 0.0162;
const auth = (key) => ({ authorization: `Bearer ${key}` });
const BAD = new Set(['error', 'build_failed', 'destroyed', 'destroying']);
// Daytona's default snapshots come with a fixed size, and its API refuses cpu/memory next to a snapshot
// ("Cannot specify Sandbox resources when using a snapshot", seen live on 2026-11-12). So fleet picks the smallest
// snapshot that fits the asked size, and prices the pod at that snapshot's size.
// Sizes from https://www.daytona.io/docs/en/sandboxes (default snapshots).
const SNAPSHOTS = [
  { name: 'daytona-small', cpu: 1, ram: 1 },
  { name: 'daytona-medium', cpu: 2, ram: 4 },
  { name: 'daytona-large', cpu: 4, ram: 8 },
];
// The Windows snapshots (Windows Server), open to every organisation. Each Windows vCPU has a licence charge on top.
// Sizes from https://www.daytona.io/docs/en/sandboxes, the charge from the pricing page.
const WINDOWS_SNAPSHOTS = [
  { name: 'windows-small', cpu: 1, ram: 4 },
  { name: 'windows-medium', cpu: 2, ram: 8 },
  { name: 'windows-large', cpu: 4, ram: 16 },
];
const WINDOWS_CPU_HOUR = 0.0858;
const isWindows = (size) => size.os === 'windows';
export const snapshotFor = (size) => (isWindows(size) ? WINDOWS_SNAPSHOTS : SNAPSHOTS).find((s) => s.cpu >= size.cpu && s.ram >= size.ram) || null;

// A Windows pod's id starts with "win-", so every later call knows which shell it has without a lookup. Daytona's own ids are UUIDs.
const WIN = 'win-';
const box = (id) => encodeURIComponent(id.startsWith(WIN) ? id.slice(WIN.length) : id);
const INLINE_CHARS = 6000; // cmd.exe takes a line of at most 8191 characters; a longer script goes in as a file
const utf16Base64 = (s) => {
  let bin = '';
  for (let i = 0; i < s.length; i++) bin += String.fromCharCode(s.charCodeAt(i) & 0xff, s.charCodeAt(i) >> 8);
  return btoa(bin);
};
// Bytes in or out of a file. call() speaks only JSON.
async function fileCall(fetchImpl, key, id, method, route, path, body) {
  const res = await fetchImpl(`${TOOLBOX}/${box(id)}/files/${route}?path=${encodeURIComponent(path)}`, {
    method,
    headers: { 'user-agent': UA, ...auth(key), ...(body ? { 'content-type': 'application/octet-stream' } : {}) },
    body,
  });
  if (res.ok) return res;
  const err = new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  err.status = res.status;
  throw err;
}

export default {
  label: 'Daytona',
  keyHeader: 'X-Daytona-Key',
  maxRunSeconds: 600,
  working: '2026-11-12', // first real-account run: start, run, files, timeout, stop (1 to 10 pods at once)
  priceSource: 'https://www.daytona.io/pricing',
  windows: true,
  isWindows: (id) => id.startsWith(WIN),
  note: 'Sizes 1/1, 2/4 or 4/8 (vCPU/GB), and Windows (in the US) in 1/4, 2/8 or 4/16: fleet picks the smallest that fits. Output comes back as one stream.',
  price: (size) => {
    const s = snapshotFor(size);
    return s ? Math.round((s.cpu * (CPU_HOUR + (isWindows(size) ? WINDOWS_CPU_HOUR : 0)) + s.ram * GIB_HOUR) * 1000) / 1000 : null;
  },
  facts: {
    keyPage: 'https://app.daytona.io/dashboard/keys',
    blurb: 'Sandboxes that start in milliseconds, with GPUs and Windows on request.',
    regions: ['EU', 'US'],
    billing: 'per second',
    credit: '$200 free credit, no card',
    card: false,
    minimum: 0,
    maxCpu: 4,
    maxRam: 8,
    session: null,
    concurrent: null,
    poolCpu: 10, // a new organisation's first tier: 10 vCPU across all sandboxes
    startsPerDay: null,
    badges: ['$200 credit', 'No card', 'EU and US'],
    source: 'https://www.daytona.io/pricing',
  },

  async create(key, size, { fetchImpl = fetch, wait = sleep } = {}) {
    // autoStopInterval = the pod's lifetime in minutes, autoDeleteInterval 0: a forgotten pod stops by itself and is deleted on stop.
    const snap = snapshotFor(size);
    if (!snap) throw new Error(`size not offered: Daytona ${isWindows(size) ? 'Windows pods are at most 4 vCPU and 16 GB' : 'pods are at most 4 vCPU and 8 GB'}`);
    const minutes = Math.max(1, Math.ceil((size.ttl ?? 3600) / 60));
    const polls = isWindows(size) ? 90 : 30; // two seconds each: Windows takes longer to start
    let made = await call(fetchImpl, `${API}/sandbox`, {
      method: 'POST',
      headers: auth(key),
      body: {
        snapshot: snap.name,
        autoStopInterval: minutes,
        autoDeleteInterval: 0,
        // The idle time starts again with every command. Windows costs much more, so its lifetime is also a hard end.
        // An account in the EU region gets "Snapshot windows-large is not available in region eu" (seen live 2026-12-25), so it runs in the US.
        ...(isWindows(size) && { ttlMinutes: minutes, target: 'us' }),
      },
    }).catch((e) => {
      // Daytona counts Windows apart from Linux, and a new organisation has none (seen live 2026-12-25).
      if (isWindows(size) && /not available to the organization/.test(e.message)) e.message += '. This Daytona account has no Windows quota yet: see https://app.daytona.io/dashboard/limits';
      throw e;
    });
    if (!made?.id) throw new Error('Daytona returned no sandbox id');
    const { id } = made;
    try {
      for (let i = 0; made.state !== 'started' && i < polls; i++) {
        if (BAD.has(made.state)) throw new Error(`sandbox ${made.state}${made.errorReason ? `: ${made.errorReason}` : ''}`);
        await wait(2000);
        made = await call(fetchImpl, `${API}/sandbox/${encodeURIComponent(id)}`, { headers: auth(key) });
      }
      if (made.state !== 'started') throw new Error(`sandbox still ${made.state} after ${polls * 2} s`);
    } catch (e) {
      // Nobody gets the id of a Windows pod that did not start in time, and it costs several times a Linux one: delete it here.
      if (isWindows(size)) await this.stop(key, id, { fetchImpl }).catch(() => {});
      throw e;
    }
    return { id: isWindows(size) ? WIN + id : id };
  },

  // GET /sandbox/:id/ports/:port/preview-url answers { url } (https://<port>-<id>.<proxy domain>), and POST /sandbox/:id/public/true
  // lets a visitor in without Daytona's preview token (daytona.io/docs/en/preview). A visit does not wake a stopped sandbox, and
  // this one is deleted when it stops (autoDeleteInterval 0) after autoStopInterval idle minutes, so the link lasts about that
  // long after the last visit. A browser sees Daytona's preview warning page once per URL.
  async publicUrl(key, id, port, { fetchImpl = fetch } = {}) {
    const url = `${API}/sandbox/${box(id)}`;
    await call(fetchImpl, `${url}/public/true`, { method: 'POST', headers: auth(key) });
    const p = await call(fetchImpl, `${url}/ports/${port}/preview-url`, { headers: auth(key) });
    if (!p?.url) throw new Error('Daytona returned no preview URL');
    const info = await call(fetchImpl, url, { headers: auth(key) }).catch(() => null);
    const mins = Number(info?.autoStopInterval) > 0 ? Number(info.autoStopInterval) : 60;
    return { url: p.url, wakesOnVisit: false, expiresAt: new Date(Date.now() + mins * 60_000).toISOString() };
  },

  async run(key, id, command, { fetchImpl = fetch } = {}) {
    const r = await call(fetchImpl, `${TOOLBOX}/${encodeURIComponent(id)}/process/execute`, {
      method: 'POST',
      headers: auth(key),
      body: { command, timeout: 600 },
    });
    return { stdout: r?.result ?? '', stderr: '', exitCode: r?.exitCode ?? null };
  },

  // A Windows pod: the command is a PowerShell script. Daytona stops it at the timeout and answers 408.
  async runWindows(key, id, script, { fetchImpl = fetch, timeout } = {}) {
    const ps = 'powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass';
    const encoded = utf16Base64(script);
    let file = null;
    if (encoded.length > INLINE_CHARS) {
      file = `C:\\Users\\Public\\fleet-${crypto.randomUUID()}.ps1`;
      await this.putFile(key, id, file, new TextEncoder().encode(`\uFEFF${script}`), { fetchImpl }); // without the mark, PowerShell 5 reads it as ANSI
    }
    try {
      const r = await call(fetchImpl, `${TOOLBOX}/${box(id)}/process/execute`, {
        method: 'POST',
        headers: auth(key),
        body: { command: file ? `${ps} -File ${file}` : `${ps} -EncodedCommand ${encoded}`, timeout: timeout ?? 600 },
      });
      return { stdout: r?.result ?? '', stderr: '', exitCode: r?.exitCode ?? null };
    } catch (e) {
      if (e.status === 408) return { stdout: '', stderr: e.message, exitCode: 124 };
      throw e;
    } finally {
      if (file) await call(fetchImpl, `${TOOLBOX}/${box(id)}/files?path=${encodeURIComponent(file)}`, { method: 'DELETE', headers: auth(key) }).catch(() => {});
    }
  },
  async putFile(key, id, path, bytes, { fetchImpl = fetch } = {}) {
    await fileCall(fetchImpl, key, id, 'POST', 'upload-v2', path, bytes);
  },
  async getFile(key, id, path, { fetchImpl = fetch } = {}) {
    return new Uint8Array(await (await fileCall(fetchImpl, key, id, 'GET', 'download', path)).arrayBuffer());
  },

  async stop(key, id, { fetchImpl = fetch } = {}) {
    try {
      await call(fetchImpl, `${API}/sandbox/${box(id)}`, { method: 'DELETE', headers: auth(key) });
    } catch (e) {
      // A second stop while the first is still deleting answers 409 "Sandbox state change in progress" (seen live
      // 2026-11-12, scripts/real-check.mjs). The pod is already on its way out, so a retried stop is a success.
      if (e.status === 409 && /state change in progress/i.test(e.message)) return;
      throw e;
    }
  },
};
