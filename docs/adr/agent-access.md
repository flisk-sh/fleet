# ADR: an agent gets into Fleet by itself, and a person clicks once

**Status:** Accepted for step 1, which is built. Steps 2 and 3 are proposed.
**Date:** 2026-12-24

## In short

- **Nobody types, copies or pastes a secret for an agent.** The agent asks Fleet for a link, a person presses Approve once, and the agent collects its access. From then on it makes, uses and ends its own keys.
- **One click is left, on purpose.** A computer costs money on somebody's account, and that person says yes once. Without that yes there is no computer, and Fleet says so. It never gives a pretend one instead.
- Connecting a provider account (E2B) for the first time is still a paste, by the person, in the Console.

## Context

The owner, on 2026-12-24: agents must not ask a person to enter a secret, copy, paste or log in; competitors let the agent create the key. The same day an agent shipped a broken page because it had no way to try it on a real pod: a Fleet key came only from a click in the Console, and had to be pasted.

### What ten others do

Read on 2026-12-24. **P**: the company's own page or source was read. **S**: only a search result, because its site could not be opened from where this was written.

| Company | An agent with nothing | After one yes of a person |
|---|---|---|
| [Cloudflare](https://github.com/cloudflare/cloudflare-docs) (P) | A temporary account for 60 minutes, with proof of work and a claim link | The agent makes narrow, ending tokens with one that may make tokens |
| [Neon](https://neon.com/auth.md) (P) | A database for 72 hours, 100 MB, with a claim link | Makes more keys, by API |
| [Upstash](https://github.com/upstash/docs) (P) | A Redis for 3 days, with a claim link. Not for its sandboxes | Makes keys through its MCP server |
| [Stripe](https://github.com/stripe/stripe-cli) (P) | A test account for 7 days, with proof of work | A link and a pairing code |
| Vercel (P, partly S) | One temporary deployment, with a claim link | Device login; GitHub's own token in CI, with no key |
| [OpenRouter](https://github.com/OpenRouterTeam/docs) (P) | Nothing found | A key that only manages keys makes child keys with a money limit and an end |
| OpenCode (P, partly S) | Free models only | A service account key makes child keys with fewer rights |
| E2B (P) | Nothing found | A browser login makes keys, by API. They have no end and no limit of their own |
| Daytona (P) | Nothing found | A device link, then a key that only makes keys |
| Modal (P source, S docs) | Nothing found | A link, then the agent makes service users |

Three things follow.

1. **What strangers get for nothing is cheap and cannot do harm**: a small database, a test account, a preview page.
2. **None of the three sandbox companies here gives a stranger's agent a real computer.** Each wants one yes. A computer costs money and can attack others.
3. **The good ones split the power.** The thing a person approved makes keys and does no work. The keys do the work, end soon, and make no keys.

"Nothing found" is not proof that it does not exist.

## Decision

### 1. A link, then the agent's own keys (built)

| Call | Who | What |
|---|---|---|
| `POST /v1/link` | anybody | A link, a short code and a device code. **Nothing is stored** |
| `/console?section=link` | the person, signed in | Which account pays, how much at most, until when. Approve or Deny |
| `POST /v1/link/token` | the agent | A grant token (`flg_`), once, with the name of who approved |
| `POST /v1/agent-keys` | grant token | A key (`fla_`) for an hour, a day at most |
| `GET`, `DELETE /v1/grant`, `DELETE /v1/agent-keys/:id` | the agent | What is left; end it |

The names of the fields are those of the OAuth device flow (RFC 8628). A call without a key now answers with the next call to make, and `/SKILL.md` has the steps.

**How long a link works.** 24 hours when it was made `for` one person, 10 minutes when it was not. At first every link had 10 minutes, and on the first evening three in a row ended before the owner was back at the screen. Anybody who sees an open link can approve it, so that one stays short. The price of the longer one: somebody who was tricked has a day, not 10 minutes, to press Approve. The page shows the day and the time it was asked.

**Limits.** 7 days (30 at most), $1 a day (5 at most), 2 pods at once, 2 vCPU and 4 GB, 30 minutes a pod, 10 live keys. They are first guesses, not measured.

**Money.** The cost of a pod's whole life is taken from the day's budget in the same statement that checks it, before the provider is asked. A stop gives back what was not used. When it is unclear whether a pod started, the money stays taken. The amount is Fleet's estimate from list prices and not a bill.

**Which providers.** Only one marked `hardStop`: it ends the pod at the given time whatever runs there. Today that is E2B. Some others count idle minutes, which a busy program never reaches, and `fleetpod` is somebody's own machine.

**Ending it.** One click under Keys in the Console, or `DELETE /v1/grant`. The keys stop at once and the pods are stopped. A pod that was still starting is stopped when the provider has answered, and the agent never gets its id.

**An agent key cannot** see a pod that its grant did not start, open a pod to the internet, make a key, connect a provider, send a provider key, or raise a limit.

**The page** runs no script and cannot be shown in a frame. It says that the agent's name is not checked.

### 2. The Flisk connector (proposed)

A tick on the consent page of connectors, with the same grant behind it. Then a new cloud container needs no new click. It lets an outside agent spend inside a standing limit, which changes connectors ADRs 0005 and 0128, so it needs the owner's yes.

### 3. A job that proves who it is (proposed)

GitHub signs a token for each Actions job (connectors ADR 0150). A person approves a repository once, and its jobs need no key and no click. This is what a daily test on a real pod would use.

## Alternatives

- **An open sign-up that gives a stranger a real pod, paid by Flisk.** This is the only way to "no person at all". Not now: one person can empty it every day, and what runs there (mining, scans, spam) runs in Flisk's name. If the owner wants it, it needs its own account with no card, no outgoing network and a small daily number.
- **An open sign-up that gives a pretend pod.** Rejected: an agent would report a test that did not happen.
- **Make a key by API with an ordinary Fleet key.** Rejected: a leaked key could then make others that outlive it.
- **"Approve my link" as an MCP tool.** Rejected: a web page could talk an agent into approving a stranger's link.
- **A new value in `fleet_keys.scope`.** Rejected: a deploy that rolls back would take such a key for a full one. New prefixes fail closed.

## Consequences

Good: no secret passes through a chat, a prompt or a clipboard. A lost key is worth an hour, inside one budget, and one click ends everything.

What stays dangerous:

- **A person can be talked into approving somebody else's agent.** The code only helps against a mix-up. The loss is the budget, and the provider may block the account for what ran there.
- **An agent that posts its link in public can be approved by a stranger**, and would then work on the stranger's account. That is why the answer names who approved, and why a link can be made `for` one person.
- **An agent misled by a text it reads** can send out what is in its pod. A money limit does not stop that.
- An E2B pod id holds that pod's own token, so the agent can reach the pod without Fleet until it ends.
- A new container has no grant and asks again. Step 2 is for that.

## Checked on a real pod, 2026-12-25

- A person's approval, the agent's own keys, and the steps of Learn's lessons and labs on E2B pods.
- **A busy E2B pod ends on time.** With both CPUs at full load it still answered 80 seconds before its 30 minutes were over, and was gone 28 seconds after.
- The budget counts 4 GB of memory for a pod. E2B's base template has 512 MB, so an E2B pod costs about a third less than the budget says.

## Not checked yet

- Whether an address of an E2B pod is private in projects made before 2026-10-30. Fleet refuses `/public` to an agent, but in such a project the pod's own address may answer anybody who knows its id.
- E2B's terms on use by automated agents through another service, before this opens to more people.
