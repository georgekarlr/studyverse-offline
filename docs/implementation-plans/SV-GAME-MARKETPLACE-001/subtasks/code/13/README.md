# 13 · Complete My Publications in each category

[Task steps](../../13-my-publications.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](13-offline-repo.md) · [Worker instructions](13-backend-repo.md) · [SQL Editor](13-supabase-update.sql) · [Cloudflare](13-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 13 ../studyverse-hyperdrive-worker
```

## Offline · main

Use these complete replacements. The files under `complete/` are stored as text to keep them outside the app build. Copy their contents into the exact target paths below.

- [Copy full src/components/ide/MarketplaceMetadataDialog.tsx](complete/src/components/ide/MarketplaceMetadataDialog.tsx.txt)

**Full baseline files for reference**

- [src/marketplace/management.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/management.ts)
- [src/marketplace/publicationDetails.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/publicationDetails.ts)
- [src/components/ide/MarketplaceLibraryPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/components/ide/MarketplaceLibraryPanel.tsx)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/publication-writes.ts)

## Supabase and Cloudflare

Use the read-only SQL file only when its stated prerequisites are present. [Open the step SQL](13-supabase-update.sql).

[Step configuration](13-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../13-my-publications.md#finish-this-step) before updating progress.
