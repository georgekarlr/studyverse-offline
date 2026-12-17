# Game marketplace progress

[Parent plan](../IMPLEMENTATION_PLAN.md) · [Source history](../PROGRESS.md) · [Full files](code/COMPLETE.md) · [Database](code/DATABASE.md) · [Cloudflare](code/CLOUDFLARE.md)

## Progress

**15 of 24 steps implemented · 9 still open · Offline marketplace UI enabled · Online access and binary packages pending**

[17 December 2026 · Client delivery and outstanding work](../PROGRESS.md#offline-client-delivery). Cloudflare Pages deployed [Offline 3934d66](https://github.com/georgekarlr/studyverse-offline/commit/3934d66695738ed18b0fe5eb8dd5edb8c1758b6e). [Worker stage-1 · c6655f6](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/c6655f69acc3bb9c129f33175188f71571644580) was reviewed separately. Online publishing and installation remain pending.

**[Open 01 for the two-project IDE setup](code/01/README.md)** or **[start with 03 in Supabase](code/03/README.md)**. Follow the [numbered folder instructions in dependency order](code/README.md). Keep both existing production connections. [22](#22-desktop-packaging) can proceed independently. If your task appears under [Implemented references](#implemented-references), **no action is needed**. Those pages document code that is already in place.

**Do not repeat the initial setup.** The eight private tables, diagnostic functions, quota calculations, maintenance role and its private policies already exist. Do not rerun the original migrations or paste earlier patches over the committed code.

## Remaining work

### 03 Database access

[Open 03 and review the missing database access](code/03/README.md). The [03A profile guard and policies](../PROGRESS.md#direct-production-and-database-policies) are live. Confirm backend-only login custody before the 03B grants. Maintenance remains disabled.

**Complete when** both the profile guard and approved request grants are recorded on the target database. [Detailed guide](03-private-schema.md)

### 05 Recovery space and retention

[Open 05 and collect the storage limits](code/05/README.md).

**Complete when** the approved limits and retention rules are enforced by the write and account-removal paths. [Detailed guide](05-reserve-retention.md)

### 08 Private storage recovery

[Open 08 and confirm storage recovery](code/08/README.md).

**Complete when** the provider owner records supported operations and an approved recovery procedure for uncertain writes. [Detailed guide](08-private-storage.md)

### 04 Shared database quota

[Open 04 and apply the shared quota migration](code/04/README.md).

**Complete when** the approved migration and Worker change use the same calculation and lock order, and dependent products have coordinated their definition updates. [Detailed guide](04-shared-meter.md)

### 07 Temporary object storage

[Open 07 and prepare the backend code](code/07/README.md).

**Complete when** the approved limits govern admission and commit, and both totals and inventory use the same charges. [Detailed guide](07-object-quota.md)

### 09 Scheduled maintenance

[Open 09 and connect scheduled cleanup](code/09/README.md).

**Complete when** the isolated connection is provisioned and the binding and schedule changes are approved for deployment. Record the effective registration in 24. [Detailed guide](09-maintenance.md)

### 22 Desktop packaging

[Confirm desktop signing and delivery](code/22/README.md). The five bundle icons are included.

**Complete when** every agreed target has its packaging inputs and delivery path ready for 23. [Detailed guide](22-native-readiness.md)

### 23 Production activation

[Finish online activation](code/23/README.md). The Offline client exposes the library tabs and local preparation. The reviewed Worker still declines online requests. A first submission checks access before locking its details.

**Complete when** the release owner has actual deployment results for the database, Worker and agreed client targets. Record any partial delivery as open. [Detailed guide](23-release-order.md)

### 24 Release record

The [client release is recorded](../PROGRESS.md#offline-client-delivery). [Use 24](code/24/README.md) for subsequent Worker and desktop outcomes.

**Complete when** every agreed target has a recorded delivery outcome and any unresolved work has an owner. [Detailed guide](24-release-record.md)

## Where to work

Start in the [Offline IDE](code/01/README.md) with the backend project already open. No source export or branch change is needed. Database and Cloudflare steps are separated from local edits in each folder.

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
| Backend | [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) | Current production checkout, including [`src/offline-game-marketplace/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/src/offline-game-marketplace), shared integration files, [`sql/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/sql) and [`wrangler.jsonc`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) |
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
