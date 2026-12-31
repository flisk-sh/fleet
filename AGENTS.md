# AGENTS.md

Fleet is a Cloudflare Worker (`src/index.js`) with the shared D1 database `flisk-inference` (fleet tables are prefixed `fleet_`). It stores users' provider keys encrypted and runs commands on their pods, so a wrong change is costly.

## Check before you push

- `bun test` after `bun install --frozen-lockfile --ignore-scripts` (one dependency: `jose`, for service JWTs).
- `bunx wrangler@4 deploy --dry-run --outdir dist-worker` bundles the Worker without deploying. CI runs both.

## Never run without asking the user

- Changing or rotating `PROVIDER_KEYS_SECRET` (`wrangler secret put PROVIDER_KEYS_SECRET`): every stored provider key becomes unreadable and every user has to reconnect. See the comment in `wrangler.toml`.
- `wrangler d1 execute flisk-inference --remote`: it changes the live schema and data. Edit `schema.sql` (new tables and indexes) or add a file in `migrations/` (new columns); the deploy after the merge applies it.
- `wrangler deploy` by hand and any other `wrangler secret` command. Merging to `main` deploys by itself (`.github/workflows/deploy.yml`), so a merge is a release.

`.claude/settings.json` makes Claude Code ask before these.

## Other rules

- Never write a provider key, a provider token or a fleet key to the database, a log or a test fixture. Only SHA-256 hashes of fleet keys are stored.
- A change to the tools in `src/mcp.js` needs its annotations (`readOnlyHint`, `destructiveHint`, `openWorldHint`) kept right.

<!-- gel:principles:start -->
## Flisk principles

These hold for every Flisk repository. This repository's own documents win where they differ.

- Before you change what a person sees, or decide what to build: [product principles](https://github.com/flisk-sh/.github/blob/main/docs/PRODUCT.md) and [design principles](https://github.com/flisk-sh/.github/blob/main/docs/DESIGN.md).
- Before you add or change what a person can do on a product: [a program can do it too](https://github.com/flisk-sh/.github/blob/main/docs/PRODUCT.md#a-program-can-use-it-too), through one main way in (a script tag or SDK, an HTTP API, or MCP, chosen by who uses it), or with a written reason why not.
- Before you add or judge a security measure: the [threat model](https://github.com/flisk-sh/.github/blob/main/docs/SECURITY.md). It says what we accept, too.
- Before you name a thing, in code or on a page: the [shared glossary](https://github.com/flisk-sh/.github/blob/main/docs/GLOSSARY.md). One thing has one word in every repository, and here the shared word wins over a repository's own.
- Before you open a pull request: run `/code-review` on the change and check the result in the running product ([why](https://github.com/flisk-sh/.github/blob/main/docs/adr/0009-claude-reviews-and-the-merge-job-approves.md)).
- A pull request that fixes a bug names the kind of mistake and what keeps it away, each on a line of its own in its description: `Mistake: list-read-one-page` and `Keeps: rule unread-page`. The second time a kind is seen, a test of one case is not enough ([why](https://github.com/flisk-sh/gel/blob/main/docs/adr/0105-a-fix-says-what-keeps-its-mistake-away.md)).
- A pull request that waits for the owner stays a draft and says for what, on a line of its own in its description: `Waits for: the owner, to say if it goes live`. Without that line it counts as forgotten after three hours ([why](https://github.com/flisk-sh/gel/blob/main/docs/adr/0057-a-draft-that-waits-for-the-owner-is-told-from-a-forgotten-one.md)).

GEL writes this block. Change it [in flisk-sh/gel](https://github.com/flisk-sh/gel/blob/main/lib/batch/principles.mjs).
<!-- gel:principles:end -->
