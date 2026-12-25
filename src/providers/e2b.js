// E2B (e2b.dev). Control API: https://api.e2b.app (OpenAPI in e2b-dev/E2B spec/openapi.yml) · prices: https://e2b.dev/pricing
// Commands run through the in-sandbox daemon (envd) over Connect RPC with JSON frames; no SDK needed.
// E2B has no memory field on create: memory comes from the template. Fleet uses the stock "base" template.
import { call, UA } from './http.js';

const CPU_HOUR = 0.000014 * 3600;
const GIB_HOUR = 0.0000045 * 3600;
const ENVD_PORT = '49983';

// The pod id must carry what run() needs later, because fleet stores nothing: sandbox id, envd token, domain, and "w" when
// the sandbox pauses instead of dying and a visit to its URL wakes it (a public pod).
const pack = (sandboxID, token, domain, wakes = false) => [sandboxID, token || '', domain || ''].join('~') + (wakes ? '~w' : '');
// e2b.dev is E2B's own second domain; a provider built on e2bLike has only its own.
const HOSTS = { 'e2b.app': ['e2b.app', 'e2b.dev'] };
const unpack = (id, fallbackDomain = 'e2b.app') => {
  const [sandboxID, token, domain, wakes] = String(id).split('~');
  // The id comes from the caller: it may name a part of the provider's own domain and no other host.
  const own = (HOSTS[fallbackDomain] || [fallbackDomain]).some((h) => domain === h || domain?.endsWith(`.${h}`));
  if (domain && !(own && /^[a-z0-9.-]+$/i.test(domain))) throw new Error('this pod id names a host that is not the provider\'s');
  return { sandboxID, token: token || '', domain: domain || fallbackDomain, wakes: wakes === 'w' };
};
// A public pod: its URLs answer without E2B's traffic token (projects made since 2026-10-30 are private by default), and at
// the timeout it pauses with its memory instead of dying, so a visit resumes it with the app still running
// (docs.e2b.dev/sandbox/auto-resume.md; the same fields as the e2b 2.64.0 SDK's createSandbox).
const PUBLIC = { autoPause: true, autoResume: { enabled: true }, network: { allowPublicTraffic: true } };

export function frame(obj) {
  const body = new TextEncoder().encode(JSON.stringify(obj));
  const out = new Uint8Array(5 + body.length);
  new DataView(out.buffer).setUint32(1, body.length);
  out.set(body, 5);
  return out;
}

// Connect streaming reply: [1 flag byte][4-byte big-endian length][JSON]. Flag 0x02 is the end-of-stream frame.
export function readFrames(bytes) {
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const dOut = new TextDecoder();
  const dErr = new TextDecoder();
  let stdout = '';
  let stderr = '';
  let exitCode = null;
  let at = 0;
  while (bytes.length - at >= 5) {
    const len = new DataView(bytes.buffer, bytes.byteOffset + at).getUint32(1);
    if (bytes.length - at < 5 + len) break;
    const flags = bytes[at];
    const msg = JSON.parse(new TextDecoder().decode(bytes.subarray(at + 5, at + 5 + len)) || '{}');
    at += 5 + len;
    if (flags & 0x02) {
      if (msg.error) throw new Error(`${msg.error.code}: ${msg.error.message}`);
      continue;
    }
    const ev = msg.event || {};
    if (ev.data?.stdout) stdout += dOut.decode(b64(ev.data.stdout), { stream: true });
    if (ev.data?.stderr) stderr += dErr.decode(b64(ev.data.stderr), { stream: true });
    if (ev.end) exitCode = ev.end.exitCode ?? 0;
  }
  return { stdout, stderr, exitCode };
}

// Any E2B-compatible gateway (E2B's own, Anona's) speaks the same API on api.<domain> and <port>-<id>.<domain>.
export function e2bLike(domainName, { gives, ...meta }) {
  const API = `https://api.${domainName}`;
  return {
  e2bDomain: domainName,
  label: 'E2B',
  keyHeader: 'X-E2B-Key',
  maxRunSeconds: null,
  working: undefined, // a provider built on this is untested until its own file sets a date after scripts/real-check.mjs passed
  priceSource: 'https://e2b.dev/pricing',
  note: 'Memory is set by the E2B template, not by fleet. Up to 8 vCPU on the free tier.',
  price: (size) => (size.cpu > 8 ? null : Math.round((size.cpu * CPU_HOUR + size.ram * GIB_HOUR) * 1000) / 1000),
  facts: {
    blurb: 'Firecracker sandboxes made for AI agents. Pause and resume with memory.',
    regions: ['US'],
    billing: 'per second',
    credit: '$100 one-time credit, no card',
    card: false,
    minimum: 0,
    maxCpu: 8,
    maxRam: 8,
    session: 3600, // seconds on the free tier; the $150-a-month Pro plan allows 24 hours
    concurrent: 10, // free tier; Pro allows 100
    pro: { monthly: 150, session: 86400, concurrent: 100 },
    startsPerDay: null,
    badges: ['$100 credit', 'No card', '1 h sessions free'],
    source: 'https://e2b.dev/pricing',
  },

  async create(key, size, { fetchImpl = fetch } = {}) {
    const body = { templateID: 'base', timeout: size.ttl ?? 3600 };
    // No cpuCount: a free-tier team gets 400 "Resizable templates are not enabled for your team" (seen 2026-11-13). The base template is 2 vCPU.
    const make = (b) => call(fetchImpl, `${API}/v2/sandboxes`, { method: 'POST', headers: { 'x-api-key': key }, body: b });
    let made;
    let wakes = false;
    if (size.public) {
      try {
        made = await make({ ...body, ...PUBLIC });
        wakes = true;
      } catch (e) {
        // A team that cannot pause and resume still gets a public sandbox; its link then lasts only until the timeout.
        if (!(e.status >= 400 && e.status < 500) || e.status === 401 || e.status === 403) throw e;
        made = await make({ ...body, network: { allowPublicTraffic: true } });
      }
    } else made = await make(body);
    if (!made?.sandboxID) throw new Error('E2B returned no sandbox id');
    // What the sandbox really has. E2B gives its base template's 512 MB, whatever memory fleet was asked for (a pod asked for with 4 GB had 473 MB,
    // seen live 2026-12-25). An answer without the size is from an older API.
    const memoryMB = made.memoryMB ?? (gives && gives.ram * 1024), cpu = made.cpuCount ?? size.cpu;
    return { id: pack(made.sandboxID, made.envdAccessToken, made.domain, wakes), ...(memoryMB && { size: { cpu, ram: memoryMB / 1024 } }) };
  },

  async run(key, id, command, { fetchImpl = fetch } = {}) {
    const { sandboxID, token, domain } = unpack(id, domainName);
    const res = await fetchImpl(`https://${ENVD_PORT}-${sandboxID}.${domain}/process.Process/Start`, {
      method: 'POST',
      headers: {
        'user-agent': UA,
        'content-type': 'application/connect+json',
        'connect-protocol-version': '1',
        'e2b-sandbox-id': sandboxID,
        'e2b-sandbox-port': ENVD_PORT,
        ...(token ? { 'x-access-token': token } : {}),
      },
      body: frame({ process: { cmd: '/bin/bash', args: ['-l', '-c', command], envs: {} }, stdin: false }),
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      // The address of a sandbox that ended answers 502, like one with a fault (seen live 2026-12-24). Only E2B's API knows which:
      // a 404 there means that it is gone, and fleet then says 410, on which a caller opens a new one.
      if (res.status === 502 || res.status === 404) {
        await call(fetchImpl, `${API}/sandboxes/${encodeURIComponent(sandboxID)}`, { headers: { 'x-api-key': key } }).catch((e) => { if (e.status === 404) err.status = 404; });
      }
      throw err;
    }
    return readFrames(new Uint8Array(await res.arrayBuffer()));
  },

  // Any port of a sandbox is at https://<port>-<sandbox id>.<domain> (the SDK's getHost); no call opens it. A sandbox that
  // pauses and wakes keeps the link with no end; any other dies at its timeout (endAt from GET /sandboxes/:id).
  // No startup command is needed: a resume restores memory, so the running app is still running.
  async publicUrl(key, id, port, { fetchImpl = fetch } = {}) {
    const { sandboxID, domain, wakes } = unpack(id, domainName);
    const url = `https://${port}-${sandboxID}.${domain}`;
    if (wakes) return { url, wakesOnVisit: true, expiresAt: null };
    const info = await call(fetchImpl, `${API}/sandboxes/${encodeURIComponent(sandboxID)}`, { headers: { 'x-api-key': key } }).catch(() => null);
    return { url, wakesOnVisit: false, expiresAt: info?.endAt ? new Date(info.endAt).toISOString() : null };
  },

  async stop(key, id, { fetchImpl = fetch } = {}) {
    const { sandboxID } = unpack(id, domainName);
    // A 404 goes up: stopPod calls it a success and notes that the provider did not know the pod.
    await call(fetchImpl, `${API}/sandboxes/${encodeURIComponent(sandboxID)}`, { method: 'DELETE', headers: { 'x-api-key': key } });
  },
  ...(gives && { gives }),
  ...meta,
  };
}

const e2b = e2bLike('e2b.app', {
  // The base template's size, whatever is asked for. The price comparison counts with it (offerOf in src/route.js).
  gives: { cpu: 2, ram: 0.5 },
  note: 'A computer has 512 MB of memory (E2B\'s base template), whatever is asked for. It is priced for that size, and picked after providers that give the size you ask for.',
  // The timeout given at the start ends the sandbox, busy or not (docs.e2b.dev/sandbox), so an agent's budget holds (src/grants.js).
  // A provider that counts idle minutes, or runs on somebody's own machine, must not have this mark.
  hardStop: true,
  working: '2026-11-13', // real account run: start, run with env/cwd/timeout, files, timeout (exit 124), stop, stop again
  // The key test when someone connects: list one sandbox, which starts nothing and costs nothing.
  async checkKey(key, { fetchImpl = fetch } = {}) {
    await call(fetchImpl, 'https://api.e2b.app/v2/sandboxes?limit=1', { headers: { 'x-api-key': key } });
  },
});
// E2B's own pages, set here so the providers that reuse e2bLike do not get them.
e2b.facts = { ...e2b.facts, keyPage: 'https://console.e2b.dev/?tab=keys' };
export default e2b;
