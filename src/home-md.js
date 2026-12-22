// The home page as Markdown, for agents that send Accept: text/markdown. Same facts as the HTML page and the README.
import { SITE } from './seo.js';

export function homeMarkdown() {
  return `# fleet

One API for every agent pod. A pod is a Linux machine your agent can run commands in. Fleet starts each pod on the
cheapest sandbox provider you have an account at, and moves to the next provider when one fails. You bring your own
provider accounts and pay each provider directly; fleet adds nothing to the price. Fleet is an MIT-licensed
Cloudflare Worker.

- Site: ${SITE}
- Source: https://github.com/flisk-sh/fleet
- Status: active, part of Flisk

## Quickstart

Make a fleet key in the Console (${SITE}/console?section=keys), connect a provider once there, or send that provider's
key with each call. Then start a pod:

\`\`\`bash
curl -X POST ${SITE}/v1/pods \\
  -H "Authorization: Bearer fleet_..." \\
  -H "X-Daytona-Key: ..." \\
  -d '{"cpu":2,"ram":4}'
\`\`\`

The answer holds the pod id. Run a command and stop the pod:

\`\`\`bash
curl -X POST ${SITE}/v1/pods/$POD_ID/run \\
  -H "Authorization: Bearer fleet_..." \\
  -H "X-Daytona-Key: ..." \\
  -d '{"command":"echo hello"}'

curl -X DELETE ${SITE}/v1/pods/$POD_ID \\
  -H "Authorization: Bearer fleet_..." \\
  -H "X-Daytona-Key: ..."
\`\`\`

Without any provider account, send \`X-Demo-Key: demo\` to try the flow with a simulated pod.

## MCP

Fleet is also an MCP server at ${SITE}/mcp. Add it with the same fleet key and provider key headers; the tools are
pod_create, pod_run, pod_write_file, pod_read_file, pod_list, pod_stop and provider_add.

\`\`\`json
{ "mcpServers": { "fleet": {
    "type": "http",
    "url": "${SITE}/mcp",
    "headers": { "Authorization": "Bearer fleet_...", "X-Daytona-Key": "..." }
} } }
\`\`\`

## What fleet stores

Fleet keys only as SHA-256 hashes. Provider keys you connect in the Console are stored encrypted under a Worker secret;
keys sent in headers are never stored. Pod facts and usage history live in Cloudflare D1. Sessions are signed cookies,
not stored. MCP tool calls are counted: a tool name and a total, nothing about the call or the caller. See the README for the full list.

## Links

- [Docs](${SITE}/docs): the HTTP and MCP API with curl, TypeScript and Python examples
- [Pricing](${SITE}/pricing): what a pod costs on each provider
- [Developers](${SITE}/developers): the portal for the API, keys and support
- [SKILL.md](${SITE}/SKILL.md): the API as one file an agent can read to set itself up
- [OpenAPI](${SITE}/openapi.json): the API as an OpenAPI 3.1 document
- [llms.txt](${SITE}/llms.txt): a short map of the site for agents
- [Source](https://github.com/flisk-sh/fleet): MIT licensed
`;
}
