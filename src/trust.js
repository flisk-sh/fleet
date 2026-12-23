// /developers: a plain English page through the shared shell(). Truthful content only,
// matching README.md ("What fleet stores") and the routes in src/index.js.
import { shell } from './page.js';

const page = (path, title, description, body) => shell(title, body, '', { path, title, description });

const intro = (label, h1, lede) =>
  `<section class="msg"><p class="m label">${label}</p><h1 style="font-size:clamp(36px,5vw,64px)">${h1}</h1><p class="lede">${lede}</p></section>`;

export function developersPage() {
  return page(
    '/developers',
    'Developers · fleet',
    'The fleet developer portal: API docs, SKILL.md, the OpenAPI document, the Console, the demo sandbox and support for building agents on fleet.',
    `${intro(
      'Developers',
      'Build on fleet',
      'Everything you need to give an agent its own Linux sandbox: the API, a file an agent can read to set itself up, a machine-readable contract, keys, a demo and support.',
    )}
<section class="sec">
<h2>Read the API</h2>
<p>Start with <a href="/docs">the API docs</a>: every call with curl, TypeScript and Python examples. <a href="/SKILL.md">SKILL.md</a> is the same API as one file, written so an agent can fetch it and set itself up in a single step. The <a href="/openapi.json">OpenAPI document</a> is the machine-readable contract for code generation, clients and validation.</p>
</section>
<section class="sec">
<h2>Get a key and try it</h2>
<p>Sign in with GitHub and make a fleet key in <a href="/console?section=keys">the Console</a>. Connect at least one provider once there, or send a provider key with each call. To try the whole flow with no provider account, use <a href="/console?section=try">the try-a-pod page</a> in the Console, or watch <a href="/demo">the recorded demo</a> of six agents in six pods. Send <code>X-Demo-Key: demo</code> to get a simulated pod from the API.</p>
</section>
<section class="sec">
<h2>MCP</h2>
<p>Fleet is an MCP server. Point Claude Code, Cursor or any MCP client at <code>https://fleet.flisk.si/mcp</code> with your fleet key and provider headers, and the agent gets pod_create, pod_run, pod_write_file, pod_read_file, pod_list, pod_stop and provider_add.</p>
</section>
<section class="sec">
<h2>Support</h2>
<p>Write to <a href="mailto:hello@flisk.sh">hello@flisk.sh</a> or open an issue at <a href="https://github.com/flisk-sh/fleet/issues">github.com/flisk-sh/fleet/issues</a>. The source is MIT-licensed, a provider is one file, and pull requests are welcome. For security problems use <a href="https://github.com/flisk-sh/fleet/security/advisories/new">GitHub security advisories</a>.</p>
</section>`,
  );
}
