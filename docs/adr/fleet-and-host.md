# ADR: fleet and host are two different things

**Status:** Accepted
**Date:** 2026-12-22

## Context

People mix up [fleet](https://github.com/flisk-sh/fleet) (fleet.flisk.si) and [host](https://github.com/flisk-sh/host) (host.flisk.si). Both have a cabinet, both connect providers, and both take a pasted key.

## Decision

They stay two repos. This is the difference:

| | fleet | host |
|---|---|---|
| What it gives | A pod: a Linux machine an agent runs commands in | A place to run `fleetd`, the program that serves pods from your own machine |
| Where it runs things | At sandbox providers: E2B, Upstash Box, Daytona, Vercel, DigitalOcean and others | At hosting platforms: Fly.io, Koyeb, Northflank, Railway, Render, Sevalla, SnapDeploy |
| What a person pastes | The key of a sandbox provider | The key of a hosting platform |
| Who needs it | Anybody who wants an agent computer | Somebody who wants the `Fleet pod` provider, with their own `fleetd` |

The link between them: `host` can start a `fleetd`; its address and token then go into fleet as the `Fleet pod` provider (`token@https://your-fleetd-address`). Most people never need host: they connect E2B or Upstash in fleet and are done.

## Consequences

- A sandbox provider belongs in fleet. A hosting platform for `fleetd` belongs in host.
- Work on keys and sign-in is looked at once per repo, because the providers differ. See the secrets roadmap in [flisk-sh/secrets](https://github.com/flisk-sh/secrets/blob/main/ROADMAP.md).
