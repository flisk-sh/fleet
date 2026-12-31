// /openapi.json: the fleet HTTP API as one OpenAPI 3.1.0 document. Only routes that exist in src/index.js are listed;
// request fields are the ones the handlers read (src/route.js and src/mcp.js), so the document cannot claim a field
// fleet ignores. Served by the Worker from the JSON string below.

const SITE = 'https://fleet.flisk.si';

const errorResponse = (description) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

const tooMany = (description) => ({ ...errorResponse(description), headers: { 'Retry-After': { description: 'Seconds to wait.', schema: { type: 'integer' } } } });

const jsonResponse = (description, schema) => ({
  description,
  content: { 'application/json': { schema } },
});

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });

const podId = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'The pod id returned by POST /v1/pods. Treat it as private: for E2B it holds the access token.',
  schema: { type: 'string' },
};

const OK = jsonResponse('OK', { type: 'object' });
const errors401_404_429 = {
  401: errorResponse('Missing, revoked or unknown fleet key.'),
  404: errorResponse('No such route, pod or provider.'),
  429: tooMany('Too many requests for this account (at most 120 a minute).'),
};

const operation = ({ operationId, summary, description, tags, security, parameters, requestBody, responses }) => ({
  operationId,
  summary,
  description,
  ...(tags ? { tags } : {}),
  ...(security ? { security } : {}),
  ...(parameters ? { parameters } : {}),
  ...(requestBody ? { requestBody } : {}),
  responses,
});

export const openapiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'fleet API',
    version: '0.2.0',
    summary: 'One API for every agent pod.',
    description:
      'Start a Linux sandbox (a pod) on the cheapest sandbox provider you have an account at, run commands and move files in it, and stop it. Fleet adds nothing to the provider price. The same calls are available as MCP tools at POST /mcp. Rate limits: at most 120 calls a minute per key and 300 pod starts a day; every response carries RateLimit-Limit, RateLimit-Remaining and RateLimit-Reset (also as X-RateLimit-*), and a 429 carries Retry-After. Versioning: /v1 stays compatible, a breaking change ships under a new path, and a deprecated endpoint sends the Deprecation and Sunset headers at least 90 days ahead. See https://fleet.flisk.si/docs#versioning.',
    license: { name: 'MIT', identifier: 'MIT' },
  },
  servers: [{ url: SITE, description: 'Production' }],
  tags: [
    { name: 'Health', description: 'Liveness for uptime probes.' },
    { name: 'Prices', description: 'The provider price table.' },
    { name: 'Agent access', description: 'How an agent gets its own key with one click of a person.' },
    { name: 'Pods', description: 'Start, use and stop agent pods.' },
    { name: 'MCP', description: 'The same calls as an MCP server.' },
  ],
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: operation({
        operationId: 'getHealth',
        summary: 'Liveness check',
        description: 'Answers 200 when the Worker is up. Reads no database and needs no key, so it stays up when D1 is slow.',
        tags: ['Health'],
        security: [],
        responses: {
          200: jsonResponse('The Worker is up.', {
            type: 'object',
            required: ['status'],
            properties: { status: { type: 'string', const: 'ok' } },
          }),
        },
      }),
    },
    '/v1/prices': {
      get: operation({
        operationId: 'listPrices',
        summary: 'List provider prices',
        description:
          'The provider price table fleet routes by: each provider label, the header for its key, its price per hour for the default size, the cpu and ram it really gives (smaller is true when that is less) and its state. Public: needs no key, and allows cross-origin reads.',
        tags: ['Prices'],
        security: [],
        responses: {
          200: jsonResponse('The default size and the provider price table.', {
            type: 'object',
            required: ['size', 'prices'],
            properties: {
              size: ref('Size'),
              prices: { type: 'array', items: { type: 'object', additionalProperties: true } },
            },
          }),
        },
      }),
    },
    '/v1/link': {
      post: operation({
        operationId: 'askForAccess',
        summary: 'Ask a person for access',
        description: 'For an agent without a key. Returns a link that one person approves with a click, and a device_code to collect the grant with. Nothing is stored until somebody approves.',
        tags: ['Agent access'],
        security: [],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string', description: 'What the agent calls itself, 1 to 40 characters.' }, for: { type: 'string', description: 'Only this GitHub name may approve. The link then works for 24 hours, not 10 minutes.' }, days: { type: 'integer', minimum: 1, maximum: 30 }, usd_per_day: { type: 'integer', minimum: 1, maximum: 5 } } } } } },
        responses: { 200: jsonResponse('Show verification_uri_complete and user_code to the person.', { type: 'object' }), 400: errorResponse('A bad name or limit.'), 429: tooMany('Too many links from this address.') },
      }),
    },
    '/v1/link/token': {
      post: operation({
        operationId: 'collectAccess',
        summary: 'Collect the approved grant',
        description: 'Ask every 10 seconds. Answers 400 with code authorization_pending, slow_down, access_denied or expired_token, or 200 with grant_token once.',
        tags: ['Agent access'],
        security: [],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['device_code'], properties: { device_code: { type: 'string' } } } } } },
        responses: { 200: jsonResponse('The grant token, who approved it and its limits.', { type: 'object' }), 400: errorResponse('Not approved yet, denied, or ended.') },
      }),
    },
    '/v1/grant': {
      get: operation({ operationId: 'getGrant', summary: 'What is left of a grant', description: 'With the grant token (flg_). Limits, money used today and open pods.', tags: ['Agent access'], responses: { 200: OK, 401: errorResponse('The grant has ended.') } }),
      delete: operation({ operationId: 'endGrant', summary: 'End a grant', description: 'With the grant token (flg_). Ends every key made from it and stops its pods.', tags: ['Agent access'], responses: { 200: OK, 401: errorResponse('The grant has ended.') } }),
    },
    '/v1/agent-keys': {
      post: operation({
        operationId: 'createAgentKey',
        summary: 'Make a key for work',
        description: 'With the grant token (flg_). Returns a key (fla_) once. All keys of a grant share its budget, and a key makes no other key.',
        tags: ['Agent access'],
        requestBody: { required: false, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' }, minutes: { type: 'integer', minimum: 1, maximum: 1440, default: 60 } } } } } },
        responses: { 201: jsonResponse('The key, its id and when it ends.', { type: 'object' }), 401: errorResponse('The grant has ended.'), 429: tooMany('Too many live keys, or too many made today.') },
      }),
    },
    '/v1/agent-keys/{id}': {
      delete: operation({ operationId: 'endAgentKey', summary: 'End a key', description: 'With the grant token, or with the key itself.', tags: ['Agent access'], parameters: [{ name: 'id', in: 'path', required: true, description: 'The id from POST /v1/agent-keys.', schema: { type: 'string' } }], responses: { 200: OK, 404: errorResponse('No such live key.') } }),
    },
    '/v1/pods': {
      get: operation({
        operationId: 'listPods',
        summary: 'List your pods',
        description:
          'Your pods, newest first, with provider, size, price and status. Works with a read-only fleet key. E2B ids in the list lack the access token, so keep the id POST /v1/pods returned to run commands there.',
        tags: ['Pods'],
        parameters: [
          { name: 'status', in: 'query', required: false, description: 'Only pods with this status, e.g. running.', schema: { type: 'string' } },
        ],
        responses: {
          200: jsonResponse('Your pods.', {
            type: 'object',
            required: ['pods'],
            properties: { pods: { type: 'array', items: ref('PodSummary') } },
          }),
          ...errors401_404_429,
        },
      }),
      post: operation({
        operationId: 'createPod',
        summary: 'Start a pod',
        description:
          'Starts a pod on the cheapest provider you sent a key for, and moves to the next provider when one fails. Send provider to use only that one, or order to set your own order. Send the answer id to the run, files, public and stop calls.',
        tags: ['Pods'],
        requestBody: {
          required: false,
          content: { 'application/json': { schema: ref('CreatePodRequest') } },
        },
        responses: {
          201: jsonResponse('The pod started.', ref('Pod')),
          400: errorResponse('Bad size, no provider key, or an unknown provider or order entry.'),
          401: errorResponse('Missing, revoked or unknown fleet key.'),
          429: tooMany('Daily pod limit reached for this account.'),
          502: errorResponse('No provider could start a pod (the failed list says why).'),
        },
      }),
    },
    '/v1/pods/{id}/history': {
      get: operation({
        operationId: 'getPodHistory',
        summary: 'Read a pod\'s usage history',
        description: 'One row per pod call fleet logged (start, run, write, read, stop): time, tool, command or file path, exit code, status and duration.',
        tags: ['Pods'],
        parameters: [podId],
        responses: {
          200: jsonResponse('The pod\'s usage history.', {
            type: 'object',
            required: ['id', 'history'],
            properties: {
              id: { type: 'string' },
              history: { type: 'array', items: ref('HistoryEntry') },
            },
          }),
          ...errors401_404_429,
        },
      }),
    },
    '/v1/pods/{id}/run': {
      post: operation({
        operationId: 'runInPod',
        summary: 'Run a command',
        description:
          'Runs one shell command in the pod and waits for it, up to 10 minutes. Send the same provider key you started the pod with. A pod the provider already stopped answers 410.',
        tags: ['Pods'],
        parameters: [podId],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('RunRequest') } },
        },
        responses: {
          200: jsonResponse('The command finished.', ref('RunResult')),
          400: errorResponse('No command, or an invalid cwd, env or timeout.'),
          401: errorResponse('Missing, revoked or unknown fleet key.'),
          404: errorResponse('No such pod.'),
          410: errorResponse('The pod is gone (stopped, expired or deleted).'),
          429: tooMany('Too many requests for this account.'),
          502: errorResponse('The provider failed the call.'),
        },
      }),
    },
    '/v1/pods/{id}/files': {
      get: operation({
        operationId: 'readPodFile',
        summary: 'Read a file',
        description: 'Reads a file from the pod. Returns text, or base64 when the file is not UTF-8. At most 256 KB. Works with a read-only fleet key.',
        tags: ['Pods'],
        parameters: [
          podId,
          { name: 'path', in: 'query', required: true, description: 'Where in the pod, absolute or from the home folder.', schema: { type: 'string' } },
        ],
        responses: {
          200: jsonResponse('The file.', ref('FileRead')),
          400: errorResponse('A missing path.'),
          401: errorResponse('Missing, revoked or unknown fleet key.'),
          404: errorResponse('No such pod or no such file in the pod.'),
          429: tooMany('Too many requests for this account.'),
          502: errorResponse('The provider failed the call.'),
        },
      }),
      put: operation({
        operationId: 'writePodFile',
        summary: 'Write a file',
        description:
          'Writes a file in the pod and makes its folders. Text by default; send binary as base64. At most 256 KB a call. Works on every provider, because fleet does it with one shell command.',
        tags: ['Pods'],
        parameters: [podId],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('WriteFileRequest') } },
        },
        responses: {
          200: jsonResponse('The file was written.', ref('FileWritten')),
          400: errorResponse('A missing path or content.'),
          401: errorResponse('Missing, revoked or unknown fleet key.'),
          404: errorResponse('No such pod.'),
          422: errorResponse('The pod could not write the file.'),
          429: tooMany('Too many requests for this account.'),
          502: errorResponse('The provider failed the call.'),
        },
      }),
    },
    '/v1/pods/{id}/public': {
      post: operation({
        operationId: 'makePodPublic',
        summary: 'Give a pod port a public URL',
        description:
          'Gives one port of a pod a URL anyone can open. Only some providers can do it; the others answer 501. Send startup to have the app run again each time the provider wakes the pod.',
        tags: ['Pods'],
        parameters: [podId],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('PublicRequest') } },
        },
        responses: {
          200: jsonResponse('The public URL.', ref('PublicUrl')),
          400: errorResponse('An invalid port or a startup over 2000 characters.'),
          401: errorResponse('Missing, revoked or unknown fleet key.'),
          404: errorResponse('No such pod.'),
          429: tooMany('Too many requests for this account.'),
          501: errorResponse('This provider cannot give a pod a public URL through fleet yet.'),
          502: errorResponse('The provider failed the call.'),
        },
      }),
    },
    '/v1/pods/{id}': {
      delete: operation({
        operationId: 'stopPod',
        summary: 'Stop a pod',
        description: 'Stops the pod. Always stop pods you no longer need: the provider bills while it runs. Stopping a pod that is already gone is a success, so retries are safe.',
        tags: ['Pods'],
        parameters: [podId],
        responses: {
          200: jsonResponse('The pod is stopped (or was already gone).', ref('StopResult')),
          400: errorResponse('No provider key sent for this pod\'s provider.'),
          401: errorResponse('Missing, revoked or unknown fleet key.'),
          404: errorResponse('No such pod.'),
          429: tooMany('Too many requests for this account.'),
          502: errorResponse('The provider failed the call.'),
        },
      }),
    },
    '/mcp': {
      post: operation({
        operationId: 'mcp',
        summary: 'MCP over HTTP',
        description:
          'An MCP server (JSON-RPC, one request per POST) with the tools pod_create, pod_run, pod_write_file, pod_read_file, pod_list, pod_stop and provider_add. A notification (no id) answers 202 with no body.',
        tags: ['MCP'],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: ref('McpRequest') } },
        },
        responses: {
          200: jsonResponse('The JSON-RPC answer.', ref('McpResponse')),
          202: { description: 'A notification was accepted and has no answer.' },
          400: errorResponse('The body is not JSON, or is not a JSON-RPC request.'),
          401: errorResponse('Missing, revoked or unknown fleet key.'),
          405: errorResponse('Only POST is allowed.'),
          429: tooMany('Too many requests for this account.'),
        },
      }),
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'fleet_...',
        description: 'A fleet key made in the Console at /keys. Send it as "Authorization: Bearer fleet_...".',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: { type: 'string', description: 'A human-readable message. Always present on an error.' },
          code: { type: 'string', description: 'A machine-readable code on 404 answers, e.g. not_found.' },
          hint: { type: 'string', description: 'What to try next, e.g. where the route list lives.' },
          failed: {
            type: 'array',
            description: 'Providers fleet tried before the one that failed, each with its error.',
            items: { type: 'object', properties: { provider: { type: 'string' }, error: { type: 'string' } } },
          },
        },
      },
      Size: {
        type: 'object',
        required: ['cpu', 'ram'],
        properties: {
          cpu: { type: 'integer', minimum: 1, maximum: 16 },
          ram: { type: 'number', minimum: 1, maximum: 64 },
        },
      },
      CreatePodRequest: {
        type: 'object',
        properties: {
          cpu: { type: 'integer', minimum: 1, maximum: 16, default: 2, description: 'vCPUs.' },
          ram: { type: 'number', minimum: 1, maximum: 64, default: 4, description: 'GB of memory.' },
          provider: { type: 'string', description: 'Use only this provider: a name from GET /v1/prices, e.g. daytona.' },
          order: { type: 'array', items: { type: 'string' }, description: 'Providers to try in this order.' },
          project: { type: 'string', description: 'The id of the Flisk project this computer is for, for your usage numbers. It gives no right to anything.' },
          os: { type: 'string', enum: ['linux', 'windows'], default: 'linux', description: 'windows starts a Windows pod (Daytona only, up to 4 vCPU and 16 GB). Its commands are PowerShell, and it costs more than Linux.' },
          public: { type: 'boolean', description: 'Ask for a pod that can later give a port a public URL and outlive the call.' },
        },
      },
      Pod: {
        type: 'object',
        required: ['id', 'provider', 'cpu', 'ram', 'pricePerHour', 'failed'],
        properties: {
          id: { type: 'string' },
          provider: { type: 'string' },
          cpu: { type: 'integer' },
          ram: { type: 'number' },
          pricePerHour: { type: ['number', 'null'] },
          failed: {
            type: 'array',
            items: { type: 'object', properties: { provider: { type: 'string' }, error: { type: 'string' } } },
          },
        },
      },
      PodSummary: {
        type: 'object',
        required: ['id', 'provider', 'cpu', 'ram', 'pricePerHour', 'started', 'stopped'],
        properties: {
          id: { type: 'string' },
          provider: { type: 'string' },
          cpu: { type: 'integer' },
          ram: { type: 'number' },
          pricePerHour: { type: ['number', 'null'] },
          started: { type: 'string', format: 'date-time' },
          stopped: { type: ['string', 'null'], format: 'date-time' },
          gone: { type: ['string', 'null'], format: 'date-time', description: 'When fleet noticed that the provider had ended the pod by itself.' },
          note: { type: 'string' },
        },
      },
      RunRequest: {
        type: 'object',
        required: ['command'],
        properties: {
          command: { type: 'string', description: 'A shell command.' },
          cwd: { type: 'string', description: 'Folder to run in.' },
          env: { type: 'object', additionalProperties: { type: 'string' }, description: 'Environment variables for this command only.' },
          timeout: { type: 'integer', minimum: 1, maximum: 3600, description: 'Stop the command after this many seconds; exit code 124 means it ran out of time.' },
        },
      },
      RunResult: {
        type: 'object',
        required: ['stdout', 'stderr', 'exitCode'],
        properties: {
          stdout: { type: 'string' },
          stderr: { type: 'string' },
          exitCode: { type: ['integer', 'null'] },
          timedOut: { type: 'boolean', description: 'Present when the call set timeout; true when the command ran out of time.' },
        },
      },
      WriteFileRequest: {
        type: 'object',
        required: ['path', 'content'],
        properties: {
          path: { type: 'string', description: 'Where in the pod, absolute or from the home folder.' },
          content: { type: 'string', description: 'The file, as text or base64.' },
          encoding: { type: 'string', enum: ['utf8', 'base64'], default: 'utf8' },
        },
      },
      FileWritten: {
        type: 'object',
        required: ['path', 'bytes'],
        properties: { path: { type: 'string' }, bytes: { type: 'integer' } },
      },
      FileRead: {
        type: 'object',
        required: ['path', 'bytes', 'encoding', 'content'],
        properties: {
          path: { type: 'string' },
          bytes: { type: 'integer' },
          encoding: { type: 'string', enum: ['utf8', 'base64'] },
          content: { type: 'string' },
        },
      },
      PublicRequest: {
        type: 'object',
        required: ['port'],
        properties: {
          port: { type: 'integer', minimum: 1, maximum: 65535, description: 'The port inside the pod to share.' },
          startup: { type: 'string', maxLength: 2000, description: 'A command the pod runs each time it starts again.' },
        },
      },
      PublicUrl: {
        type: 'object',
        required: ['url', 'port', 'wakesOnVisit', 'expiresAt'],
        properties: {
          url: { type: 'string', format: 'uri' },
          port: { type: 'integer' },
          wakesOnVisit: { type: 'boolean' },
          expiresAt: { type: ['string', 'null'], format: 'date-time' },
        },
      },
      StopResult: {
        type: 'object',
        required: ['stopped'],
        properties: { stopped: { type: 'boolean' }, alreadyGone: { type: 'boolean' } },
      },
      HistoryEntry: {
        type: 'object',
        properties: {
          at: { type: 'string', format: 'date-time' },
          tool: { type: 'string' },
          detail: { type: ['string', 'null'], description: 'The command (first 200 characters, what looks like a secret is hidden) or the file path.' },
          exitCode: { type: ['integer', 'null'] },
          status: { type: 'integer' },
          ms: { type: 'integer' },
          error: { type: ['string', 'null'] },
        },
      },
      McpRequest: {
        type: 'object',
        required: ['jsonrpc', 'method'],
        properties: {
          jsonrpc: { type: 'string', const: '2.0' },
          id: { type: ['string', 'integer', 'null'], description: 'The caller\'s id; leave out for a notification.' },
          method: { type: 'string', description: 'initialize, notifications/initialized, ping, tools/list or tools/call.' },
          params: { type: 'object', additionalProperties: true },
        },
      },
      McpResponse: {
        type: 'object',
        required: ['jsonrpc', 'id'],
        properties: {
          jsonrpc: { type: 'string', const: '2.0' },
          id: { type: ['string', 'integer', 'null'] },
          result: { type: 'object', additionalProperties: true },
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: { code: { type: 'integer' }, message: { type: 'string' } },
          },
        },
      },
    },
  },
};

export const openapiJson = JSON.stringify(openapiDocument, null, 2);
export default openapiJson;
