# fleet

One API for every agent pod. A pod is a Linux machine your agent can run commands in.

Fleet starts each pod on the cheapest sandbox provider you have a key for, and moves to the next one when a provider fails. You bring your own provider accounts: connect each one once in the Console (fleet keeps the key encrypted), or send its key with each call.

Status: active, live at https://fleet.flisk.si. Sign in with GitHub to reach the Console: up to 10 named fleet keys, your pods, an overview, providers and docs. Providers marked Working on the pricing page have been run end to end on a real account. The others are written from the providers' public API docs and tested against fake replies only.

## Providers

Compare providers and prices at https://fleet.flisk.si/pricing. For each provider's status, the header for its key, its price and its source, use the API (`GET /v1/prices`, no key needed). All of it is read from each provider's own file in `src/providers/`, so this README does not repeat it and cannot go stale.

Most providers need one API key. Fleet pod needs `token@https://your-fleetd-address`, and Railway needs a project token from the project's Tokens settings. Three providers use colon-separated values in one header (the Console's Providers page has one input per part): Blaxel `workspace:key`, Vercel `token:projectId[:teamId]`, boat `key[:organization]`.

Working means fleet has started, run commands and files in, and stopped pods on a real account of that provider. **Untested** providers are built from public docs and pass tests against fake replies, so they should work; they wait for a test on a real account (`bun scripts/real-check.mjs`). **Blocked** providers cannot be tested yet: the provider is down, asks for a card, or is invitation only. Have an account at one of them, or want another provider ([#4](https://github.com/flisk-sh/fleet/issues/4))? Help is welcome.

You pay each provider directly on your own account; fleet adds nothing.

Not added, because fleet is a Worker that only speaks plain HTTP: Modal (no public HTTP API, its SDKs use gRPC), Northflank (commands only over an HTTP/2 or WebSocket stream), CodeSandbox (its HTTP exec is undocumented) and Cloudflare Sandbox (each user would deploy their own Worker).

## Browser pod: a pod with no key at all

The browser pod, a small real Linux in the visitor's own tab, moved to its own repo: [flisk-sh/linux2wasm](https://github.com/flisk-sh/linux2wasm). Fleet still serves a pinned release of it (v0.2.0: unkernel with Python 3 on browsers that can, v86 elsewhere) at `/browserpod/`, so sites that load it from here keep working. Run `sh scripts/fetch-browserpod.sh` to fetch it locally.

## API

Send your fleet key as `Authorization: Bearer fleet_...`, plus one header per provider you hold an account at.

**An agent gets access by itself**, and nobody copies a key: `POST /v1/link` returns a link, one person presses Approve, and the agent collects a grant and makes its own short keys within the budget that the person approved. The steps are in [SKILL.md](https://fleet.flisk.si/SKILL.md), the reasons in [docs/adr/agent-access.md](docs/adr/agent-access.md), the code in `src/grants.js`.

```bash
curl -X POST https://fleet.flisk.si/v1/pods \
  -H "Authorization: Bearer fleet_..." \
  -H "X-E2B-Key: ..." -H "X-Daytona-Key: ..." \
  -d '{"cpu":2,"ram":4}'
```

| Call | Body | Returns |
|---|---|---|
| `POST /v1/pods` | `cpu`, `ram`, `provider?`, `order?` | `id`, `provider`, `pricePerHour`, `failed` |
| `POST /v1/pods/:id/run` | `command`, `cwd?`, `env?`, `timeout?` | `stdout`, `stderr`, `exitCode`, `timedOut` (with `timeout`) |
| `PUT /v1/pods/:id/files` | `path`, `content`, `encoding?` (`utf8` or `base64`) | `path`, `bytes` |
| `GET /v1/pods/:id/files?path=` | | `path`, `bytes`, `encoding`, `content` |
| `POST /v1/pods/:id/public` | `port` | `url` |
| `GET /v1/pods/:id/history` | | `calls` |
| `GET /v1/pods?status=` | | `pods`: id, provider, size, price, times, status |
| `GET /v1/pods/:id/history` | | `history`: tool, command or file path, exit code, status, time |
| `DELETE /v1/pods/:id` | | `stopped` |
| `GET /v1/prices` | | price table, no key needed |

- Without `provider` or `order`, fleet sorts your providers by list price for the size you ask for.
- `failed` lists the providers that were tried before the one that started the pod.
- `cwd`, `env`, `timeout` and the file calls are shell commands fleet builds on top of run, so they work the same on every provider with no extra adapter code. Files move at most 256 KB a call. A timed-out command ends with exit code 124 and `timedOut: true`.
- `GET /v1/pods` needs only the fleet key. E2B ids in the list lack the access token, so keep the id `POST /v1/pods` gave you to run commands there.
- A pod id holds the provider name and the provider's own id. For E2B it also holds that pod's access token, so treat pod ids as private.

## MCP

<a href="https://mcps.flisk.si/#fleet"><img width="380" height="200" src="https://mcps.flisk.si/card/fleet.svg" alt="Fleet MCP server"></a>

`POST /mcp` is an MCP server with seven tools: `pod_create`, `pod_run`, `pod_write_file`, `pod_read_file`, `pod_list`, `pod_stop`, and `provider_add` (how to add your provider, with a starter adapter; see [Add a provider](#add-a-provider)).

The tools carry MCP annotations: `pod_list`, `pod_read_file` and `provider_add` are `readOnlyHint`, `pod_stop` is `destructiveHint`, `pod_create` and `pod_run` are `openWorldHint`. A fleet key made as **Read-only** in the Console sees only `pod_list`, `pod_read_file` and `provider_add`, gets an error from the other tools, and can list pods and read their files and history over HTTP. Other pod requests get 403. A database made before this needs `ALTER TABLE fleet_keys ADD COLUMN scope TEXT NOT NULL DEFAULT 'full';` once (`wrangler d1 execute flisk-inference --remote`) before read-only keys can be made.

```json
{ "mcpServers": { "fleet": {
    "type": "http",
    "url": "https://fleet.flisk.si/mcp",
    "headers": { "Authorization": "Bearer fleet_...", "X-E2B-Key": "..." }
} } }
```

## What fleet stores

In Cloudflare D1 (`schema.sql`), sized for the free plan: every write is one row, every read uses an index.

- A SHA-256 hash of each fleet key, its name and when it was created and last used (written at most once a day).
- Pod facts for the Console: provider, size, price, start and stop times, and which providers failed first. The pod id is cut at the first `~`, so E2B's access token is never stored.
- What a person allowed an agent: its name, the limits, when it ends, and one row for each pod it started with its estimated cost. Of the tokens only hashes. A request that nobody approves is not stored.
- For a computer that a Flisk project started, which project (`fleet_pod_projects`). When a computer ends, its hours, provider, list price and project also go to [Flisk Usage](https://usage.flisk.si), with your GitHub number, so that you see them in Flisk Platform. Never a command, a file or a key.
- A usage log with one row per pod call (start, run, write, read, stop): pod id, time, status, how long it took and, for `run`, the first 200 characters of the command and its exit code, and for `write` and `read` the file path. The cabinet shows it as a pod's history (click a pod id on the Pods page), and `GET /v1/pods/:id/history` returns it. What looks like a secret in it is hidden first (`src/redact.js`), but that cannot know every secret: keep them in `env` or write them with the file call, which are not recorded. A database made before this needs `ALTER TABLE fleet_calls ADD COLUMN detail TEXT; ALTER TABLE fleet_calls ADD COLUMN exit_code INTEGER;` once, and `schema.sql` re-run for the new index; until then fleet keeps logging without the detail.
- Provider keys you connect in the Console, encrypted with AES-GCM under the `PROVIDER_KEYS_SECRET` secret (`src/vault.js`); only the last 4 characters are kept readable, to tell keys apart. Disconnect deletes the key. Keys sent in headers are never stored.
- People sign in through login.flisk.si. Sessions are signed cookies, not stored; the code is `src/flisk-session.js`, shared by every Flisk site and changed only in flisk-sh/gel.
- One row a login with its GitHub id (`fleet_people`, `src/people.js`): a login name can pass to another person, the id cannot. Set at sign-in, and filled for older rows by the Worker from `api.github.com/users/<login>`. Empty where the account is newer than the rows. A service token that names another id (`sub_id`) is refused.
- A count of MCP tool calls: a tool name and a total in a Durable Object (`src/counter.js`), nothing about the call or who made it. Calls with GEL's own user agent are not counted. The total is public: `GET /api/count` answers `{"made": N}`.

## A person's own data

`GET /person-data` gives account.flisk.si a copy of what fleet keeps about one person, and `DELETE /person-data` deletes it ([ADR 0136](https://github.com/flisk-sh/connectors/blob/main/docs/adr/0136-download-and-delete-my-data.md), `src/person.js`). Only account may ask, with a service token for one person and one use.

- A deletion stops every open pod fleet has a key for, 30 a call. If one cannot be stopped, nothing is deleted.
- A pod whose key was only sent in a header cannot be stopped by fleet. The answer names it, so the person can look at the provider.
- Rows are found through the GitHub id in `fleet_people`. A login with rows and no id gets it first; if GitHub cannot say whose they are, the call fails.
- `src/person-data.js` is a copy from flisk-sh/gel. Do not edit it here.

## Free-plan guards

- At most 120 API calls a minute per account, counted in Cloudflare's Cache API, so the limit itself writes nothing.
- At most 300 pod starts a day per account.

## Demo pods

Send `X-Demo-Key: demo` (or `ttl=30` to make the pod die after 30 seconds) and fleet answers like a provider, with a simulated pod and no machine. It lets anyone try the flow without an account, and `scripts/synthetic.mjs` uses it to run 1 to 10 synthetic agents against a live fleet. It never shows up in the price table and proves nothing about real providers.

## Limits to know

- boat: fixed machine types (fleet picks the smallest that fits), needs a boat plan, machines in Europe only.
- E2B: a pod always has 2 vCPU and 0.5 GB, because the size comes from the E2B template, not from the request. The shown price is for that size. The order in which Fleet tries providers still uses the list price of the size asked for.
- Windows pods: send `"os": "windows"` (Daytona, up to 4 vCPU and 16 GB, about $0.80 an hour at that size). The Daytona account needs Windows quota (Limits in its dashboard); a new one has none. Commands are PowerShell. The pod runs in the US and ends at your lifetime limit even while it works.
- Daytona: at most 4 vCPU and 8 GB a pod; output comes back as one stream, with no separate stderr.
- Pods stop by themselves after about an hour on Isorun, E2B and Daytona if you forget them.

## Icons and link previews

`assets/` holds the sources (the icon from [flisk-emoji](https://github.com/flisk-sh/flisk-emoji), and `og.html`, the 1200 x 630 preview card). `bun scripts/build-assets.mjs` turns them into `src/assets.js` (needs `rsvg-convert` and Google Chrome), which the Worker serves as `/icon.svg`, `/favicon.ico`, `/apple-touch-icon.png` and `/og.png`. `src/seo.js` holds the page list behind the head tags, `/sitemap.xml`, `/robots.txt` and `/llms.txt`.

The home page is `src/home.js`, with its styles, scripts and font in `web/assets/home/`. After a change there, run `bun scripts/home-assets.mjs`, which gives the files new addresses. Why it looks as it does: [ADR](docs/adr/fleet-looks-like-one-flisk-family.md).

## Run it locally

Needs [Bun](https://bun.sh).

```bash
bun test
```

```bash
bun scripts/dev.mjs
```

The dev server listens on http://localhost:8799 with an in-memory store. "Console" there skips GitHub and signs you in as `local-dev`.

`bun scripts/simulate.mjs` drives fleet's routing against a simulated provider (start delay, time to live) to measure 1 to 10 pods and what a caller sees when a pod dies. It needs no provider account.

## Add a provider

A provider is one file. The steps below are also returned by the `provider_add` MCP tool, which can write the starter file for you (send it `id` and `regions`, and `domain` for an E2B-compatible provider).

1. A provider is ONE file: src/providers/<id>.js. Nothing else is edited: no list to add it to, no test to write, no status table. scripts/gen-providers.mjs finds the file when you run bun test, bun install or a deploy.
2. Pick the shape. A provider that speaks the E2B API (an E2B_DOMAIN setting, sandboxes at <port>-<id>.<domain>) needs no new protocol: export default e2bLike(domain, {...}), as src/providers/anona.js and getrollouts.js do. Any other provider writes its own calls.
3. Export default an object with label, keyHeader (X-<Name>-Key), priceSource (the provider's own price page), price(size) (USD per hour for { cpu, ram }, or null when the size is not offered), facts, and the calls create(key, size, { fetchImpl }), run(key, id, command, opts), stop(key, id). Take fetchImpl as an argument and send every request through call() from ./http.js, so tests need no network and every request carries fleet's User-Agent.
4. Optional calls: writeFile and readFile (else fleet falls back to run), and publicUrl(key, id, port) when the provider can share a port. Put whatever run() needs later into the pod id (fleet stores nothing; see pack/unpack in e2b.js), and never put a fleet key or your own secret in it.
5. Fill in facts: blurb, regions (required: where its pods run, as a list of US, EU, Asia or a country code such as CH, from the provider's own page; ask the provider if the page does not say), billing, credit, card (true, false or null when unknown), minimum, maxCpu, maxRam, session (seconds, or null), concurrent, startsPerDay, badges and source. Quote only what the provider's own page says, and put the date you read it in a comment. If the key has more than one part (workspace + key), set facts.fields; see src/providers/fields.js.
6. Run bun test. test/provider-contract.test.js checks every provider file: the five calls, the key header, the price, the facts, regions, and that the pages list it. For an E2B-compatible provider it also runs create and run against fake replies and fails if you left the E2B name, prices or facts in place. A provider with its own API may add src/providers/<id>.test.js next to its file with fake replies; bun test finds it.
7. The provider now shows as Untested on the home page, /v1/prices, /pricing, /podlytics and in the Console. That is the honest state; do not set working yet.
8. Run it for real: start a local fleet with bun scripts/dev.mjs and run FLEET_KEY=fleet_... PROVIDER=<id> PROVIDER_KEY=... bun scripts/real-check.mjs http://localhost:8799. It starts a pod, runs with env, cwd and timeout, writes and reads a file, times out a command, stops it and stops it again.
9. When every step passes, set working: 'YYYY-MM-DD' in the same file. That is the only place the status lives. Paste the real-check table into the pull request and say whether you run the provider.
10. Optional, in the same file: logo: '/assets/logos/<id>.<hash>.png' (place the real mark in web/assets/logos/ and use the first 12 hex digits of its SHA-256 hash; without a logo a letter tile shows) and reference: { tier, gpu, byoc, rate, isolation, persistence, billing, cold } for the /podlytics Isolation & state tab (copy the shape from src/providers/getrollouts.js). The README lists no providers: the pricing page and GET /v1/prices read them from the file.
11. Open a pull request. The merge deploys by itself (.github/workflows/deploy.yml). /podlytics is cached for up to 6 hours at the edge, so it can lag behind the deploy.

## License

MIT

## Git hooks

`bun install` (or `npm install`) points git at `.githooks/` through the `prepare` script. `pre-commit` checks your changes and `pre-push` runs the tests. To skip either once, add `--no-verify`. To set up by hand: `git config core.hooksPath .githooks`.
