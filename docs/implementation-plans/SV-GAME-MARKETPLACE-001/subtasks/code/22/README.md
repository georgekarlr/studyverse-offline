# 22 · Desktop signing and delivery

The five desktop icons and Tauri bundle settings are included. No icon generation is needed for a normal build. Web delivery is independent of desktop signing.

1. Confirm the target operating systems, who signs each build and where users receive it.
2. On a build host with the native dependencies, run `npm run tauri -- info` and resolve any missing prerequisites. Run `npm run tauri -- build` for the target platform.
3. Verify the installed app icon and launch, then record the signed version and distribution channel in [24](../24/README.md) after delivery. Record deferred targets separately.

### Replacing the artwork

Only when the source artwork changes, generate a fresh set in a temporary directory.

```sh
npm run tauri -- icon public/pwa-512x512.png --output build/desktop-icons
```

Copy only the five files named in `bundle.icon` from that directory into `src-tauri/icons`. Preserve the existing window, web output and security settings.

**Next** — [23 · release in order](../23/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../22-native-readiness.md) · [Original SQL reference](22-supabase-update.sql) · [Configuration notes](22-cloudflare.md)

### Offline sources

- [src-tauri/Cargo.toml](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/Cargo.toml)
- [src-tauri/src/main.rs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/src/main.rs)
- [src-tauri/tauri.conf.json](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/tauri.conf.json)
- [package.json](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/package.json)
- [vite.config.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/vite.config.ts)
- [scripts/build-offline-shell.mjs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/scripts/build-offline-shell.mjs)
- [scripts/verify-pwa-build.mjs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/scripts/verify-pwa-build.mjs)
- [src-tauri/build.rs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/build.rs)

[Application notes](22-offline-repo.md)

### Backend sources

- [src/db-routing.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/db-routing.ts)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)

[Backend notes](22-backend-repo.md)

</details>
