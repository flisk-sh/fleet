# fleet

One API for every agent pod. A pod is a Linux machine your agent can run commands in.

Fleet starts each pod on the cheapest sandbox provider you have a key for, and moves to the next one when a provider fails. You bring your own provider accounts: connect each one once in the cabinet (fleet keeps the key encrypted), or send its key with each call.

Status: beta, live at https://fleet.flisk.si. Sign in with GitHub to reach the cabinet: up to 10 named fleet keys, your pods, an overview, providers and docs. Daytona, Blaxel, Upstash Box, Vercel Sandbox, E2B, Freestyle, Tensorlake and getrollouts have been run end to end on a real account. The other ten adapters are written from the providers' public API docs and tested against fake replies only.

## Providers

| Provider | Status | Header for your key | List price, 2 vCPU / 4 GB, per hour | Source |
|---|---|---|---|---|
| Daytona | **Working**: run end to end on a real account on 2026-11-12 | `X-Daytona-Key` | $0.166 | https://www.daytona.io/pricing |
| Upstash Box | **Working**: run end to end on a real account on 2026-11-12 | `X-Upstash-Key` | $0.100 (active CPU) | https://upstash.com/docs/box/overall/pricing |
| Blaxel | **Working**: run end to end on a real account on 2026-11-12 | `X-Blaxel-Key`: `<workspace>:<API key>` | $0.166 | https://blaxel.ai/pricing |
| boat | **Blocked**: needs a card (7-day trial, then $20 a month), [help wanted](https://github.com/flisk-sh/fleet/issues/1) | `X-Boat-Key`: `<key>[:<organization>]` | $0.018 | https://docs.boat.dev/pricing |
| Isorun | **Blocked**: provider down (sign-in failed and its EU runner answered 521, seen 2026-11-13), [help wanted](https://github.com/flisk-sh/fleet/issues/2) | `X-Isorun-Key` | $0.110 | https://docs.isorun.ai/getting-started/pricing |
| E2B | **Working**: run end to end on a real account on 2026-11-13 (free team: 2 vCPU base template, 1 h sessions) | `X-E2B-Key` | $0.166 | https://e2b.dev/pricing |
| Hopx | **Blocked**: provider down (API error 526 since 2026-11-12), [help wanted](https://github.com/flisk-sh/fleet/issues/4) | `X-Hopx-Key` | $0.166 | https://hopx.ai/pricing |
| Runloop | **Blocked**: invitation only (waitlist: support@runloop.ai), and winding down: transition support ends 2026-11-13, [help wanted](https://github.com/flisk-sh/fleet/issues/4) | `X-Runloop-Key` | $0.317 | https://www.runloop.ai/pricing |
| Vercel Sandbox | **Working**: run end to end on a real account on 2026-11-12 (Hobby: 45-minute sandboxes) | `X-Vercel-Key`: `<token>:<project id>[:<team id>]` | $0.341 at most (CPU billed only while busy) | https://vercel.com/docs/sandbox/pricing |
| Fly Sprites | **Blocked**: needs a card on accounts whose Fly trial ended, [help wanted](https://github.com/flisk-sh/fleet/issues/4) | `X-Sprites-Key` | $0.164 at most (billed on use) | https://fly.io/pricing |
| Morph | **Blocked**: needs billing (a new account got 402 payment required, seen 2026-11-13), [help wanted](https://github.com/flisk-sh/fleet/issues/4) | `X-Morph-Key` | $0.100 | https://cloud.morph.so/web/subscribe |
| Tensorlake | **Working**: run end to end on a real account on 2026-11-13 (free plan) | `X-Tensorlake-Key` | $0.200 (active CPU; free plan caps a sandbox at 1 vCPU / 1 GB) | https://docs.tensorlake.ai/platform/billing.md |
| Freestyle | **Working**: run end to end on a real account on 2026-11-13 (free plan) | `X-Freestyle-Key` | $0.132 | https://www.freestyle.sh/docs/vms/pricing-and-limits |
| getrollouts | **Working**: run end to end on a real account on 2026-12-01 (E2B-compatible; trial accounts: 1 h sessions, 2 vCPU until the first top-up) | `X-Getrollouts-Key` | $0.132 | https://getrollouts.dev/#pricing |
| LangSmith Sandboxes | Untested, [help wanted](https://github.com/flisk-sh/fleet/issues/4) | `X-Langsmith-Key` | $0.189 | https://docs.langchain.com/langsmith/pricing-plans |

Most providers need one API key. Three need more, joined with colons in one header value (the cabinet's Providers page has one input per part): Blaxel `workspace:key`, Vercel `token:projectId[:teamId]`, boat `key[:organization]`.

Working means fleet has started, run commands and files in, and stopped pods on a real account of that provider. **Untested** providers are built from public docs and pass tests against fake replies, so they should work; they wait for a test on a real account (`bun scripts/real-check.mjs`). **Blocked** providers cannot be tested yet: the provider is down, asks for a card, or is invitation only. Have an account at one of them, or want another provider ([#4](https://github.com/flisk-sh/fleet/issues/4))? Help is welcome.

Prices were read on 2026-11-12. You pay each provider directly on your own account; fleet adds nothing.

Not added, because fleet is a Worker that only speaks plain HTTP: Modal (no public HTTP API, its SDKs use gRPC), Northflank (commands only over an HTTP/2 or WebSocket stream), CodeSandbox (its HTTP exec is undocumented) and Cloudflare Sandbox (each user would deploy their own Worker).

## Browser pod: a pod with no key at all

The browser pod, a small real Linux in the visitor's own tab, moved to its own repo: [flisk-sh/linux2wasm](https://github.com/flisk-sh/linux2wasm). Fleet still serves a pinned release of it (v0.2.0: unkernel with Python 3 on browsers that can, v86 elsewhere) at `/browserpod/`, so sites that load it from here keep working. Run `sh scripts/fetch-browserpod.sh` to fetch it locally.

## API

Send your fleet key as `Authorization: Bearer fleet_...`, plus one header per provider you hold an account at.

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

`POST /mcp` is an MCP server with seven tools: `pod_create`, `pod_run`, `pod_write_file`, `pod_read_file`, `pod_list`, `pod_stop`, and `provider_add` (how to add your provider, with a starter adapter; see [Add a provider](#add-a-provider)).

The tools carry MCP annotations: `pod_list`, `pod_read_file` and `provider_add` are `readOnlyHint`, `pod_stop` is `destructiveHint`, `pod_create` and `pod_run` are `openWorldHint`. A fleet key made as **Read-only** in the cabinet sees only `pod_list`, `pod_read_file` and `provider_add`, gets an error from the other tools, and gets 403 on the HTTP routes that change anything. A database made before this needs `ALTER TABLE fleet_keys ADD COLUMN scope TEXT NOT NULL DEFAULT 'full';` once (`wrangler d1 execute flisk-inference --remote`) before read-only keys can be made.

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
- Pod facts for the cabinet: provider, size, price, start and stop times, and which providers failed first. The pod id is cut at the first `~`, so E2B's access token is never stored.
- A usage log with one row per pod call (start, run, write, read, stop): pod id, time, status, how long it took and, for `run`, the first 200 characters of the command and its exit code, and for `write` and `read` the file path. The cabinet shows it as a pod's history (click a pod id on the Pods page), and `GET /v1/pods/:id/history` returns it. The command line is stored as sent, so keep secrets in `env`, which is not recorded. A database made before this needs `ALTER TABLE fleet_calls ADD COLUMN detail TEXT; ALTER TABLE fleet_calls ADD COLUMN exit_code INTEGER;` once, and `schema.sql` re-run for the new index; until then fleet keeps logging without the detail.
- Provider keys you connect in the cabinet, encrypted with AES-GCM under the `PROVIDER_KEYS_SECRET` secret (`src/vault.js`); only the last 4 characters are kept readable, to tell keys apart. Disconnect deletes the key. Keys sent in headers are never stored.
- Sessions are signed cookies, not stored.

## Free-plan guards

- At most 120 API calls a minute per account, counted in Cloudflare's Cache API, so the limit itself writes nothing.
- At most 300 pod starts a day per account.

## Demo pods

Send `X-Demo-Key: demo` (or `ttl=30` to make the pod die after 30 seconds) and fleet answers like a provider, with a simulated pod and no machine. It lets anyone try the flow without an account, and `scripts/synthetic.mjs` uses it to run 1 to 10 synthetic agents against a live fleet. It never shows up in the price table and proves nothing about real providers.

## Limits to know

- boat: fixed machine types (fleet picks the smallest that fits), needs a boat plan, machines in Europe only.
- E2B: memory comes from the E2B template, not from the request.
- Daytona: at most 4 vCPU and 8 GB a pod; output comes back as one stream, with no separate stderr.
- Pods stop by themselves after about an hour on Isorun, E2B and Daytona if you forget them.

## Icons and link previews

`assets/` holds the sources (the icon from [flisk-emoji](https://github.com/flisk-sh/flisk-emoji), and `og.html`, the 1200 x 630 preview card). `bun scripts/build-assets.mjs` turns them into `src/assets.js` (needs `rsvg-convert` and Google Chrome), which the Worker serves as `/icon.svg`, `/favicon.ico`, `/apple-touch-icon.png` and `/og.png`. `src/seo.js` holds the page list behind the head tags, `/sitemap.xml`, `/robots.txt` and `/llms.txt`.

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
7. The provider now shows as Untested on the home page, /v1/prices, /pricing, /podlytics and in the cabinet. That is the honest state; do not set working yet.
8. Run it for real: start a local fleet with bun scripts/dev.mjs and run FLEET_KEY=fleet_... PROVIDER=<id> PROVIDER_KEY=... bun scripts/real-check.mjs http://localhost:8799. It starts a pod, runs with env, cwd and timeout, writes and reads a file, times out a command, stops it and stops it again.
9. When every step passes, set working: 'YYYY-MM-DD' in the same file. That is the only place the status lives. Paste the real-check table into the pull request and say whether you run the provider.
10. Optional: a logo in src/logo-images.js (a data URL of the provider's real mark; without one a letter tile shows), and a row in src/reference.js for the /podlytics comparison table.
11. Open a pull request. After the merge, deploy by hand with bunx wrangler@4 deploy from the fleet checkout. /podlytics is cached for up to 6 hours at the edge, so it can lag behind the deploy.

## License

MIT

## Git hooks

`bun install` (or `npm install`) points git at `.githooks/` through the `prepare` script. `pre-commit` checks your changes and `pre-push` runs the tests. To skip either once, add `--no-verify`. To set up by hand: `git config core.hooksPath .githooks`.
