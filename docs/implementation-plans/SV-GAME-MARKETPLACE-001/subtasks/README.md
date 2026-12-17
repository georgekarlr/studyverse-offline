# Game marketplace progress

[Parent plan](../IMPLEMENTATION_PLAN.md) · [Source history](../PROGRESS.md) · [Full files](code/COMPLETE.md) · [Database](code/DATABASE.md) · [Cloudflare](code/CLOUDFLARE.md)

## Progress

**23 of 24 steps delivered for the web release. Desktop packaging is open.**

[Production record · 17 December 2026](../PROGRESS.md#game-asset-package-production) · [Open StudyVerse Offline](https://offline-studyverse.ceintelly.com)

Members can publish free HTML games and games with packaged assets. They can install titles they own. A public storefront and desktop distribution remain separate. The earlier setup scripts are historical references. Do not rerun database grants or recreate either connection.

## Remaining work

### 22 Desktop packaging

[Confirm desktop signing and delivery](code/22/README.md). The five bundle icons are included.

**Complete when** every agreed target has its packaging inputs and delivery path ready for 23. [Detailed guide](22-native-readiness.md)

## Implemented references

Steps 23 and 24 cover the web target. Record signed desktop delivery separately when available.

| Step | Action | What is already implemented | Files |
| --- | --- | --- | --- |
| [01 · Confirm scope and shared ownership](01-scope-and-ownership.md) | **No action needed** | Both source revisions, repository scope and service inventory reconciled. Shared ownership recorded in the coordination register. | [Source](code/01/README.md) |
| [02 · Align client and Worker contracts](02-contracts.md) | **No action needed** | Client and Worker use the same account/publication identity, runtime format, revision, byte count and SHA-256. Missing historical format maps to HTML. | [Source](code/02/README.md) |
| [03 · Database access](code/03/README.md) | **No action needed** | Isolated request login, account policies and shared profile protection. | [Delivery](../PROGRESS.md#html-marketplace-production) |
| [04 · Database quota](code/04/README.md) | **No action needed** | Shared usage includes game metadata and the reserve for recovery. | [Delivery](../PROGRESS.md#html-marketplace-production) |
| [05 · Transfer limits and retention](code/05/README.md) | **No action needed** | Admission enforces account limits. Receipts are retained and game references protect profiles. | [Delivery](../PROGRESS.md#html-marketplace-production) |
| [06 · Connect publication and ownership routes](06-authenticated-api.md) | **No action needed** | Authenticated metadata, publication and transfer handlers are wired through the Worker dispatcher. Effective access is tracked in 03. | [Source](code/06/README.md) |
| [07 · Object storage](code/07/README.md) | **No action needed** | Inventory and quota include current games, pending growth and retained deletions. | [Delivery](../PROGRESS.md#html-marketplace-production) |
| [08 · Storage recovery](code/08/README.md) | **No action needed** | The owner confirmed private object version and multipart capabilities. Uncertain writes stay locked for operator review. | [Delivery](../PROGRESS.md#html-marketplace-production) |
| [09 · Maintenance](code/09/README.md) | **No action needed** | Dedicated cleanup connection and ten-minute schedule alongside the five-minute payment job. | [Delivery](../PROGRESS.md#html-marketplace-production) |
| [10 · Seal the exact creator runnable](10-prepare-runnable.md) | **No action needed** | Shared preparation rejects protected projects and binds confirmation to the saved runnable. | [Source](code/10/README.md) |
| [11 · Align binary asset policy and runtime limits](11-format-parity.md) | **No action needed** | The twelve mirrored validator blobs and prefix source match the pinned policy. Both formats are enabled for the web release. | [Source](code/11/README.md) |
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
| [23 · Web activation](code/23/README.md) | **No action needed** | Enabled HTML first, then deployed asset package support to the Worker and client in that order. | [Delivery](../PROGRESS.md#game-asset-package-production) |
| [24 · Web release record](code/24/README.md) | **No action needed** | Database, Worker, schedules, Pages and deferred targets recorded. | [Delivery](../PROGRESS.md#game-asset-package-production) |

## Updating this tracker

When a step meets its completion condition, move its row to **Implemented references**, label it **No action needed**, and link the evidence. Remove its open instructions from this README and update the single count at the top. Keep the numbered guide for reference. If a step is blocked, leave it open with the missing decision and responsible owner.

## Repositories and environments

| Target | Where changes belong | Boundary |
| --- | --- | --- |
| Application and this guide | [Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) | IDE, account storage, transfers, players, release policy and changed manual text |
| Backend | [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) | Current production checkout, including [`src/offline-game-marketplace/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/src/offline-game-marketplace), shared integration files, [`sql/`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1/sql) and [`wrangler.jsonc`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) |
| Supabase / PostgreSQL | Supabase migration history | The production migration history records the active policies, retention and accounting changes. |
| Cloudflare | Worker `stage-1` and its existing deployment configuration | The general connection checks membership. Separate uncached connections handle game requests and maintenance. Backblaze B2 remains private. |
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
