# 12 · Finish IDE submission and pending drafts

[Task steps](../../12-ide-submission.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](12-offline-repo.md) · [Worker instructions](12-backend-repo.md) · [SQL Editor](12-supabase-update.sql) · [Cloudflare](12-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 12 ../studyverse-hyperdrive-worker
```

## Offline · main

Use these complete replacements. The files under `complete/` are stored as text to keep them outside the app build. Copy their contents into the exact target paths below.

- [Copy full src/components/ide/PendingPublicationPanel.tsx](complete/src/components/ide/PendingPublicationPanel.tsx.txt)
- [Copy full src/components/ide/PublicationDialog.tsx](complete/src/components/ide/PublicationDialog.tsx.txt)

**Full baseline files for reference**

- [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/publicationDrafts.ts)
- [src/components/ide/EditorPublicationAction.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ide/EditorPublicationAction.tsx)
- [src/components/ui/ConfirmDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ui/ConfirmDialog.tsx)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/request-reconciliation.ts)
- [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/metadata.ts)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](12-supabase-update.sql).

[Step configuration](12-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../12-ide-submission.md#finish-this-step) before updating progress.
