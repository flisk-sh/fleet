// MCP over HTTP (JSON-RPC, one request per POST). The tools call the same code as the HTTP API.
import { addProviderGuide } from './add-provider.js';
import { createPod, readFile, runPod, stopPod, writeFile } from './route.js';

export const SERVER_INFO = { name: 'fleet', version: '0.2.0' };

export const TOOLS = [
  {
    name: 'pod_create',
    title: "Pod create",
    description:
      'Start a pod (an isolated Linux or Windows machine for an agent) on the cheapest provider you sent a key for. Moves to the next provider if one fails. Returns the pod id.',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        cpu: { type: 'integer', description: 'vCPUs, default 2' },
        ram: { type: 'number', description: 'GB of memory, default 4' },
        provider: { type: 'string', description: 'Use only this provider: a name from GET /v1/prices, e.g. daytona' },
        os: { type: 'string', enum: ['linux', 'windows'], description: 'Default linux. windows works on Daytona and costs more; commands there are PowerShell' },
      },
    },
  },
  {
    name: 'pod_run',
    title: "Pod run",
    description: 'Run one shell command in a pod (PowerShell in a Windows pod). Returns stdout, stderr and the exit code (timedOut too when you set timeout).',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        command: { type: 'string' },
        cwd: { type: 'string', description: 'Directory to run in' },
        env: { type: 'object', additionalProperties: { type: 'string' }, description: 'Environment variables for this command' },
        timeout: { type: 'integer', description: 'Stop the command after this many seconds (1-3600); exit code 124 means it ran out of time' },
      },
      required: ['id', 'command'],
    },
  },
  {
    name: 'pod_write_file',
    title: "Pod write file",
    description: 'Write a file in a pod, making its folders. Text by default; send base64 with encoding "base64". At most 256 KB.',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        path: { type: 'string' },
        content: { type: 'string' },
        encoding: { type: 'string', enum: ['utf8', 'base64'] },
      },
      required: ['id', 'path', 'content'],
    },
  },
  {
    name: 'pod_read_file',
    title: "Pod read file",
    description: 'Read a file from a pod. Returns text, or base64 (encoding "base64") when the file is not UTF-8. At most 256 KB.',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, path: { type: 'string' } }, required: ['id', 'path'] },
  },
  {
    name: 'pod_list',
    title: "Pod list",
    description: 'List your pods, newest first, with provider, size, price and status (running, stopped, gone, likely-stopped).',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: { type: 'object', properties: { status: { type: 'string', description: 'Only pods with this status, e.g. running' } } },
  },
  {
    name: 'pod_stop',
    title: "Pod stop",
    description: 'Stop a pod. Always stop pods you no longer need: the provider bills while it runs.',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'provider_add',
    title: "Provider add",
    description:
      'How to add a pod provider to fleet: the full steps, and (with id) a starter adapter file for it. Needs no provider key and changes nothing; the steps end in a pull request to flisk-sh/fleet.',
    annotations: { readOnlyHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'New provider id: lowercase letters and digits, e.g. getrollouts. Leave out to get only the steps.' },
        kind: { type: 'string', enum: ['e2b', 'custom'], description: 'e2b: the provider speaks the E2B API (default). custom: own API, skeleton adapter.' },
        domain: { type: 'string', description: 'For kind e2b: the E2B_DOMAIN, e.g. getrollouts.dev' },
        regions: { type: 'array', items: { type: 'string' }, description: 'Required with id: where the pods run, e.g. ["US", "EU"] or ["CH"]' },
        label: { type: 'string', description: 'Display name, default the id capitalised' },
      },
    },
  },
];

// A read-only fleet key may call only the tools marked readOnlyHint.
export const READ_ONLY_TOOLS = TOOLS.filter((t) => t.annotations.readOnlyHint).map((t) => t.name);

// Tools that act on an existing pod by id.
const POD_ID_TOOLS = new Set(['pod_run', 'pod_stop', 'pod_write_file', 'pod_read_file']);

const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

export async function handleMcp(message, providers, keys, ctx) {
  const { id, method, params } = message || {};
  if (method === "server/discover") return reply(id, {
      resultType: "complete", supportedVersions: ["2026-07-28", "2025-06-18", "2025-03-26"],
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    });
  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: params?.protocolVersion || '2025-03-26',
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    });
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: ctx?.scope === 'read' ? TOOLS.filter((t) => READ_ONLY_TOOLS.includes(t.name)) : TOOLS });
  if (method === 'tools/call') {
    if (TOOLS.some((t) => t.name === params?.name)) ctx?.onCall?.(params.name);
    const args = params?.arguments || {};
    if (ctx?.scope === 'read' && !READ_ONLY_TOOLS.includes(params?.name) && TOOLS.some((t) => t.name === params?.name)) {
      return fail(id, -32001, `${params.name} is not allowed: this fleet key is read-only (it can call ${READ_ONLY_TOOLS.join(', ')})`);
    }
    let out;
    // Same rule as the HTTP pod routes: a pod that is not yours does not exist. No ownership check in ctx means no access.
    if (POD_ID_TOOLS.has(params?.name) && !(await ctx?.owns?.(args.id))) out = { status: 404, error: 'no such pod' };
    else if (params?.name === 'pod_create') out = ctx?.start ? await ctx.start(args) : await createPod(providers, keys, args, ctx);
    else if (params?.name === 'pod_run') out = await runPod(providers, keys, args.id, args, ctx);
    else if (params?.name === 'pod_stop') out = await stopPod(providers, keys, args.id, ctx);
    else if (params?.name === 'pod_write_file') out = await writeFile(providers, keys, args.id, args, ctx);
    else if (params?.name === 'pod_read_file') out = await readFile(providers, keys, args.id, args, ctx);
    else if (params?.name === 'pod_list') {
      const pods = ctx?.listPods ? await ctx.listPods() : [];
      out = { status: 200, result: { pods: args.status ? pods.filter((p) => p.status === args.status) : pods } };
    }
    else if (params?.name === 'provider_add') out = addProviderGuide(args).error ? { status: 400, error: addProviderGuide(args).error } : { status: 200, result: addProviderGuide(args) };
    else return fail(id, -32602, `unknown tool ${params?.name}`);
    const ok = out.status < 400;
    const payload = ok ? out.pod || out.result : { error: out.error, ...(out.code && { code: out.code }), failed: out.failed };
    return reply(id, { content: [{ type: 'text', text: JSON.stringify(payload) }], isError: !ok });
  }
  return fail(id, -32601, `unknown method ${method}`);
}
