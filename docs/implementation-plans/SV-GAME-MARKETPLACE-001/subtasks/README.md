# Game marketplace progress

[Parent plan](../IMPLEMENTATION_PLAN.md) · [Source history](../PROGRESS.md) · [Full files](code/COMPLETE.md) · [Database](code/DATABASE.md) · [Cloudflare](code/CLOUDFLARE.md)

## Progress

**15 of 24 steps implemented · 9 still open · Marketplace disabled**

Updated 17 December 2026 against [Offline main · 6cd44b8](https://github.com/georgekarlr/studyverse-offline/commit/6cd44b8158bacf71e243537784d6dc409eee2fe0) and [Worker stage-1 · c6655f6](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/c6655f69acc3bb9c129f33175188f71571644580). This is a source and configuration inventory. End-user behavior and a marketplace production release have not been established.

**[Open the remaining actions and copy-paste code](code/README.md).** Start with [03](#03-database-access) for the backend. [22](#22-desktop-packaging) can proceed independently. If your task appears under [Implemented references](#implemented-references), **no action is needed**. Those pages document code that is already in place.

**Do not repeat the initial setup.** The eight private tables, diagnostic functions, quota calculations, maintenance role and its private policies already exist. Do not rerun the original migrations or paste earlier patches over the committed code.

## Remaining work

| Step | Who acts next | What to do |
| --- | --- | --- |
| [03](#03-database-access) | Database owner and Worker developer | Approve restricted access and the profile lock. |
| [04](#04-shared-database-quota) | Shared quota owners and Worker developer | Include game records in shared storage limits. |
| [05](#05-recovery-space-and-retention) | Storage and account owners | Set recovery limits and decide which records must be retained. |
| [07](#07-temporary-object-storage) | Storage owner and Worker developer | Set the temporary storage budget and reconcile object charges. |
| [08](#08-private-storage-recovery) | Backblaze and Worker owners | Confirm provider operations and document safe recovery. |
| [09](#09-scheduled-maintenance) | Database and Cloudflare owners | Configure the restricted connection and maintenance schedule. |
| [22](#22-desktop-packaging) | Desktop release owner | Supply missing packaging inputs and identify delivery targets. |
| [23](#23-production-activation) | Release owner | Keep the marketplace disabled until prerequisites are met. |
| [24](#24-release-record) | Release owner | Record actual delivery after 23. |

### 03 Database access

**Already done — no action needed** for table creation, row security, the maintenance role or its existing private policies.

1. Compare the [request policies](code/06/06-supabase-update.sql) with the [Worker transaction code](code/03/README.md). List the missing operations for the authenticated request role separately from the [maintenance permissions](code/09/09-supabase-update.sql).
2. Have the database owner approve the minimum column grants, account-scoped policies and how each transaction locks the correct profile. Keep browser roles out of the private schema.
3. Prepare only the missing grants and policies in an additive Worker migration. Record the approved migration for 23. Leave the maintenance login disabled until 09.

**Complete when** the database owner has approved the request and maintenance access boundaries and the migration is ready for release. [Detailed guide](03-private-schema.md)

### 04 Shared database quota

**Already done — no action needed** for the existing diagnostic functions.

1. After 03, compare the [shared definitions](code/04/04-supabase-update.sql) with the [owner comparison](code/04/04-owner-comparison.sql). Keep the owner identifier private. Resolve any changed definitions with the other products that depend on them.
2. Add the game record bytes once to the shared total and the games category. Charge creator records to creators and request records to requesters. Count runtime files separately in 07.
3. Update the database enforcement and [Worker transaction code](code/04/README.md) together. Lock the quota policy before the account profile and enforce growth under that same lock.

**Complete when** the approved migration and Worker change use the same calculation and lock order, and dependent products have coordinated their definition updates. [Detailed guide](04-shared-meter.md)

### 05 Recovery space and retention

**Already done — no action needed** for the SQL exposure calculation or the Worker quota helper.

1. After 04, use the [owner inventory](code/05/05-supabase-update.sql) to estimate the space required for outstanding receipts, cancellation records and cleanup.
2. Record the approved reserve ceiling in bytes, eligible operations, retention periods and handling of account deletion. Keep request keys protected while a request can still be replayed.
3. Connect the [quota helper](code/05/05-backend-repo.md) to trusted measurements taken inside the locked transaction. Allow recovery space only for an existing obligation. Defer account removal while cleanup or cross-account references remain.

**Complete when** the approved limits and retention rules are enforced by the write and account-removal paths. [Detailed guide](05-reserve-retention.md)

### 07 Temporary object storage

**Already done — no action needed** for the net-growth and peak-staging calculations.

1. After 05, agree on the temporary byte limit, concurrent upload limit and expiry policy with the storage owner.
2. Align [account totals and inventory](code/07/README.md). For example, replacing 20 MiB with 25 MiB reserves 5 MiB of permanent growth and requires space for the 25 MiB incoming object.
3. Keep deleted objects charged until cleanup is confirmed. Keep replacement staging separate and count retained objects even when new requests are paused.

**Complete when** the approved limits govern admission and commit, and both totals and inventory use the same charges. [Detailed guide](07-object-quota.md)

### 08 Private storage recovery

**Already done — no action needed** for the version-pinned adapter, operation records or existing B2 credentials. Leave shared secrets unchanged.

1. After 07, have the provider owner confirm exact-version reads, multipart listing, abort and deletion permissions for the private bucket.
2. In the [Worker recovery procedure](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/docs/offline-game-marketplace-operations.md), identify who handles a lost response and what evidence shows that the original operation has stopped.
3. Reconcile the exact object version and saved receipt before retrying a write or releasing a guard. Keep unsupported operations disabled.

**Complete when** the provider owner records supported operations and an approved recovery procedure for uncertain writes. [Detailed guide](08-private-storage.md)

### 09 Scheduled maintenance

**Already done — no action needed** for the Worker dispatcher, private table permissions or the existing five-minute QR schedule.

1. After 03, 05 and 08, have the database owner finish the approved profile lock and confirm role isolation before enabling the restricted login.
2. Create a dedicated, uncached Hyperdrive connection to the approved primary. Use the [binding and schedule command](code/README.md#6-connect-maintenance-09) with its real ID to prepare `MARKETPLACE_MAINTENANCE_HYPERDRIVE`. Keep credentials outside Git.
3. The same command prepares the separate `*/10 * * * *` trigger in the Worker configuration. Preserve `*/5 * * * *` for QR expiry. Register the new schedule once during the authorized release in 23.

**Complete when** the isolated connection is provisioned and the binding and schedule changes are approved for deployment. Record the effective registration in 24. [Detailed guide](09-maintenance.md)

### 22 Desktop packaging

**Already done — no action needed** for the existing Pages project, desktop build entry or Tauri CLI declaration.

1. Confirm which desktop targets are included. This can proceed while the database work is pending.
2. Review the [desktop files](code/22/README.md). Supply the required bundle icons and any missing platform inputs. Keep the web output pointed at `dist`.
3. Record the distribution channel and responsible release owner for each target. Document any target the owner explicitly defers.

**Complete when** every agreed target has its packaging inputs and delivery path ready for 23. [Detailed guide](22-native-readiness.md)

### 23 Production activation

**Already done — no action needed** for creating the separate release switches. **Leave them closed for now.**

1. Wait for the earlier steps and production authorization. Apply only the outstanding approved database changes in dependency order. Keep the [existing installation](code/DATABASE.md) intact.
2. Deploy the compatible Worker on `stage-1` with the approved connections and schedule. Make accounting and recovery available before accepting new requests.
3. Coordinate the approved binary format settings on both sides. Release Offline from `main` and expose the marketplace UI last. If delivery stops, pause new requests while preserving accounting, recovery and saved data.

**Complete when** the release owner has actual deployment results for the database, Worker and agreed client targets. Record any partial delivery as open. [Detailed guide](23-release-order.md)

### 24 Release record

**No action needed yet.** This step stays open until 23 has an actual delivery outcome.

1. Use the [release record fields](code/24/24-cloudflare.md) to capture the deployment time and time zone, migration references, Worker version, registered schedules, switch states and client build identifiers.
2. Add the outcome and any limitations to the [source history](../PROGRESS.md). Link the entry here. Keep credentials, private keys and account identifiers out of the record.

**Complete when** every agreed target has a recorded delivery outcome and any unresolved work has an owner. [Detailed guide](24-release-record.md)

## Implemented references

These 15 steps are complete in source. **No action needed** unless a later change reopens a specific issue. Deployment and activation are tracked separately in 23 and 24.

| Step | Action | What is already implemented | Files |
| --- | --- | --- | --- |
| [01 · Confirm scope and shared ownership](01-scope-and-ownership.md) | **No action needed** | Both source revisions, repository scope and service inventory reconciled. Shared ownership recorded in the coordination register. | [Source](code/01/README.md) |
| [02 · Align client and Worker contracts](02-contracts.md) | **No action needed** | Client and Worker use the same account/publication identity, runtime format, revision, byte count and SHA-256. Missing historical format maps to HTML. | [Source](code/02/README.md) |
| [06 · Connect publication and ownership routes](06-authenticated-api.md) | **No action needed** | Authenticated metadata, publication and transfer handlers are wired through the Worker dispatcher. Effective access is tracked in 03. | [Source](code/06/README.md) |
| [10 · Seal the exact creator runnable](10-prepare-runnable.md) | **No action needed** | Shared preparation rejects protected projects and binds confirmation to the saved runnable. | [Source](code/10/README.md) |
| [11 · Align binary asset policy and runtime limits](11-format-parity.md) | **No action needed** | The twelve mirrored validator blobs and prefix source match the pinned policy. Binary exposure remains a separate decision in 23. | [Source](code/11/README.md) |
| [12 · Finish IDE submission and pending drafts](12-ide-submission.md) | **No action needed** | The IDE and pending panel preserve uncertain requests, confirm discard and cancellation, and report a publication only with a committed outcome. | [Source](code/12/README.md) |
| [13 · Complete My Publications in each category](13-my-publications.md) | **No action needed** | Category listings, connectivity-aware editing, explicit replacement and confirmed deletion are integrated. | [Source](code/13/README.md) |
| [14 · Separate Owned Games from installed copies](14-owned-games.md) | **No action needed** | The account cache updates after all pages arrive. Fetch, explicit install, revision comparison and reset consent are separate operations. | [Source](code/14/README.md) |
| [15 · Protect managed storage and ordinary backups](15-managed-storage.md) | **No action needed** | The protected namespace and repository guards cover ordinary backup, restore, managed identities and asset references. | [Source](code/15/README.md) |
| [16 · Resume and cancel without losing receipts](16-resumable-transfers.md) | **No action needed** | A missing begin response uses the request key. Uploads use acknowledged offsets, downloads use stored offsets and a lost final receipt is reconciled before local commit. | [Source](code/16/README.md) |
| [17 · Commit replacements and retire local generations](17-swap-and-uninstall.md) | **No action needed** | Replacement retires the previous generation in the installation transaction. Cleanup handles saves and retired checkpoints while retaining global settings and study history. | [Source](code/17/README.md) |
| [18 · Connect all four launch and teardown paths](18-category-launch.md) | **No action needed** | Standard and Session use the Practice path. Adventure and Independent use their existing players. All four resolve managed generations and use scoped teardown. | [Source](code/18/README.md) |
| [19 · Isolate account changes and network recovery](19-workspace-lifecycle.md) | **No action needed** | Workspace changes invalidate dialogs and requests. Confirmations recheck network requirements and local uninstall stays available offline. | [Source](code/19/README.md) |
| [20 · Finish keyboard, narrow-screen and progress states](20-accessible-layout.md) | **No action needed** | Library controls, named cards, narrow dialogs and a shared progress component cover uploads, resumes and downloads. Finalizing remains separate from completion. | [Source](code/20/README.md) |
| [21 · Update only changed manual instructions](21-manual.md) | **No action needed** | Manual sections 5 and 8 preserve local import help. Marketplace instructions follow feature availability. | [Source](code/21/README.md) |

## Updating this tracker

When a step meets its completion condition, move its row to **Implemented references**, label it **No action needed**, and link the evidence. Remove its open instructions from this README and update the single count at the top. Keep the numbered guide for reference. If a step is blocked, leave it open with the missing decision and responsible owner.

## Repositories and environments

| Target | Where changes belong | Boundary |
| --- | --- | --- |
| Application and this guide | [Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) | IDE, account storage, transfers, players, release policy and changed manual text |
| Backend | [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) | Existing production branch, including [`src/offline-game-marketplace/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/src/offline-game-marketplace), shared integration files, [`sql/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/sql) and [`wrangler.jsonc`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) |
| Supabase / PostgreSQL | Approved migration source in Worker `stage-1` | Existing schema and diagnostics are recorded. Apply only approved changes to outstanding permissions and shared accounting. |
| Cloudflare | Worker `stage-1` and its existing deployment configuration | Authenticated requests use the fresh connection. Maintenance requires its own approved uncached binding. Backblaze B2 remains private. |
| Online and reference games | Outside this change | No storefront, checkout, Online application edits, reference-game edits or new branches. |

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
