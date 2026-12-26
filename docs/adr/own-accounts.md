# ADR: people bring their own account for a computer

**Status:** Accepted by the owner
**Date:** 2026-12-26

## In short

- A pod runs on the person's own account at a sandbox provider. They pay the provider, and Fleet adds nothing.
- Flisk pays for no person's pods. What Flisk gives for free is a little of its AI model, and [Inference](https://github.com/flisk-sh/flisk-inference/blob/main/docs/adr/0006-own-account-first-and-a-little-free-model.md) decides how much.
- This holds for every app that opens a pod for a person through Fleet, such as Learn and Chat. An app does not decide it for itself.
- **One exception, which exists already:** Flisk Bot works for no person who could connect an account. Its pods run on the Daytona account that its owner connected (`BOT_OWNER`, `ownKeys` in `src/service-callers.js`). Only a call that the bot signed gets that key, so nobody else can use the account.

## Context

Fleet already works this way. The question came up in Learn, whose [ADR 0027](https://github.com/flisk-sh/learn/blob/main/docs/adr/0027-a-first-computer-without-a-key.md) asked if a beginner should get a first computer without a provider key. The owner said that this is not Learn's to decide. The numbers from there are kept here.

## Considered options

| | What the person does first | What it costs Flisk | What works |
| --- | --- | --- | --- |
| **Their own account (chosen)** | GitHub, a provider account, a key | $0 | Everything |
| One computer a person, paid by Flisk | GitHub only | $0.054 for 30 minutes on E2B. A limit of $1 a day is 18 people a day and at most $30 a month | Everything, for 30 minutes |
| Linux in the browser tab ([linux2wasm](https://github.com/flisk-sh/linux2wasm)) | Nothing | $0 | Shell and Python. No Node, no internet, no Flisk. Files are gone after a reload |

A computer paid by Flisk is rejected because the budget is $0. What a stranger runs there would also run in Flisk's name, as [agent access](agent-access.md) says. The browser tab stays what it is today: an extra that an app may use, not a replacement for a pod.

## Consequences

- Good: a person cannot start a computer on Flisk's money.
- Good: E2B gives a new account $100 once and asked for no card when we last looked, so a first computer normally costs a person nothing.
- Bad: a beginner has to open an account and paste a key before the first command. We do not know how many people stop there.
- Nothing changes in the code, the keys or the limits.

An own machine is possible too: [Host](https://github.com/flisk-sh/host/blob/main/docs/adr/own-accounts.md) starts the program for it, also on the person's own account.
