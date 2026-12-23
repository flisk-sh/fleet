// /about, /contact, /privacy and /developers: plain English pages through the shared shell(). Truthful content only,
// matching README.md ("What fleet stores") and the routes in src/index.js.
import { shell } from './page.js';

const page = (path, title, description, body) => shell(title, body, '', { path, title, description });

const intro = (label, h1, lede) =>
  `<section class="msg"><p class="m label">${label}</p><h1 style="font-size:clamp(36px,5vw,64px)">${h1}</h1><p class="lede">${lede}</p></section>`;

export function aboutPage() {
  return page(
    '/about',
    'About fleet · fleet',
    'Fleet is an open-source, MIT-licensed Cloudflare Worker that gives an AI agent one API and MCP server for Linux sandbox pods across sandbox providers.',
    `${intro(
      'About',
      'One API for every agent pod',
      'Fleet is a small, open-source Worker that starts a Linux sandbox for an agent, runs commands and files in it, and stops it.',
    )}
<section class="sec">
<h2>What fleet is</h2>
<p>Fleet is a Cloudflare Worker, written in plain JavaScript with no dependencies, and published under the MIT licence. It serves this site and a real HTTP and MCP API at <a href="/docs">fleet.flisk.si</a>. A pod is a Linux machine your agent can run commands in; fleet starts one, lets the agent run commands and move files, and stops it again.</p>
<p>Fleet does not run the machines itself. You bring your own accounts at sandbox providers. For each call fleet sorts the providers you have a key for by list price for the size you ask for, tries them in that order, and moves to the next one when a provider fails. You pay each provider directly on your own account; fleet adds nothing to the price.</p>
</section>
<section class="sec">
<h2>Who runs it</h2>
<p>Fleet is part of <a href="https://flisk.si">Flisk</a> and is developed in the open at <a href="https://github.com/flisk-sh/fleet">github.com/flisk-sh/fleet</a>. The source, the tests and the provider adapters are all in that repository, and anyone can open an issue or a pull request. Fleet is active and free to use; GitHub Sponsors supports the project.</p>
</section>
<section class="sec">
<h2>What fleet stores</h2>
<p>Fleet keys are stored only as SHA-256 hashes. Provider keys you connect in the Console are stored encrypted under a Worker secret, and provider keys sent in headers are never stored. Pod facts and usage history live in Cloudflare D1. Sessions are signed cookies, not stored. MCP tool calls are counted (see below). The <a href="https://github.com/flisk-sh/fleet#what-fleet-stores">README</a> lists every row fleet writes, and <a href="https://flisk.si/privacy/">the privacy page</a> sums it up.</p>
</section>
<section class="sec">
<p>Questions? Write to <a href="mailto:hello@flisk.sh">hello@flisk.sh</a> or use <a href="https://github.com/flisk-sh/fleet/issues">GitHub issues</a>.</p>
</section>`,
  );
}

export function contactPage() {
  return page(
    '/contact',
    'Contact fleet · fleet',
    'Contact the fleet team: email hello@flisk.sh, open a GitHub issue for bugs and questions, or report a vulnerability through GitHub security advisories.',
    `${intro(
      'Contact',
      'Talk to the people who run fleet',
      'Fleet is small and support is direct. Pick the channel that fits, and include what you were doing so the answer can be specific.',
    )}
<section class="sec">
<h2>Email</h2>
<p>Write to <a href="mailto:hello@flisk.sh">hello@flisk.sh</a> for anything: a question about the API, a provider you want added, billing at a provider, or a problem with the site. It reaches the maintainers directly.</p>
</section>
<section class="sec">
<h2>Bugs and feature requests</h2>
<p>Open an issue at <a href="https://github.com/flisk-sh/fleet/issues">github.com/flisk-sh/fleet/issues</a>. Include the call you made (with every key and token removed), the answer, and the time. A request for a new sandbox provider goes to the same place; the README explains how one provider is one file.</p>
</section>
<section class="sec">
<h2>Security</h2>
<p>Found a vulnerability? Report it privately through <a href="https://github.com/flisk-sh/fleet/security/advisories/new">GitHub security advisories</a> rather than a public issue. The site also publishes <a href="/.well-known/security.txt">security.txt</a> with the same contact and an expiry date.</p>
</section>
<section class="sec">
<h2>Before you write</h2>
<p>Never send a fleet key, a provider key or a command that contains a secret. Fleet never asks for them by email. To try the product without an account, read <a href="/docs">the docs</a> and use the demo pod; to manage keys and providers yourself, sign in at the <a href="/console">cabinet</a>.</p>
</section>`,
  );
}

export function privacyPage() {
  return page(
    '/privacy',
    'Privacy · fleet',
    'What fleet stores and what it does not: fleet keys as hashes, connected provider keys encrypted, pod facts and usage history in Cloudflare D1, and signed session cookies.',
    `${intro(
      'Privacy',
      'What fleet stores, and what it does not',
      'Fleet is built to hold as little as possible. This page lists every kind of data the Worker writes, in plain language.',
    )}
<section class="sec">
<h2>Sign-in</h2>
<p>You sign in with GitHub through OAuth. Fleet asks GitHub to confirm your login and then keeps a signed session cookie in your browser; the session itself is not stored on a server. Fleet does not receive your GitHub password. It keeps your GitHub id (a number) next to your login, because a login name can pass to another person and the id cannot. For accounts made before it did, fleet asks GitHub which id each login has now. Signing out clears the cookie.</p>
</section>
<section class="sec">
<h2>Fleet keys</h2>
<p>A fleet key is shown once when you create it. Fleet stores only a SHA-256 hash of each key, its name, your login, and when it was created and last used (written at most once a day). It cannot recover a key from the hash. Revoking a key deletes the row.</p>
</section>
<section class="sec">
<h2>Provider keys</h2>
<p>Provider keys you connect in the Console are encrypted with AES-GCM under a secret held by the Worker, and only the last four characters stay readable so you can tell keys apart. Disconnecting a provider deletes the key. Provider keys sent in request headers are used for that call and never stored at all. Fleet only uses a provider key to make the provider call you asked for.</p>
</section>
<section class="sec">
<h2>Pods and usage</h2>
<p>For the Console, fleet stores pod facts in Cloudflare D1: provider, size, price, start and stop times, and which providers failed first. The pod id is cut at the first tilde, so a provider access token is never stored. A usage log keeps one row per pod call: pod id, time, status, duration and, for a run, the first 200 characters of the command and its exit code, and for a file call the path. What looks like a secret in a command is hidden before the row is stored, but that cannot catch every one. Environment variables sent with a command are not recorded, so keep secrets there.</p>
<p>Each time an MCP tool is called, fleet adds one to a total for that tool, kept in Cloudflare Durable Object storage. It stores the tool's name and the number, and nothing about the call: no login, key, IP address, arguments or result. The total is public at <a href="/api/count">/api/count</a>.</p>
</section>
<section class="sec">
<h2>Download or delete it</h2>
<p>On <a href="https://account.flisk.si/your-data">account.flisk.si</a> you can download what fleet keeps about you, or delete it. A deletion first stops the pods fleet has a key for. If one of them cannot be stopped, nothing is deleted and the page says so. The download never holds a key.</p>
</section>
<section class="sec">
<h2>Fonts</h2>
<p>The pages are set in Flisk Sans. Your browser loads its stylesheet from flisk.si and its font files from GitHub (raw.githubusercontent.com), so GitHub receives your IP address. The code font is served by fleet itself, with no request to Google.</p>
</section>
<section class="sec">
<h2>Analytics and sharing</h2>
<p>The pages load Flisk Analytics from flisk.sh, which counts page views for the Flisk sites; it is not an ad network. Fleet does not sell data, does not show third-party ads, and does not share the data above except as needed to run the service on Cloudflare. The API and MCP traffic is served by Cloudflare like the rest of the site.</p>
</section>
<section class="sec">
<p>Questions about privacy? Write to <a href="mailto:hello@flisk.sh">hello@flisk.sh</a>. See also <a href="https://flisk.si/about/">about fleet</a> and the <a href="https://github.com/flisk-sh/fleet#what-fleet-stores">README</a>.</p>
</section>`,
  );
}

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
