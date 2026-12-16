# 22 · Offline application

[Resolve native packaging and hosting gaps](../../22-native-readiness.md) · [Shared progress](../../README.md#progress)

[Offline](22-offline-repo.md) · [Backend](22-backend-repo.md) · [Supabase · no SQL](22-supabase-update.sql) · [Cloudflare](22-cloudflare.md)

[Full files for step 22](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Complete replacements**

- [src-tauri/build.rs](complete/src-tauri/build.rs.txt)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Align the existing Tauri configuration with the Cargo build dependency. Add the small build entry below only if the distribution owner confirms Tauri packaging and the file remains absent. Keep the existing shell and production controls unchanged.

## Proposed new file

Create `src-tauri/build.rs` only under the condition above. The Cargo build dependency already exists.

```rust
fn main() {
    tauri_build::build();
}
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src-tauri/Cargo.toml](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src-tauri/Cargo.toml#L1-L17)

```toml
[package]
name = "studyverse-offline"
version = "1.0.0"
description = "100% Offline Study Sets, Interactive Activities, and Educational Games"
edition = "2021"

[build-dependencies]
tauri-build = { version = "2.0", features = [] }

[dependencies]
tauri = { version = "2.0", features = [] }
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"

[features]
default = ["custom-protocol"]
custom-protocol = ["tauri/custom-protocol"]
```

### [src-tauri/src/main.rs](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src-tauri/src/main.rs#L1-L7)

```rs
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running StudyVerse Offline");
}
```

### [src-tauri/tauri.conf.json](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src-tauri/tauri.conf.json#L6-L11)

```json
  "build": {
    "beforeDevCommand": "npm run dev",
    "devUrl": "http://localhost:3000",
    "beforeBuildCommand": "npm run build",
    "frontendDist": "../dist"
  },
```
