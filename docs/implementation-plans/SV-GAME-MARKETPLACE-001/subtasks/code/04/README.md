# 04 · Include marketplace records in the shared database quota

> **Historical instructions.** See the [HTML production record](../../../PROGRESS.md#html-marketplace-production) before using this reference. Do not repeat the original database grants, connection setup or release commands on production.

**Changes production Supabase.** First complete the access change in [03](../03/README.md), obtain the recovery decision from [05](../05/README.md) and confirm storage support in [08](../08/README.md). If any are missing, stop here. Running this twice would attempt to recreate existing objects.

**If the meter already exists**, skip the migration and use the read-only query below to retrieve its fingerprint. Check the private change history before treating a partial installation as complete.

## Paste one migration in Supabase

1. Have the shared database and Classroom owners preserve the existing definitions and grants, agree on the changed quota definitions and prepare any dependent definition updates. The shared quota is used by other features. Keep request admission closed.
2. In the **Offline IDE**, open [04-meter-and-retention.sql](04-meter-and-retention.sql) beside this README. Select the entire file. Open **Supabase → SQL Editor → New query** on the same production project as 03. Paste the contents there.
3. **In the SQL Editor copy only**, find this line.

```sql
INSERT INTO studyverse_private.game_limits VALUES(true,NULL,false);
```

4. Replace `NULL` with the approved **recovery reserve in bytes** from 05. Replace the last `false` with `true` only after the maximum recovery cost has been accepted. Leave the first `true` alone. The file deliberately refuses missing limits. Never paste a staging limit or the example from 05 into this field.
5. During the approved window run **the entire transaction once** as the database owner. Do not run the single line separately. On failure, keep admission closed and reconcile the reported conflict. Do not remove the definition checks or rerun 03.

## Save the result for 07

Keep the three returned fingerprints in private change history. If SQL Editor only displays a success message, use a new tab and run this read-only query.

```sql
BEGIN READ ONLY;
SET LOCAL search_path=pg_catalog;
SELECT p.proname,encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_sha256
FROM pg_proc p
WHERE p.oid IN (
  'studyverse_private.game_locked_meter(uuid)'::regprocedure,
  'studyverse_private.account_postgres_content_breakdown(uuid)'::regprocedure,
  'studyverse_private.enforce_account_postgres_quota()'::regprocedure
);
COMMIT;
```

Copy the **64-character value beside `game_locked_meter`** into your private note for 07. The other two rows belong to the shared quota owners. Coordinate affected definition checks using each product’s hash format. A changed shared definition still awaiting a dependent update blocks release.

**Done when** the migration and required dependent updates are recorded. Game metadata now contributes to shared usage once. File bytes use a separate inventory. No Offline app or Cloudflare changes in this step. The backend still needs 07.

**Next** — [07 · prepare the backend code](../07/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../04-shared-meter.md) · [Original SQL reference](04-supabase-update.sql) · [Configuration notes](04-cloudflare.md)

### Offline sources

- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)

[Application notes](04-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transactions.ts)
- [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/quota.ts)
- [sql/review/offline_game_marketplace_accounting_candidate.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_accounting_candidate.sql)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/transfer-access.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-access.ts)
- [src/account-database-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-database-storage.ts)
- [src/classroom-b1-accounting-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/classroom-b1-accounting-status.ts)

[Backend notes](04-backend-repo.md)

</details>
