# 07 · Apply the backend changes from your Offline terminal

> **Historical instructions.** See the [HTML production record](../../../PROGRESS.md#html-marketplace-production) before using this reference. Do not repeat the original database grants, connection setup or release commands on production.

**Local edits only. Run once for 03, 04, 05 and 07 together.** This command changes the backend code. It leaves production switches unchanged. Do not run any of the old export commands.

## 1. Copy your backend folder path

In the **backend** terminal, opened at the project containing `wrangler.jsonc`, run the following.

```sh
git rev-parse --show-toplevel
git status --short
git rev-parse --short=7 HEAD
```

Copy the first line, which is a folder on your computer. The status should have no changed files. The script that edits the backend targets revision `c6655f6`. If you have pending work, preserve it. If the revision differs, check whether `src/offline-game-marketplace/transactions.ts` already calls `game_locked_meter`. If the changes are already present, skip the script. Otherwise the script needs to be adapted to the current source. Never reset production code to match the script.

## 2. Run this from the Offline project root

Use Node 20 or newer. Both projects can stay open in the IDE. The path below is relative to the folder containing `src-tauri`.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs 07
```

| Prompt | What to paste |
| --- | --- |
| Backend folder | Local folder path copied above, without a GitHub URL |
| Temporary bytes | Approved temporary object space from 05 |
| Outstanding uploads | Approved upload count from 05 |
| Active downloads | Approved download count from 05 |
| Meter SHA-256 | The 64 characters beside `game_locked_meter` from 04 |

The [local command](../local-ide.mjs) passes these answers to [the backend editor](../apply-worker.mjs). No credentials are required.

## 3. Review the backend changes in Source Control

Open the **backend** project in your IDE’s Source Control panel. Under `src/offline-game-marketplace/` these files should have local changes.

| File | What changed |
| --- | --- |
| `transactions.ts` | Set the account inside the transaction, lock quota policy before the profile and measure usage before and after the write |
| `routes.ts` and `coordinator.ts` | Scope standalone reads to the signed-in account and finish the database transaction before contacting storage |
| `publication-writes.ts` and `transfer-access.ts` | Let existing withdrawals and cancellations use reserved space without increasing combined usage |
| `accounting.ts` and `quota.ts` | Share the same charged file rows and apply the approved staging and transfer limits |
| `maintenance-schedule.ts` | Recognize only the reviewed meter definition while keeping the other role isolation checks |

Now copy the procedure from [08](../08/README.md) into the backend operations document. Keep these changes local while you prepare 09. A push to the connected production repo may deploy them immediately.

**Done when** the edits and approved limits are present in the backend. If a script stops, read its message and inspect the changed files before retrying. No additional SQL, Offline app edits or Cloudflare changes here.

**Next** — [09 · connect scheduled cleanup](../09/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../07-object-quota.md) · [Original SQL reference](07-supabase-update.sql) · [Configuration notes](07-cloudflare.md)

### Offline sources

- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/publicationDrafts.ts)

[Application notes](07-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/accounting.ts)
- [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/quota.ts)
- [src/account-storage-inventory.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-storage-inventory.ts)
- [src/account-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-storage.ts)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/coordinator.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/coordinator.ts)
- [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transactions.ts)
- [sql/review/offline_game_marketplace_object_exposure.sql](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/sql/review/offline_game_marketplace_object_exposure.sql)

[Backend notes](07-backend-repo.md)

</details>
