// Isorun (isorun.ai). API: https://docs.isorun.ai/api-reference · prices: https://docs.isorun.ai/getting-started/pricing
// The region is part of the key (isorun_live_us_...), and the API host is per region.
import { call as rawCall } from './http.js';

// Isorun's SDK builds the same host (run-<region>.isorun.ai). Its docs list only the US region; on 2026-11-12 the EU host
// answered Cloudflare 521. Say that plainly instead of passing on a bare 5xx.
async function call(fetchImpl, url, init) {
  try {
    return await rawCall(fetchImpl, url, init);
  } catch (e) {
    const host = new URL(url).host;
    if (!e.status || e.status >= 500) {
      const err = new Error(`Isorun's runner at ${host} did not answer (${String(e.message).replace(/\s+/g, ' ').trim()}). Isorun's docs list only the US region; a key for another region may not work yet`);
      err.status = e.status;
      throw err;
    }
    throw e;
  }
}

const CPU_HOUR = 0.025;
const GIB_HOUR = 0.015;
const auth = (key) => ({ authorization: `Bearer ${key}` });

export function baseFor(key) {
  const region = String(key).split('_')[2];
  if (!/^[a-z]{2,4}$/.test(region || '')) throw new Error('Isorun key has no region (expected isorun_live_<region>_...)');
  return `https://run-${region}.isorun.ai`;
}

export default {
  label: 'Isorun',
  keyHeader: 'X-Isorun-Key',
  maxRunSeconds: 600,
  help: 'https://github.com/flisk-sh/fleet/issues/2', // untested: never run against a real account
  blocked: { kind: 'down', note: 'Isorun sign-in failed on 2026-11-13 and its EU runner answered 521 the day before, so we cannot test it right now.' },
  priceSource: 'https://docs.isorun.ai/getting-started/pricing',
  note: 'Pay per second, no minimum.',
  price: (size) => Math.round((size.cpu * CPU_HOUR + size.ram * GIB_HOUR) * 1000) / 1000,
  facts: {
    keyPage: 'https://app.isorun.ai',
    blurb: 'KVM microVMs from any Docker image, ready in milliseconds. Hibernate and fork.',
    regions: ['US'],
    billing: 'per second',
    credit: '$50 free credit, no card',
    card: false,
    minimum: 0,
    maxCpu: 8,
    maxRam: 16,
    session: null,
    concurrent: null,
    startsPerDay: null,
    badges: ['$50 credit', 'No card', 'No minimum'],
    source: 'https://docs.isorun.ai/getting-started/pricing',
  },

  async create(key, size, { fetchImpl = fetch } = {}) {
    const made = await call(fetchImpl, `${baseFor(key)}/v1/runs`, {
      method: 'POST',
      headers: auth(key),
      // timeout: Isorun destroys the run by itself after an hour, so a forgotten pod stops billing.
      body: { image: 'ubuntu:24.04', vcpus: size.cpu, mem_mib: Math.round(size.ram * 1024), timeout: size.ttl ?? 3600 },
    });
    if (!made?.id) throw new Error('Isorun returned no run id');
    return { id: made.id };
  },

  async run(key, id, command, { fetchImpl = fetch } = {}) {
    const r = await call(fetchImpl, `${baseFor(key)}/v1/runs/${encodeURIComponent(id)}/exec`, {
      method: 'POST',
      headers: auth(key),
      body: { command, timeout: 600 },
    });
    return { stdout: r?.stdout ?? '', stderr: r?.stderr ?? '', exitCode: r?.exit_code ?? null };
  },

  async stop(key, id, { fetchImpl = fetch } = {}) {
    await call(fetchImpl, `${baseFor(key)}/v1/runs/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth(key) });
  },
};
