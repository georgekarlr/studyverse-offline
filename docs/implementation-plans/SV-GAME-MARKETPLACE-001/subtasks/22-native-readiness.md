# 22 · Resolve native packaging and hosting gaps

> Open work is limited to the items in the tracker. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 21](21-manual.md) · [Next · 23](23-release-order.md)

**Parent phase** P15 &nbsp; · &nbsp; **Depends on** [01](01-scope-and-ownership.md), [10](10-prepare-runnable.md), [11](11-format-parity.md), [18](18-category-launch.md)

**Targets** Offline + Cloudflare  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/22/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/22/22-offline-repo.md) · [Backend](code/22/22-backend-repo.md) · [Supabase · no SQL](code/22/22-supabase-update.sql) · [Cloudflare](code/22/22-cloudflare.md)

## What changes

The source tree includes a web build and Tauri configuration. The exact production delivery mechanism and desktop packaging inputs need to be established.

## Implementation reference

1. **Offline** — Reconcile [`package.json`](https://github.com/georgekarlr/studyverse-offline/blob/main/package.json), [`.npmrc`](https://github.com/georgekarlr/studyverse-offline/blob/main/.npmrc) and [`vite.config.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/vite.config.ts) with the established install policy. Resolve React and type compatibility, Terser, CSS Tree and hashing dependencies. Determine the project’s lockfile policy before adding one. Keep compiler imports out of ordinary startup where possible.

2. In [`scripts/build-offline-shell.mjs`](https://github.com/georgekarlr/studyverse-offline/blob/main/scripts/build-offline-shell.mjs) and [`scripts/verify-pwa-build.mjs`](https://github.com/georgekarlr/studyverse-offline/blob/main/scripts/verify-pwa-build.mjs) preserve the existing shell markers, asset inventory, engine requirements, size ceiling and build identity. Keep managed runtime downloads outside the public precache. Do not change existing mandatory release controls.

3. Map [`src-tauri/tauri.conf.json`](https://github.com/georgekarlr/studyverse-offline/blob/main/src-tauri/tauri.conf.json) to [`src-tauri/Cargo.toml`](https://github.com/georgekarlr/studyverse-offline/blob/main/src-tauri/Cargo.toml) and [`src-tauri/src/main.rs`](https://github.com/georgekarlr/studyverse-offline/blob/main/src-tauri/src/main.rs). Resolve CLI availability, build script, bundle icon inputs and the web output directory with the desktop owner. Add missing inputs only where required by the selected distribution target. Preserve the content security policy.

4. **Cloudflare** — Identify the actual Offline hosting target and existing delivery mechanism. If Cloudflare hosts the client, align output directory and `VITE_STUDYVERSE_API_URL` with that target. Do not assume a Pages project, create another site or change DNS.

5. **Worker** — Read [`wrangler.jsonc`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/wrangler.jsonc) for production identity and resource constraints. **Supabase** requires no change. Limit this step to source and configuration readiness.

## Current outcome

Pages is configured for the Offline web client. The desktop build entry and Tauri CLI declaration are committed. The bundle references three PNG sizes, a Windows ICO and a macOS ICNS generated from the existing StudyVerse artwork. Native compilation, signing and delivery remain unconfirmed.

[Return to the shared tracker](README.md#progress).
