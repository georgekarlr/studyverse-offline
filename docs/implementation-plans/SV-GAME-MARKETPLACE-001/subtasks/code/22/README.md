# 22 · Prepare the desktop icons in Offline

**Local work you can do now.** This step is independent of the database. It only affects desktop packaging. The existing web application, backend, Supabase and Cloudflare settings need no changes here.

If desktop delivery is deferred, record the target and owner in [24](../24/README.md) and skip this step for the web release. If the icons and matching bundle settings are already present, skip the generation and JSON edit.

## 1. Generate the assets

In the **Offline IDE**, look for `src-tauri/icons` and the `bundle.icon` setting in `src-tauri/tauri.conf.json`. Preserve existing artwork and configuration. If both are missing, open a terminal at the Offline root and run the command below using the installed Tauri CLI.

```sh
npm run tauri -- icon public/pwa-512x512.png --output src-tauri/icons
```

This reuses the existing StudyVerse icon. Use the approved higher-resolution square artwork instead if your desktop release requires it. If you already have the files but the configuration is missing, continue to step 2 only.

## 2. Edit one existing block

Open `src-tauri/tauri.conf.json`. Find the existing `"bundle"` entry near the end. If it contains only `active` and `targets`, replace that entry with the block below. Keep the final outer closing brace. If other bundle settings are present, add just the `icon` property and preserve the other settings.

```json
"bundle": {
  "active": true,
  "targets": "all",
  "icon": [
    "icons/32x32.png",
    "icons/128x128.png",
    "icons/128x128@2x.png",
    "icons/icon.icns",
    "icons/icon.ico"
  ]
}
```

Save the file and keep the generated icons with it. In the Offline Source Control panel, the intended changes are the icons and this one config. Preserve `frontendDist`, the window settings and the security policy.

**Done when** the listed files exist, the bundle references them, and each supported OS has a signing owner and delivery channel. A desktop installer still needs to be signed and distributed through your existing release process. [Tauri icon reference](https://v2.tauri.app/develop/icons/)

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
