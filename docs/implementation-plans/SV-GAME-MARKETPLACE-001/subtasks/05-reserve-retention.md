# 05 · Bound recovery space and account retention

> Open work is limited to the items in the tracker. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 04](04-shared-meter.md) · [Next · 06](06-authenticated-api.md)

**Parent phase** P02 · P04 · P10 &nbsp; · &nbsp; **Depends on** [03](03-private-schema.md), [04](04-shared-meter.md)

**Targets** Worker + Supabase  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/05/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/05/05-offline-repo.md) · [Backend](code/05/05-backend-repo.md) · [Supabase SQL](code/05/05-supabase-update.sql) · [Cloudflare](code/05/05-cloudflare.md)

## What changes

An account can reach capacity while an upload still needs cancellation or cleanup. A different account can hold an entitlement or download that references the same publication.

## Implementation reference

1. **Worker** — In [`sql/review/offline_game_marketplace_accounting_candidate.sql`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/sql/review/offline_game_marketplace_accounting_candidate.sql), trace `offline_game_journal_envelope`, `offline_game_transition_growth` and `offline_game_safety_reserve_review`. Derive a bounded obligation budget covering part receipts, provider guards, request fences and cleanup. Record the approved units, limits and expiry rules.

2. In [`src/offline-game-marketplace/accounting.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/accounting.ts), [`quota.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/quota.ts) and [`publication-writes.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/publication-writes.ts), account for this headroom before admitting growth. In [`request-reconciliation.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/request-reconciliation.ts) and [`recovery.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/recovery.ts) permit only obligations linked to an admitted operation to consume reserved space. Preserve cancellation at capacity.

3. **Supabase** — Use `offline_game_retention_inventory`, `offline_game_compaction_preview` and `offline_game_removal_dependency_review` as the design inputs for a dedicated migration. Separate terminal history, unconfirmed provider operations, replay fences and foreign-account dependencies. Never drop a fence while its key can be replayed.

4. Coordinate the existing account-removal entry point with its owner. Record its exact path in row 05 before editing it. Defer removal while references or cleanup obligations remain. Preserve required ownership and transaction history. Keep destructive purge and bulk cascades outside this task.

5. **Cloudflare** — Give the maintenance adapter only approved recovery transitions. **Offline** keeps pending intent until a terminal receipt. No new account timer.

## Current outcome

The SQL exposure function and Worker helper exist. Agree the reserve ceiling, authenticated obligation rules, terminal history retention and account removal behavior before connecting the locked reader.

[Return to the shared tracker](README.md#progress).
