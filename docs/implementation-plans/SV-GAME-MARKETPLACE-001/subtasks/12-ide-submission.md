# 12 · Finish IDE submission and pending drafts

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 11](11-format-parity.md) · [Next · 13](13-my-publications.md)

**Parent phase** P06 &nbsp; · &nbsp; **Depends on** [02](02-contracts.md), [10](10-prepare-runnable.md), [11](11-format-parity.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/12/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/12/12-offline-repo.md) · [Backend](code/12/12-backend-repo.md) · [Supabase · no SQL](code/12/12-supabase-update.sql) · [Cloudflare](code/12/12-cloudflare.md)

## What changes

A submission can outlive its editor or lose a response. Distinguish local preparation, confirmed content, an active request and a committed publication.

## Implementation reference

1. **Offline** — Connect [`src/components/ide/EditorPublicationAction.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/EditorPublicationAction.tsx) and [`PublicationDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/PublicationDialog.tsx) to the saved, editable project only. Require title, description, tags, YouTube gameplay URL even for Only me, visibility, pricing, version label and release notes. No image upload. Keep unsupported paid actions unavailable.

2. In [`src/marketplace/publicationDrafts.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/publicationDrafts.ts) persist the request key and immutable destination before the first network call. Freeze submitted fields. Scope resume, cancel and discard to the current account, project and generation.

3. In [`PublicationDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/PublicationDialog.tsx) replace the browser cancellation prompt with the existing [`src/components/ui/ConfirmDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ui/ConfirmDialog.tsx) pattern. Confirm clearing prepared bytes separately. Make clear which action needs connectivity and which keeps the editable project.

4. In [`src/components/ide/PendingPublicationPanel.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/PendingPublicationPanel.tsx) guard the resume callback `onChanged` with `result.outcome`. Distinguish a saved draft from committed content and reconcile a lost cancellation reply before removing a pending row.

5. **Worker** — Reuse [`src/offline-game-marketplace/request-reconciliation.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/request-reconciliation.ts) and the publication routes from 06. **Supabase and Cloudflare** have no additional setup.

## Current outcome

The IDE and pending panel preserve uncertain requests, confirm discard and cancellation, and report a publication only with a committed outcome.

[Return to the shared tracker](README.md#progress).
