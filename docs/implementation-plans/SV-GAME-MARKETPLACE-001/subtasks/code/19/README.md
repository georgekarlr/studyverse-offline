# 19 · Isolate account changes and network recovery

[Task steps](../../19-workspace-lifecycle.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](19-offline-repo.md) · [Worker instructions](19-backend-repo.md) · [SQL Editor](19-supabase-update.sql) · [Cloudflare](19-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 19 ../studyverse-hyperdrive-worker
```

## Offline · main

Use these complete replacements. The files under `complete/` are stored as text to keep them outside the app build. Copy their contents into the exact target paths below.

- [Copy full src/components/ide/MarketplaceLibraryPanel.tsx](complete/src/components/ide/MarketplaceLibraryPanel.tsx.txt)

**Full baseline files for reference**

- [src/marketplace/workspaceUi.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/workspaceUi.ts)
- [src/auth/AuthProvider.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/auth/AuthProvider.tsx)
- [src/persistence/accountWorkspace.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/persistence/accountWorkspace.ts)
- [src/runtime/lifecycleCoordinator.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/runtime/lifecycleCoordinator.ts)
- [src/components/views/GameModulesIdeView.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/views/GameModulesIdeView.tsx)
- [src/components/ide/GameModuleLibrary.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ide/GameModuleLibrary.tsx)
- [src/components/ide/MarketplaceMetadataDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ide/MarketplaceMetadataDialog.tsx)
- [src/components/ide/PublicationDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ide/PublicationDialog.tsx)
- [src/components/ide/PendingPublicationPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ide/PendingPublicationPanel.tsx)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/index.ts)
- [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/transfer-status.ts)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](19-supabase-update.sql).

[Step configuration](19-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../19-workspace-lifecycle.md#finish-this-step) before updating progress.
