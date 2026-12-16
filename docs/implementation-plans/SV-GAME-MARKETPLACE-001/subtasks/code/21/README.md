# 21 · Update only changed manual instructions

[Task steps](../../21-manual.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](21-offline-repo.md) · [Worker instructions](21-backend-repo.md) · [SQL Editor](21-supabase-update.sql) · [Cloudflare](21-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 21 ../studyverse-hyperdrive-worker
```

## Offline · main

Use these complete replacements. The files under `complete/` are stored as text to keep them outside the app build. Copy their contents into the exact target paths below.

- [Copy full src/components/views/ManualView.tsx](complete/src/components/views/ManualView.tsx.txt)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/metadata.ts)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](21-supabase-update.sql).

[Step configuration](21-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../21-manual.md#finish-this-step) before updating progress.
