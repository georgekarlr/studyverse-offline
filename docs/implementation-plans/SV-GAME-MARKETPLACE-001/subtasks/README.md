# Game marketplace subtasks

[Implementation plan](../IMPLEMENTATION_PLAN.md) · [Existing source history](../PROGRESS.md) · [Worker operations](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/docs/offline-game-marketplace-operations.md)

**Start with [01 · Confirm scope and shared ownership](01-scope-and-ownership.md).** This guide turns P00–P16 into ordered changes to the Offline application, its Worker and the services they use. Each page names the files, the change, the dependencies and the result to record.

## Open the code for a step

[Complete files and copy-paste commands](code/COMPLETE.md) · [SQL Editor sequence](code/DATABASE.md) · [Cloudflare setup](code/CLOUDFLARE.md)

[Browse all 24 tasks by repository, Supabase and Cloudflare](code/README.md)

Each numbered guide links to four targets in its own [code folder](code/). Use [01](code/01/) to start and return to the table below after each step. The same number identifies the same task across all four targets.

| File pattern | How to use it |
| --- | --- |
| [01-offline-repo.md](code/01/01-offline-repo.md) | Open the application path on Offline `main`. Reuse the existing source shown. Apply only explicitly proposed changes. |
| [01-backend-repo.md](code/01/01-backend-repo.md) | Open the Worker path on `stage-1`. Keep API, quota and release controls paired with their Offline callers. |
| [01-supabase-update.sql](code/01/01-supabase-update.sql) | Use the raw SQL in the authorized project’s SQL Editor. Read the header first. Run a read-only script as one block. A comments-only file means there is no database step. Replace owner markers privately. |
| [01-cloudflare.md](code/01/01-cloudflare.md) | Check the configuration and secret decision. Preserve existing values unless a specific change is approved. |

**Database changes require separate review.** [03 foundation](code/03/03-review-only.sql) and [04 accounting diagnostics](code/04/04-review-only.sql) are complete, pinned Worker candidates. Both contain persistent DDL and end in `COMMIT`. Neither is an automatic installation step. Use the read-only inventory files first. Existing objects require an approved delta. Live request grants, the shared meter, approved reserve amounts and retention decisions remain open. The [04 comparison](code/04/04-owner-comparison.sql) and [05 inventory](code/05/05-supabase-update.sql) depend on approved diagnostic functions. See [Supabase row security](https://supabase.com/docs/guides/database/postgres/row-level-security).

**Examples of proposed changes** include the [Worker scheduler](code/09/09-backend-repo.md) and [Cloudflare binding](code/09/09-cloudflare.md), [submission confirmation](code/12/12-offline-repo.md), [connectivity handling](code/19/19-offline-repo.md), [accessible progress](code/20/20-offline-repo.md) and [separate request switch](code/23/23-backend-repo.md). Apply the changes in dependency order. Source excerpts reflect the linked commits. Reconcile newer edits before applying a diff. None of these examples changes running services or marks a row complete.

## Progress

**0 of 24 subtasks closed** · Next up is [01](01-scope-and-ownership.md).

This count tracks completion of the new work instructions. The existing log already records substantial source work across P00–P13. Reuse work already present and link it when it covers the full outcome.

| Step | Plan phase | Needs | State | Decision, blocker or completion link |
| --- | --- | --- | --- | --- |
| [01 · Confirm scope and shared ownership](01-scope-and-ownership.md) | P00 | — | Ready | Refresh heads and identify owners |
| [02 · Align client and Worker contracts](02-contracts.md) | P01 | 01 | Waiting | — |
| [03 · Prepare the private schema and role boundaries](03-private-schema.md) | P02 | 01, 02 | Blocked | Database owner, live definitions and role design |
| [04 · Integrate shared PostgreSQL usage and enforcement](04-shared-meter.md) | P02 · P04 | 03 | Blocked | Shared meter and Classroom owner coordination |
| [05 · Bound recovery space and account retention](05-reserve-retention.md) | P02 · P04 · P10 | 03, 04 | Blocked | Reserve limits, retention policy and account-removal owner |
| [06 · Connect publication and ownership routes](06-authenticated-api.md) | P03 | 02, 03 | Waiting | — |
| [07 · Reconcile object quota and staging](07-object-quota.md) | P04 | 04, 05, 06 | Waiting | — |
| [08 · Pin Backblaze objects and recover ambiguous writes](08-private-storage.md) | P04 · P10 | 06, 07 | Blocked | Private provider capabilities and recovery approval |
| [09 · Register isolated Cloudflare maintenance](09-maintenance.md) | P04 · P10 | 03, 05, 08 | Blocked | Maintenance role, binding and schedule approval |
| [10 · Seal the exact creator runnable](10-prepare-runnable.md) | P05 | 02 | Waiting | — |
| [11 · Align binary asset policy and runtime limits](11-format-parity.md) | P05 · P12 | 02, 10 | Waiting | — |
| [12 · Finish IDE submission and pending drafts](12-ide-submission.md) | P06 | 02, 10, 11 | Waiting | — |
| [13 · Complete My Publications in each category](13-my-publications.md) | P07 | 06, 12 | Waiting | — |
| [14 · Separate Owned Games from installed copies](14-owned-games.md) | P08 | 02, 06 | Waiting | — |
| [15 · Protect managed storage and ordinary backups](15-managed-storage.md) | P09 | 02 | Waiting | — |
| [16 · Resume and cancel without losing receipts](16-resumable-transfers.md) | P10 | 06, 08, 12, 14, 15 | Waiting | — |
| [17 · Commit replacements and retire local generations](17-swap-and-uninstall.md) | P11 | 15, 16 | Waiting | — |
| [18 · Connect all four launch and teardown paths](18-category-launch.md) | P12 | 11, 15, 17 | Waiting | — |
| [19 · Isolate account changes and network recovery](19-workspace-lifecycle.md) | P13 | 12, 13, 14, 16, 18 | Waiting | — |
| [20 · Finish keyboard, narrow-screen and progress states](20-accessible-layout.md) | P13 | 12, 13, 14, 19 | Waiting | — |
| [21 · Update only changed manual instructions](21-manual.md) | P14 | 01–20 | Waiting | — |
| [22 · Resolve native packaging and hosting gaps](22-native-readiness.md) | P15 | 01, 10, 11, 18 | Waiting | — |
| [23 · Sequence database, Worker and client activation](23-release-order.md) | P15 | 01–22 | Blocked | Construction, manual, native readiness and production authorization |
| [24 · Record the actual production outcome](24-release-record.md) | P16 | 23 | Waiting | — |

## How to continue

1. Open the first **Ready** row. Read its dependencies and the linked source history. Refresh the affected branch heads before writing.
2. Change that row to **In progress**. Follow the numbered steps in the file. Paths start at the named repository root. Source links open the named file on its working branch. A `#` after a source path identifies a symbol. Avoid rewriting existing code that already satisfies the instruction.
3. For a missing decision or permission, use **Blocked** and record the exact question, owner and next action. Continue an independent row with satisfied dependencies. For example, after 02, steps 10 and 15 can proceed while database coordination is pending.
4. When the stated outcome is in place, replace the last cell with a dated commit, decision or deployment link and set the row to **Done**. A waiting row becomes **Ready** when its prerequisites are done and any blocker is cleared. A range such as 01–20 includes every row in that interval.
5. In this same edit, count only **Done** rows, update the single count above and link the next ready step. Reopen a row and reduce the count if a dependency changes its outcome. Maintain status here only. The parent log holds project history. Individual guides contain instructions only.

## Repositories and environments

| Target | Where changes belong | Boundary |
| --- | --- | --- |
| Application and this guide | [Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) | IDE, account storage, transfers, players, release policy and changed manual text |
| Backend | [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) | Existing production branch, including [`src/offline-game-marketplace/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/src/offline-game-marketplace), shared integration files, [`sql/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/sql) and [`wrangler.jsonc`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) |
| Supabase / PostgreSQL | Approved migration source in Worker `stage-1` | Confirm the existing Hyperdrive database target first. Review SQL is a candidate. Live roles, policies, metering and migration application require their own authorization. |
| Cloudflare | Worker `stage-1` and its existing deployment configuration | Authenticated requests use the fresh connection. Maintenance requires its own approved uncached binding. Backblaze B2 remains private. |
| Online and reference games | Outside this change | No storefront, checkout, Online application edits, reference-game edits or new branches. |

**Source baseline, 16 December 2026** · [Offline 74e4a3b](https://github.com/georgekarlr/studyverse-offline/commit/74e4a3b4408f22ba04ef0683b30331086668c983) · [Worker 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb). Both are source snapshots. The Offline UI and binary gates and the Worker marketplace, binary and maintenance gates are disabled in this baseline.

## How the pieces fit

```mermaid
flowchart TD
  A["Saved IDE project"] --> B["Prepare and confirm runnable"]
  B --> C["Authenticated Worker"]
  D["Owned Games and My Publications"] --> C
  C --> E["Private PostgreSQL records and quota"]
  C --> F["Private B2 runtime and staging"]
  G["Scheduled cleanup"] --> E
  G --> F
  C --> H["Explicit install or update"]
  H --> I["Local account storage"]
  I --> J["Installed Modules and existing players"]
```

## Scope of these steps

Reuse the current category layout, theme, sandbox and account lifecycle. Keep filenames and storage details out of the application. The creator’s Live Test is an existing publication feature. This series includes no CI or developer testing tasks and leaves existing native delivery controls intact. Optional post-release phases P17–P24 are outside this guide. Step numbers are local to this folder, so step 24 maps to P16.

These documents authorize no database, provider, deployment or switch changes. Apply the release instructions only within an authorized production delivery.
