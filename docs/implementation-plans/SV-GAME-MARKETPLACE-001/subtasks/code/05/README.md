# 05 · Decide how much space to reserve for recovery

> **Historical instructions.** See the [HTML production record](../../../PROGRESS.md#html-marketplace-production) before using this reference. Do not repeat the original database grants, connection setup or release commands on production.

**Action now — collect four numbers and the retention decision.** This folder does not require a code edit or SQL installation. The recovery calculator is already installed. Its estimates alone cannot guarantee that every cleanup will fit.

## Fill in a private note

Copy this into a temporary note outside Git. If you manage storage yourself, use the approved production limits for your accounts. Otherwise send the blank fields to the storage owner. Enter whole numbers without punctuation or units in numeric fields.

```text
Recovery reserve per account in bytes =
Temporary upload space per account in bytes =
Maximum outstanding uploads per account =
Maximum active downloads per account =
24-hour transfer expiry and existing cleanup delays accepted =
Retention for terminal receipts and replay protection =
Block account removal while game references remain =
Storage and database approvers =
```

| Value | What it controls | Where to use it |
| --- | --- | --- |
| Recovery reserve | Future database records needed to cancel, expire or clean up an admitted operation | Replace the single NULL in 04 |
| Temporary space | Peak temporary object bytes while replacing files and clearing old versions | First numeric prompt in 07 |
| Upload count | Outstanding uploads, including paused items and objects awaiting cleanup | Second numeric prompt in 07 |
| Download count | Active download sessions | Third numeric prompt in 07 |

For example, replacing a 20 MiB game with a 25 MiB version needs **25 MiB** of temporary headroom even though permanent use grows by **5 MiB**. This example does not set either limit. To convert MiB to bytes, multiply by 1,048,576.

## Decide whether the supplied retention behavior fits

1. Confirm the maximum provider reference lengths and record growth for cancellation, expiry, withdrawal and cleanup with the database and storage owners. Include existing obligations and busy accounts.
2. The migration in 04 keeps receipts and replay protection, and blocks deletion of a profile with remaining game references. It does not purge history or intercept a separate soft-delete path. If your account flow needs timed deletion or uses soft deletion, keep 04 blocked until that rule is implemented.
3. Keep the four numbers private for 04 and 07. No changes to Offline, the backend, Supabase or Cloudflare here. Skip the historical reserve installer.

**Done when** the policy is accepted and the corresponding SQL and backend changes have been applied in 04 and 07. Recording the numbers by itself does not enforce them.

**Next** — [08 · confirm storage recovery](../08/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../05-reserve-retention.md) · [Original SQL reference](05-supabase-update.sql) · [Configuration notes](05-cloudflare.md)

### Offline sources

- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationDrafts.ts)

[Application notes](05-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/quota.ts)
- [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/request-reconciliation.ts)
- [sql/review/offline_game_marketplace_accounting_candidate.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_accounting_candidate.sql)
- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/accounting.ts)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/recovery.ts)
- [sql/review/offline_game_marketplace_reserve_policy.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_reserve_policy.sql)

[Backend notes](05-backend-repo.md)

</details>
