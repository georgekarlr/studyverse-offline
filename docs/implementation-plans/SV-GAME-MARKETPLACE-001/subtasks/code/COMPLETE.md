# Complete marketplace source

> **Historical reference.** The [HTML production record](../../PROGRESS.md#html-marketplace-production) supersedes the setup and revision details below. Requests and cleanup use separate, uncached connections. Do not replay the original rollout or grant game table access to the general application login.

[Remaining work](../README.md#progress) · [Database inventory](DATABASE.md) · [Cloudflare configuration](CLOUDFLARE.md)

The application changes are already in [Offline main · 6cd44b8](https://github.com/georgekarlr/studyverse-offline/commit/6cd44b8158bacf71e243537784d6dc409eee2fe0) and [Worker stage-1 · c6655f6](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/c6655f69acc3bb9c129f33175188f71571644580). The numbered pages are a reference library. Use the source from these commits instead of replaying the original proposed edits.

## Export complete files locally

1. Start at the root of the updated Offline checkout with Node.js 20 or later and Git. For backend files, use an authorized sibling Worker checkout that contains the pinned commit.
2. Copy the appropriate command below. Replace `all` with a two-digit step number to restrict the output.
3. Open the new local directory printed by the command. Read the committed files under `source/offline/` and `source/backend/`. Keep private material outside the public repository. The exporter makes no changes to source, databases or deployment settings.

**Offline and Worker**

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs all ../studyverse-hyperdrive-worker
```

**Offline only**

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs all
```

Only [the optional step 09 configuration](CLOUDFLARE.md#09--dedicated-maintenance-connection) produces a proposed configuration file. It requires a separately approved binding ID. No ID is required for source exports.

## File lookup

| Guide | Complete code |
| --- | --- |
| [01 · Confirm scope and shared ownership](../01-scope-and-ownership.md) | [File list and command](01/README.md) |
| [02 · Align client and Worker contracts](../02-contracts.md) | [File list and command](02/README.md) |
| [03 · Prepare the private schema and role boundaries](../03-private-schema.md) | [File list and command](03/README.md) |
| [04 · Integrate shared PostgreSQL usage and enforcement](../04-shared-meter.md) | [File list and command](04/README.md) |
| [05 · Bound recovery space and account retention](../05-reserve-retention.md) | [File list and command](05/README.md) |
| [06 · Connect publication and ownership routes](../06-authenticated-api.md) | [File list and command](06/README.md) |
| [07 · Reconcile object quota and staging](../07-object-quota.md) | [File list and command](07/README.md) |
| [08 · Pin Backblaze objects and recover ambiguous writes](../08-private-storage.md) | [File list and command](08/README.md) |
| [09 · Register isolated Cloudflare maintenance](../09-maintenance.md) | [File list and command](09/README.md) |
| [10 · Seal the exact creator runnable](../10-prepare-runnable.md) | [File list and command](10/README.md) |
| [11 · Align binary asset policy and runtime limits](../11-format-parity.md) | [File list and command](11/README.md) |
| [12 · Finish IDE submission and pending drafts](../12-ide-submission.md) | [File list and command](12/README.md) |
| [13 · Complete My Publications in each category](../13-my-publications.md) | [File list and command](13/README.md) |
| [14 · Separate Owned Games from installed copies](../14-owned-games.md) | [File list and command](14/README.md) |
| [15 · Protect managed storage and ordinary backups](../15-managed-storage.md) | [File list and command](15/README.md) |
| [16 · Resume and cancel without losing receipts](../16-resumable-transfers.md) | [File list and command](16/README.md) |
| [17 · Commit replacements and retire local generations](../17-swap-and-uninstall.md) | [File list and command](17/README.md) |
| [18 · Connect all four launch and teardown paths](../18-category-launch.md) | [File list and command](18/README.md) |
| [19 · Isolate account changes and network recovery](../19-workspace-lifecycle.md) | [File list and command](19/README.md) |
| [20 · Finish keyboard, narrow-screen and progress states](../20-accessible-layout.md) | [File list and command](20/README.md) |
| [21 · Update only changed manual instructions](../21-manual.md) | [File list and command](21/README.md) |
| [22 · Resolve native packaging and hosting gaps](../22-native-readiness.md) | [File list and command](22/README.md) |
| [23 · Sequence database, Worker and client activation](../23-release-order.md) | [File list and command](23/README.md) |
| [24 · Record the actual production outcome](../24-release-record.md) | [File list and command](24/README.md) |
