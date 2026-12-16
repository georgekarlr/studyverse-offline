# 24 · Record the actual production outcome

[Task steps](../../24-release-record.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](24-offline-repo.md) · [Worker instructions](24-backend-repo.md) · [SQL Editor](24-supabase-update.sql) · [Cloudflare](24-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path. This task records real delivery evidence. Both source files describe switches only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 24 ../studyverse-hyperdrive-worker
```

## Offline · main

No new Offline replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src/marketplace/releasePolicy.ts)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/offline-game-marketplace/release-policy.ts)

## Supabase and Cloudflare

Use the read-only SQL file only when its stated prerequisites are present. [Open the step SQL](24-supabase-update.sql).

[Step configuration](24-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Use the [Offline release entry](24-offline-repo.md) and [Worker record](24-cloudflare.md) in the parent history. A source commit alone cannot close delivery.
