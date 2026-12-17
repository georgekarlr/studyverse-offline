# 22 · Offline application

[Guide](../../22-native-readiness.md) · [Current status](../../README.md#progress) · [Local export](../COMPLETE.md)

Pages is configured for the Offline web client. The desktop build entry and Tauri CLI declaration are committed. The bundle references three PNG sizes, a Windows ICO and a macOS ICNS generated from the existing StudyVerse artwork. Native compilation, signing and delivery remain unconfirmed.

## Committed Offline · main

- [src-tauri/Cargo.toml](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/Cargo.toml)
- [src-tauri/src/main.rs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/src/main.rs)
- [src-tauri/tauri.conf.json](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/tauri.conf.json)
- [package.json](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/package.json)
- [vite.config.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/vite.config.ts)
- [scripts/build-offline-shell.mjs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/scripts/build-offline-shell.mjs)
- [scripts/verify-pwa-build.mjs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/scripts/verify-pwa-build.mjs)
- [src-tauri/build.rs](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src-tauri/build.rs)

Copy the complete source only when restoring the corresponding revision. These edits are already present. Do not apply the original proposed patch again.
