// How to add a provider to fleet: the steps (README "Add a provider" and the `provider_add` MCP tool read the same list) and a
// starter adapter generated from a name and a domain. Nothing here stores or sends a key.
export const ADD_PROVIDER_STEPS = [
  'A provider is ONE file: src/providers/<id>.js. Nothing else is edited: no list to add it to, no test to write, no status table. scripts/gen-providers.mjs finds the file when you run bun test, bun install or a deploy.',
  'Pick the shape. A provider that speaks the E2B API (an E2B_DOMAIN setting, sandboxes at <port>-<id>.<domain>) needs no new protocol: export default e2bLike(domain, {...}), as src/providers/anona.js and getrollouts.js do. Any other provider writes its own calls.',
  'Export default an object with label, keyHeader (X-<Name>-Key), priceSource (the provider\'s own price page), price(size) (USD per hour for { cpu, ram }, or null when the size is not offered), facts, and the calls create(key, size, { fetchImpl }), run(key, id, command, opts), stop(key, id). Take fetchImpl as an argument and send every request through call() from ./http.js, so tests need no network and every request carries fleet\'s User-Agent.',
  'Optional calls: writeFile and readFile (else fleet falls back to run), and publicUrl(key, id, port) when the provider can share a port. Put whatever run() needs later into the pod id (fleet stores nothing; see pack/unpack in e2b.js), and never put a fleet key or your own secret in it.',
  'Fill in facts: blurb, regions (required: where its pods run, as a list of US, EU, Asia or a country code such as CH, from the provider\'s own page; ask the provider if the page does not say), billing, credit, card (true, false or null when unknown), minimum, maxCpu, maxRam, session (seconds, or null), concurrent, startsPerDay, badges and source. Quote only what the provider\'s own page says, and put the date you read it in a comment. If the key has more than one part (workspace + key), set facts.fields; see src/providers/fields.js.',
  'Run bun test. test/provider-contract.test.js checks every provider file: the five calls, the key header, the price, the facts, regions, and that the pages list it. For an E2B-compatible provider it also runs create and run against fake replies and fails if you left the E2B name, prices or facts in place. A provider with its own API may add src/providers/<id>.test.js next to its file with fake replies; bun test finds it.',
  'The provider now shows as Untested on the home page, /v1/prices, /pricing, /podlytics and in the cabinet. That is the honest state; do not set working yet.',
  'Run it for real: start a local fleet with bun scripts/dev.mjs and run FLEET_KEY=fleet_... PROVIDER=<id> PROVIDER_KEY=... bun scripts/real-check.mjs http://localhost:8799. It starts a pod, runs with env, cwd and timeout, writes and reads a file, times out a command, stops it and stops it again.',
  'When every step passes, set working: \'YYYY-MM-DD\' in the same file. That is the only place the status lives. Paste the real-check table into the pull request and say whether you run the provider.',
  'Optional, in the same file: logo: \'/assets/logos/<id>.<hash>.png\' (place the real mark in web/assets/logos/ and use the first 12 hex digits of its SHA-256 hash; without a logo a letter tile shows) and reference: { tier, gpu, byoc, rate, isolation, persistence, billing, cold } for the /podlytics Isolation & state tab (copy the shape from src/providers/getrollouts.js). The README lists no providers: the pricing page and GET /v1/prices read them from the file.',
  'Open a pull request. After the merge, deploy by hand with bunx wrangler@4 deploy from the fleet checkout. /podlytics is cached for up to 6 hours at the edge, so it can lag behind the deploy.',
];

const ID = /^[a-z][a-z0-9]{1,23}$/;
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const REGION = /^(US|EU|Asia|[A-Z]{2})$/;
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// The whole provider: this one file is all a new provider needs. A starter file for it. kind "e2b" wraps the E2B adapter; kind "custom" is a skeleton with the calls to fill in.
export function scaffold({ id, domain, label, kind = 'e2b', regions } = {}) {
  if (!ID.test(id || '')) return { error: 'id must be lowercase letters and digits, 2 to 24 characters, starting with a letter' };
  if (kind !== 'e2b' && kind !== 'custom') return { error: 'kind must be "e2b" or "custom"' };
  if (kind === 'e2b' && !DOMAIN.test(domain || '')) return { error: 'domain must be a bare domain such as getrollouts.dev, no scheme or path' };
  if (!Array.isArray(regions) || !regions.length || !regions.every((r) => REGION.test(r))) return { error: 'regions is required: where the pods run, a list such as ["US", "EU"] or ["CH"]' };
  const name = String(label || cap(id)).replace(/['\\\n\r]/g, '').slice(0, 60);
  const header = `X-${cap(id)}-Key`;
  const file = `src/providers/${id}.js`;
  if (kind === 'e2b') {
    return {
      file,
      source: `// ${name} (${domain}). E2B-compatible: API at https://api.${domain}, sandboxes at <port>-<id>.${domain}. Prices: <price page>, read <YYYY-MM-DD>.
import { e2bLike } from './e2b.js';

const CPU_HOUR = 0; // TODO: USD per vCPU-hour from the provider's price page
const GIB_HOUR = 0; // TODO: USD per GiB-hour

export default e2bLike('${domain}', {
  label: '${name}',
  keyHeader: '${header}',
  working: undefined, // set to 'YYYY-MM-DD' only after scripts/real-check.mjs passed
  priceSource: 'https://${domain}/', // TODO: the price page
  note: 'E2B-compatible.',
  price: (size) => (size.cpu > 8 ? null : Math.round((size.cpu * CPU_HOUR + size.ram * GIB_HOUR) * 1000) / 1000),
  facts: {
    blurb: 'TODO: one line from the provider\\'s own page.',
    regions: ${JSON.stringify(regions)},
    billing: 'per second',
    credit: '',
    card: null,
    minimum: 0,
    maxCpu: 8,
    maxRam: 16,
    session: null,
    concurrent: null,
    startsPerDay: null,
    badges: ['E2B-compatible'],
    source: 'https://${domain}/', // TODO
  },
});
`,
    };
  }
  return {
    file,
    source: `// ${name}. API docs: <link>. Prices: <price page>, read <YYYY-MM-DD>.
import { call } from './http.js';

const API = 'https://api.example.com'; // TODO
const auth = (key) => ({ authorization: \`Bearer \${key}\` });
const CPU_HOUR = 0; // TODO: USD per vCPU-hour from the provider's price page
const GIB_HOUR = 0; // TODO: USD per GiB-hour

export default {
  label: '${name}',
  keyHeader: '${header}',
  working: undefined, // set to 'YYYY-MM-DD' only after scripts/real-check.mjs passed
  priceSource: 'https://example.com/pricing', // TODO
  price: (size) => (size.cpu > 8 ? null : Math.round((size.cpu * CPU_HOUR + size.ram * GIB_HOUR) * 1000) / 1000), // TODO: USD per hour for { cpu, ram }, null when not offered
  facts: { blurb: 'TODO', regions: ${JSON.stringify(regions)}, billing: '', credit: '', card: null, minimum: 0, maxCpu: 8, maxRam: 16, session: null, concurrent: null, startsPerDay: null, badges: [], source: 'https://example.com/pricing' },
  async create(key, size, { fetchImpl = fetch } = {}) {
    const r = await call(fetchImpl, \`\${API}/sandboxes\`, { method: 'POST', headers: auth(key), body: { cpu: size.cpu, memoryGb: size.ram } });
    return { id: String(r.id) }; // put everything run() needs later into the id
  },
  async run(key, id, command, { cwd, env, timeout, fetchImpl = fetch } = {}) {
    const r = await call(fetchImpl, \`\${API}/sandboxes/\${id}/exec\`, { method: 'POST', headers: auth(key), body: { command, cwd, env, timeout } });
    return { stdout: r.stdout || '', stderr: r.stderr || '', exitCode: r.exitCode ?? 0 };
  },
  async stop(key, id, { fetchImpl = fetch } = {}) {
    // A second stop must succeed: treat 404 as already stopped.
    await call(fetchImpl, \`\${API}/sandboxes/\${id}\`, { method: 'DELETE', headers: auth(key) }).catch((e) => { if (e.status !== 404) throw e; });
  },
};
`,
  };
}

export function addProviderGuide(args = {}) {
  const out = { steps: ADD_PROVIDER_STEPS, realCheck: 'FLEET_KEY=fleet_... PROVIDER=<id> PROVIDER_KEY=... bun scripts/real-check.mjs http://localhost:8799' };
  if (args.id) {
    const s = scaffold(args);
    if (s.error) return { error: s.error };
    out.scaffold = s;
  }
  return out;
}
