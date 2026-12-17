# Game marketplace progress

[Parent plan](../IMPLEMENTATION_PLAN.md) · [Source history](../PROGRESS.md) · [Full files](code/COMPLETE.md) · [Database](code/DATABASE.md) · [Cloudflare](code/CLOUDFLARE.md)

## Progress

**15 of 24 steps implemented · 9 still open · Marketplace disabled**

Updated 17 December 2026 against [Offline main · 6cd44b8](https://github.com/georgekarlr/studyverse-offline/commit/6cd44b8158bacf71e243537784d6dc409eee2fe0) and [Worker stage-1 · c6655f6](https://github.com/georgekarlr/studyverse-hyperdrive-worker/commit/c6655f69acc3bb9c129f33175188f71571644580). This is a source and configuration inventory. End-user behavior and a marketplace production release have not been established.

**Start with 03.** The private schema and disabled maintenance principal are already present. Do not replay the initial SQL, paste historical patches over the source, or recreate the existing setup. Resolve the remaining access and shared accounting work with the database owners.

## Remaining work

| Step | State | Remaining action |
| --- | --- | --- |
| [03 · Prepare the private schema and role boundaries](03-private-schema.md) | Access blocked | The eight private tables have row security. The maintenance role and its private policies exist. The request role still lacks table access. The database owner must approve the narrow request policies and profile-lock design. Do not rerun setup. |
| [04 · Integrate shared PostgreSQL usage and enforcement](04-shared-meter.md) | Integration open | The diagnostic functions exist. The shared usage, breakdown and enforcement functions still need the games contribution, peer definition updates and a common policy-before-profile lock order. |
| [05 · Bound recovery space and account retention](05-reserve-retention.md) | Decision needed | The SQL exposure function and Worker helper exist. Agree the reserve ceiling, authenticated obligation rules, terminal history retention and account removal behavior before connecting the locked reader. |
| [07 · Reconcile object quota and staging](07-object-quota.md) | Decision needed | Net growth and peak staging calculations are present. Confirm the physical staging limit and provider accounting for current, pending and retained deletion bytes before admitting uploads. |
| [08 · Pin Backblaze objects and recover ambiguous writes](08-private-storage.md) | Provider blocked | Exact-version reads, receipts and ambiguous-operation guards are in source. Obtain the provider capability and recovery decision for version listing, abort and quiescence before enabling transfers. |
| [09 · Register isolated Cloudflare maintenance](09-maintenance.md) | Configuration blocked | The dispatcher and private permissions are present. The dedicated role cannot log in and lacks the approved profile lock. Provision its isolated connection and register the separate ten-minute trigger only after authorization. Preserve the existing QR schedule. |
| [22 · Resolve native packaging and hosting gaps](22-native-readiness.md) | Packaging open | Pages is configured for the Offline web client. The desktop build entry and Tauri CLI declaration are committed. Desktop distribution inputs, including bundle icons, and native delivery remain unresolved. |
| [23 · Sequence database, Worker and client activation](23-release-order.md) | Activation blocked | Accounting, request admission, binary format and maintenance remain independently controlled. Keep the client and Worker switches closed until the applicable access, quota, recovery and delivery requirements above are satisfied. |
| [24 · Record the actual production outcome](24-release-record.md) | Release pending | Record deployed versions and the release outcome after actual delivery. A source commit does not establish production availability. |

## Implemented references

<details>
<summary>Show implementation evidence for the 15 completed source steps</summary>

| Step | Implementation evidence | Files |
| --- | --- | --- |
| [01 · Confirm scope and shared ownership](01-scope-and-ownership.md) | Both source revisions, repository scope and service inventory reconciled. Shared ownership recorded in the coordination register. | [Source](code/01/README.md) |
| [02 · Align client and Worker contracts](02-contracts.md) | Client and Worker use the same account/publication identity, runtime format, revision, byte count and SHA-256. Missing historical format maps to HTML. | [Source](code/02/README.md) |
| [06 · Connect publication and ownership routes](06-authenticated-api.md) | Authenticated metadata, publication and transfer handlers are wired through the Worker dispatcher. Effective access is tracked in 03. | [Source](code/06/README.md) |
| [10 · Seal the exact creator runnable](10-prepare-runnable.md) | Shared preparation rejects protected projects and binds confirmation to the saved runnable. | [Source](code/10/README.md) |
| [11 · Align binary asset policy and runtime limits](11-format-parity.md) | The twelve mirrored validator blobs and prefix source match the pinned policy. Binary exposure remains a separate decision in 23. | [Source](code/11/README.md) |
| [12 · Finish IDE submission and pending drafts](12-ide-submission.md) | The IDE and pending panel preserve uncertain requests, confirm discard and cancellation, and report a publication only with a committed outcome. | [Source](code/12/README.md) |
| [13 · Complete My Publications in each category](13-my-publications.md) | Category listings, connectivity-aware editing, explicit replacement and confirmed deletion are integrated. | [Source](code/13/README.md) |
| [14 · Separate Owned Games from installed copies](14-owned-games.md) | The account cache updates after all pages arrive. Fetch, explicit install, revision comparison and reset consent are separate operations. | [Source](code/14/README.md) |
| [15 · Protect managed storage and ordinary backups](15-managed-storage.md) | The protected namespace and repository guards cover ordinary backup, restore, managed identities and asset references. | [Source](code/15/README.md) |
| [16 · Resume and cancel without losing receipts](16-resumable-transfers.md) | A missing begin response uses the request key. Uploads use acknowledged offsets, downloads use stored offsets and a lost final receipt is reconciled before local commit. | [Source](code/16/README.md) |
| [17 · Commit replacements and retire local generations](17-swap-and-uninstall.md) | Replacement retires the previous generation in the installation transaction. Cleanup handles saves and retired checkpoints while retaining global settings and study history. | [Source](code/17/README.md) |
| [18 · Connect all four launch and teardown paths](18-category-launch.md) | Standard and Session use the Practice path. Adventure and Independent use their existing players. All four resolve managed generations and use scoped teardown. | [Source](code/18/README.md) |
| [19 · Isolate account changes and network recovery](19-workspace-lifecycle.md) | Workspace changes invalidate dialogs and requests. Confirmations recheck network requirements and local uninstall stays available offline. | [Source](code/19/README.md) |
| [20 · Finish keyboard, narrow-screen and progress states](20-accessible-layout.md) | Library controls, named cards, narrow dialogs and a shared progress component cover uploads, resumes and downloads. Finalizing remains separate from completion. | [Source](code/20/README.md) |
| [21 · Update only changed manual instructions](21-manual.md) | Manual sections 5 and 8 preserve local import help. Marketplace instructions follow feature availability. | [Source](code/21/README.md) |

</details>

## Updating this tracker

Keep only unfinished outcomes in the remaining-work table. Move a row to the references section when its outcome exists, link its evidence and update the count here. Retain the numbered pages as reference material. Source presence, authorization and actual delivery are separate facts.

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
