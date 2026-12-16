# 20 · Finish keyboard, narrow-screen and progress states

[Task steps](../../20-accessible-layout.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](20-offline-repo.md) · [Worker instructions](20-backend-repo.md) · [SQL Editor](20-supabase-update.sql) · [Cloudflare](20-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path. The full files incorporate 12 and 19 and avoid offering Practice for an unavailable installed game.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 20 ../studyverse-hyperdrive-worker
```

## Offline · main

Use these complete replacements. The files under `complete/` are stored as text to keep them outside the app build. Copy their contents into the exact target paths below.

- [Copy full src/components/ide/GameModuleLibrary.tsx](complete/src/components/ide/GameModuleLibrary.tsx.txt)
- [Copy full src/components/ide/PublicationDialog.tsx](complete/src/components/ide/PublicationDialog.tsx.txt)
- [Copy full src/components/ide/PendingPublicationPanel.tsx](complete/src/components/ide/PendingPublicationPanel.tsx.txt)
- [Copy full src/components/ide/MarketplaceLibraryPanel.tsx](complete/src/components/ide/MarketplaceLibraryPanel.tsx.txt)

**Full baseline files for reference**

- [src/components/ui/TopLayerDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ui/TopLayerDialog.tsx)
- [src/components/ui/ConfirmDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ui/ConfirmDialog.tsx)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/transfer-status.ts)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](20-supabase-update.sql).

[Step configuration](20-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../20-accessible-layout.md#finish-this-step) before updating progress.
