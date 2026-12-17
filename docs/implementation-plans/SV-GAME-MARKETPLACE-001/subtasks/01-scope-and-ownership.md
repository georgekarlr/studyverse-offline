# 01 · Confirm scope and shared ownership

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Next · 02](02-contracts.md)

**Parent phase** P00 &nbsp; · &nbsp; **Depends on** None

**Targets** Offline + Worker  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Read both heads here. Backend changes belong on [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/01/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/01/01-offline-repo.md) · [Backend](code/01/01-backend-repo.md) · [Supabase SQL](code/01/01-supabase-update.sql) · [Cloudflare](code/01/01-cloudflare.md)

## What changes

The parent plan lists proposed routes and older integration points. The two codebases already contain gated implementations. This step fixes the baseline for the next edits.

## Implementation reference

1. Read [the plan](../IMPLEMENTATION_PLAN.md) §§1–3 and 9, then the latest entries in [the source log](../PROGRESS.md). Refresh both branch heads. Use the actual observed heads as write leases. Never force a ref or create a new branch.

2. **Offline** — Map [`src/marketplace/releasePolicy.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/releasePolicy.ts), [`src/marketplace/api.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/api.ts) and [`src/persistence/migrations.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/migrations.ts) to the installed client, including migrations 017–020. Record any delta from this guide in the tracker row.

3. **Worker** — Read [AGENTS.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/AGENTS.md), [current coordination](https://github.com/georgekarlr/CStudyVerse/blob/main/docs/AGENT_COORDINATION.md) and [operations](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/docs/offline-game-marketplace-operations.md). Look up `SV-OFFLINE-MARKETPLACE-20261215-01` as history. Establish the current owner and exact scope for shared paths before editing them. Leave Online application work alone.

4. **Supabase** — Identify the existing database behind the authenticated Worker route, the owner of the shared usage functions, the account-removal owner and the approved read scope. Record names of contracts only. Resolve any mismatch between the Supabase project and the Hyperdrive target before database work.

5. **Cloudflare** — Map [`wrangler.jsonc`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc), [`src/db-routing.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/db-routing.ts), Worker deployment ownership and Offline hosting to their current production targets. Identify who can approve the private storage and scheduler changes. No setting changes in this step.

## Current outcome

Both source revisions, repository scope and service inventory reconciled. Shared ownership recorded in the coordination register.

[Return to the shared tracker](README.md#progress).
