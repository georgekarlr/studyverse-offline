# 22 · Resolve native packaging and hosting gaps

[Guide](../../22-native-readiness.md) · [Shared tracker](../../README.md#progress) · [Export instructions](../COMPLETE.md)

Pages is configured for the Offline web client. The desktop build entry and Tauri CLI declaration are committed. Desktop distribution inputs, including bundle icons, and native delivery remain unresolved.

## Complete source

These links open the full committed files. To export this step locally from the Offline checkout, use the command below. Omit the final argument for Offline only.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 22 ../studyverse-hyperdrive-worker
```

## Offline · main

- [src-tauri/Cargo.toml](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/Cargo.toml)
- [src-tauri/src/main.rs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/src/main.rs)
- [src-tauri/tauri.conf.json](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/tauri.conf.json)
- [package.json](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/package.json)
- [vite.config.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/vite.config.ts)
- [scripts/build-offline-shell.mjs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/scripts/build-offline-shell.mjs)
- [scripts/verify-pwa-build.mjs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/scripts/verify-pwa-build.mjs)
- [src-tauri/build.rs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/build.rs)

[Application notes](22-offline-repo.md)

## Worker · stage-1

- [src/db-routing.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/db-routing.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)

[Backend notes](22-backend-repo.md)

## Supabase and Cloudflare

[SQL reference](22-supabase-update.sql) · [Step configuration](22-cloudflare.md) · [Environment settings](../CLOUDFLARE.md)

Only change service settings identified in the [remaining work](../../README.md#progress).
