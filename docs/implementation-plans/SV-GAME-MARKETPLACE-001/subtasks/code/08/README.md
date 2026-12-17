# 08 · Confirm how to recover a lost storage response

> **Historical instructions.** See the [HTML production record](../../../PROGRESS.md#html-marketplace-production) before using this reference. Do not repeat the original database grants, connection setup or release commands on production.

**Action now — confirm the existing Backblaze B2 key can support recovery.** Keep the current credentials and the private bucket. No replacement secret, new bucket or application edit is needed.

1. In **Cloudflare → Workers & Pages → studyverse-hyperdrive-worker → Settings**, identify the existing bucket and provider settings. Leave `STORAGE_ACCESS_KEY_ID` and `STORAGE_SECRET_ACCESS_KEY` unchanged. Do not reveal or copy the secret values.
2. In the private B2 account, use the existing key’s restrictions and the provider’s supported operations to fill in the note below. If another person controls the key, ask them to complete it.
3. Save this in your private release notes. When preparing the backend change **after 07**, add the approved procedure to `docs/offline-game-marketplace-operations.md` in the backend. Keeping that edit until then lets 07 start with a clean checkout.

```text
Can list multipart uploads and exact object versions =
Can read an exact version =
Can abort one multipart upload =
Can delete one specific object version =
Provider reference length bounds accepted for 05 =
Who handles a lost response =
How they establish that the original writer has stopped =
Where the exact version and durable receipt are compared =
```

**If there is no incident, skip the SQL below.** If any provider operation or the recovery procedure is unsupported, keep new requests closed. Do not erase guards or retry a timed-out write on a timer.

<details>
<summary>Only for a lost response · read-only investigation</summary>

Pause new admissions using [23](../23/README.md#pause-if-needed). In the private **Supabase SQL Editor** run this query to identify affected transfers.

```sql
SELECT r.transfer_id,r.purpose,r.guard_state,r.mutation_kind,r.transfer_status,
       r.has_upload_reference,r.has_completed_version,r.has_current_reference,
       r.has_cleanup_journal,r.cleanup_confirmed,r.origin_consistent,r.review_class
FROM (SELECT DISTINCT creator_account_id FROM studyverse_private.offline_game_provider_operations
      WHERE state IN ('mutating','uncertain')) owners
CROSS JOIN LATERAL studyverse_private.offline_game_guard_reconciliation_review(
 owners.creator_account_id,50,NULL::uuid) r
WHERE r.guard_state IN ('mutating','uncertain');
```

Match the saved transfer and receipt to the exact provider version or multipart upload. Keep the guard and the storage charge until there is evidence the original writer stopped and the outcome is known. Conflicting evidence needs the provider owner. A generic unlock command could delete the wrong version.

</details>

**Done when** the provider capabilities and recovery procedure are recorded. If the provider cannot establish an outcome, preserve that outstanding incident in the release record.

**Next** — [04 · apply the shared quota migration](../04/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../08-private-storage.md) · [Original SQL reference](08-supabase-update.sql) · [Configuration notes](08-cloudflare.md)

### Offline sources

- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)

[Application notes](08-offline-repo.md)

### Backend sources

- [src/object-storage-backblaze.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/object-storage-backblaze.ts)
- [src/offline-game-marketplace/storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/storage.ts)
- [src/offline-game-marketplace/provider-operation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/provider-operation.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)
- [src/offline-game-marketplace/coordinator.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/coordinator.ts)
- [src/offline-game-marketplace/recovery.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/recovery.ts)
- [docs/offline-game-marketplace-operations.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/docs/offline-game-marketplace-operations.md)

[Backend notes](08-backend-repo.md)

</details>
