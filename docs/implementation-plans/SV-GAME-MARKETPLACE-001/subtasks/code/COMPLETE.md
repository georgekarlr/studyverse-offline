# Complete files and configuration

[Single progress tracker](../README.md#progress) · [Task index](README.md) · [Migration sequence](DATABASE.md) · [Cloudflare instructions](CLOUDFLARE.md)

## Choose a task

Each entry below opens a complete file list. Use the **replacement** files only for edits. **Reference** means the feature code already exists at the pinned revision. Tasks 01 and 24 are coordination and delivery records. They do not add runtime code.

1. Open a numbered row. For an Offline replacement, open the full text link, select **Raw** and copy the entire file into the indicated path on `studyverse-offline/main`. The final `.txt` suffix is for documentation only. Never append the replacement to an existing module.
2. For the private backend, generate the full Worker file locally using the command below. Use `studyverse-hyperdrive-worker/stage-1`. Keep that source private. The existing SQL inventory and the separate [migration order](DATABASE.md) cover database work.
3. For configuration, use the [environment instructions](CLOUDFLARE.md). Step 09 needs an actual dedicated Hyperdrive ID to produce a usable configuration. Read the result before applying it.
4. Compare the pinned source with the current target. Apply a whole replacement only when its starting version is unchanged or already contains the earlier steps. Merge later work when the target has moved. Keep the current production controls and disabled switches.
5. Record the change in the original tracker when the parent task's outcome is satisfied. Generating files leaves the tracker unchanged.

## Generate complete code locally

Use Node.js 20 or later and Git. Start from the **root of the updated Offline checkout**. These commands assume the Worker checkout is a sibling directory named `studyverse-hyperdrive-worker`. Use its actual path if different. Both checkouts must contain the commits listed below. Use the existing repository access for the private Worker.

Generate every proposed replacement and all source references in one private output folder.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs all ../studyverse-hyperdrive-worker
```

For an Offline-only export, omit the second argument. This example generates the complete accessible UI files.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 20
```

Use the numbered commands in the task list for individual steps. With the complete export, apply the last version of each changed file only once. For example, the step 20 publication dialog already contains step 12, and the step 23 dispatcher includes step 09. Single-task exports assume all prerequisites are present. The desktop build entry is conditional on the Tauri distribution decision.

| Output | Use |
| --- | --- |
| `changes/offline/` | Complete proposed files relative to the Offline checkout |
| `changes/backend/` | Complete proposed files relative to the private Worker checkout |
| `reference/` | Unmodified full source from the assigned baseline. Never copy this directory over the changes. |
| `CONTENTS.txt` | Files generated and any omitted target or missing binding |

The [assembler](assemble.mjs) reads Git blobs and the [file map](sources.json). It writes a new directory in your home folder, leaves both checkouts untouched and performs no remote actions. Keep the output outside source control. If the pinned commit is missing, use a checkout with that history. If a patch context differs, keep the existing target untouched and reconcile the affected step.

## Source baselines

- [Offline main](https://github.com/georgekarlr/studyverse-offline/commit/4d9285b310b7d61ae5bed91759cec363fd23416f) at `4d9285b310b7d61ae5bed91759cec363fd23416f`.
- [Worker stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/ec446ebff2fd671b78878266b82444cba1b66a1f) at `ec446ebff2fd671b78878266b82444cba1b66a1f`. The older excerpts use the same marketplace files. The new baseline incorporates intervening repository maintenance.

## Coverage

The following pages provide full files for the code changes described in the guide. Existing code is included as full-file references. These files do not supply a production access decision. The shared quota transaction, role activation, retention policy, provider approval and delivery credentials still require their owners. Do not treat the existing gate functions as the sole outstanding work.

| Task | Files and command | Offline changes | Worker changes | Database |
| --- | --- | --- | --- | --- |
| [01 · Confirm scope and shared ownership](../01-scope-and-ownership.md) | [Open 01](01/README.md) | Reuse | Reuse | Read only |
| [02 · Align client and Worker contracts](../02-contracts.md) | [Open 02](02/README.md) | Reuse | Reuse | Read only |
| [03 · Prepare the private schema and role boundaries](../03-private-schema.md) | [Open 03](03/README.md) | Reuse | Reuse | Candidate DDL |
| [04 · Integrate shared PostgreSQL usage and enforcement](../04-shared-meter.md) | [Open 04](04/README.md) | Reuse | Reuse | Candidate DDL |
| [05 · Bound recovery space and account retention](../05-reserve-retention.md) | [Open 05](05/README.md) | Reuse | 1 | Candidate DDL |
| [06 · Connect publication and ownership routes](../06-authenticated-api.md) | [Open 06](06/README.md) | Reuse | Reuse | Read only |
| [07 · Reconcile object quota and staging](../07-object-quota.md) | [Open 07](07/README.md) | Reuse | Reuse | Candidate DDL |
| [08 · Pin Backblaze objects and recover ambiguous writes](../08-private-storage.md) | [Open 08](08/README.md) | Reuse | Reuse | Read only |
| [09 · Register isolated Cloudflare maintenance](../09-maintenance.md) | [Open 09](09/README.md) | Reuse | 2 | Candidate DDL |
| [10 · Seal the exact creator runnable](../10-prepare-runnable.md) | [Open 10](10/README.md) | 1 | Reuse | No SQL |
| [11 · Align binary asset policy and runtime limits](../11-format-parity.md) | [Open 11](11/README.md) | Reuse | Reuse | Read only |
| [12 · Finish IDE submission and pending drafts](../12-ide-submission.md) | [Open 12](12/README.md) | 2 | Reuse | No SQL |
| [13 · Complete My Publications in each category](../13-my-publications.md) | [Open 13](13/README.md) | 1 | Reuse | Read only |
| [14 · Separate Owned Games from installed copies](../14-owned-games.md) | [Open 14](14/README.md) | Reuse | Reuse | Read only |
| [15 · Protect managed storage and ordinary backups](../15-managed-storage.md) | [Open 15](15/README.md) | Reuse | Reuse | No SQL |
| [16 · Resume and cancel without losing receipts](../16-resumable-transfers.md) | [Open 16](16/README.md) | Reuse | Reuse | Read only |
| [17 · Commit replacements and retire local generations](../17-swap-and-uninstall.md) | [Open 17](17/README.md) | Reuse | Reuse | No SQL |
| [18 · Connect all four launch and teardown paths](../18-category-launch.md) | [Open 18](18/README.md) | Reuse | Reuse | No SQL |
| [19 · Isolate account changes and network recovery](../19-workspace-lifecycle.md) | [Open 19](19/README.md) | 1 | Reuse | No SQL |
| [20 · Finish keyboard, narrow-screen and progress states](../20-accessible-layout.md) | [Open 20](20/README.md) | 4 | Reuse | No SQL |
| [21 · Update only changed manual instructions](../21-manual.md) | [Open 21](21/README.md) | 1 | Reuse | No SQL |
| [22 · Resolve native packaging and hosting gaps](../22-native-readiness.md) | [Open 22](22/README.md) | 1 | Reuse | No SQL |
| [23 · Sequence database, Worker and client activation](../23-release-order.md) | [Open 23](23/README.md) | Reuse | 3 | Read only |
| [24 · Record the actual production outcome](../24-release-record.md) | [Open 24](24/README.md) | Reuse | Reuse | Read only |
