# 19 · Isolate account changes and network recovery

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 18](18-category-launch.md) · [Next · 20](20-accessible-layout.md)

**Parent phase** P13 &nbsp; · &nbsp; **Depends on** [12](12-ide-submission.md), [13](13-my-publications.md), [14](14-owned-games.md), [16](16-resumable-transfers.md), [18](18-category-launch.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/19/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/19/19-offline-repo.md) · [Backend](code/19/19-backend-repo.md) · [Supabase · no SQL](code/19/19-supabase-update.sql) · [Cloudflare](code/19/19-cloudflare.md)

## What changes

An account switch, category change or return to an earlier account can make a previously opened confirmation unsafe.

## Implementation reference

1. **Offline** — In [`src/auth/AuthProvider.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/auth/AuthProvider.tsx), [`src/persistence/accountWorkspace.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/persistence/accountWorkspace.ts) and [`src/runtime/lifecycleCoordinator.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/runtime/lifecycleCoordinator.ts) trace sign-out, expiry, reconnect and workspace replacement into [`src/marketplace/workspaceUi.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/workspaceUi.ts). Keep one lifecycle source and a monotonically changing workspace key.

2. In [`src/components/views/GameModulesIdeView.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/views/GameModulesIdeView.tsx) and [`src/components/ide/GameModuleLibrary.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/GameModuleLibrary.tsx) scope selections, dialogs and change callbacks to the captured repository, account, category and project. Close obsolete overlays and abort outstanding operations on transition.

3. In [`src/components/ide/MarketplaceLibraryPanel.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/MarketplaceLibraryPanel.tsx) distinguish network-required confirmations from local uninstall. Recheck connectivity, ownership, generation and busy state at confirmation. Disable metadata saving on disconnect in [`MarketplaceMetadataDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/MarketplaceMetadataDialog.tsx) while retaining the form.

4. In [`PublicationDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/PublicationDialog.tsx) and [`PendingPublicationPanel.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/PendingPublicationPanel.tsx) retain local preparation, preview and discard offline. Require connectivity for publish, resume and remote cancellation. Reconcile ambiguous operations on return before accepting another mutation.

5. **Worker** — Keep authenticated authorization decisive even if the browser reports connectivity. **Supabase and Cloudflare** require no new session, cache or route.

## Current outcome

Workspace changes invalidate dialogs and requests. Confirmations recheck network requirements and local uninstall stays available offline.

[Return to the shared tracker](README.md#progress).
