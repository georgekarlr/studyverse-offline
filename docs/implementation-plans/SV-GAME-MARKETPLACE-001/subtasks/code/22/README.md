# 22 · Resolve native packaging and hosting gaps

[Task steps](../../22-native-readiness.md) · [Complete file instructions](../COMPLETE.md) · [Shared progress](../../README.md#progress)

[Offline instructions](22-offline-repo.md) · [Worker instructions](22-backend-repo.md) · [SQL Editor](22-supabase-update.sql) · [Cloudflare](22-cloudflare.md)

## Generate the files

From the Offline root with both pinned checkouts available, copy this block. For Offline alone, omit the Worker path. Use the desktop entry only for the approved Tauri distribution.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 22 ../studyverse-hyperdrive-worker
```

## Offline · main

Use these complete replacements. The files under `complete/` are stored as text to keep them outside the app build. Copy their contents into the exact target paths below.

- [Copy full src-tauri/build.rs](complete/src-tauri/build.rs.txt)

**Full baseline files for reference**

- [src-tauri/Cargo.toml](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src-tauri/Cargo.toml)
- [src-tauri/src/main.rs](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src-tauri/src/main.rs)
- [src-tauri/tauri.conf.json](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/src-tauri/tauri.conf.json)
- [package.json](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/package.json)
- [vite.config.ts](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/vite.config.ts)
- [scripts/build-offline-shell.mjs](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/scripts/build-offline-shell.mjs)
- [scripts/verify-pwa-build.mjs](https://github.com/georgekarlr/studyverse-offline/blob/4d9285b310b7d61ae5bed91759cec363fd23416f/scripts/verify-pwa-build.mjs)

## Worker · stage-1

No new Worker replacement is supplied in this step. Reuse the existing implementation below.

**Full baseline files for reference**

- [src/db-routing.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/src/db-routing.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/ec446ebff2fd671b78878266b82444cba1b66a1f/wrangler.jsonc)

## Supabase and Cloudflare

No database edit. The SQL file is comments only. [Open the step SQL](22-supabase-update.sql).

[Step configuration](22-cloudflare.md) · [Environment instructions and secrets](../CLOUDFLARE.md)

Return to the [task outcome](../../22-native-readiness.md#finish-this-step) before updating progress.
