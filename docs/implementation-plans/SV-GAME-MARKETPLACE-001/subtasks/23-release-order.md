# 23 · Sequence database, Worker and client activation

> Open work is limited to the items in the tracker. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 22](22-native-readiness.md) · [Next · 24](24-release-record.md)

**Parent phase** P15 &nbsp; · &nbsp; **Depends on** [01](01-scope-and-ownership.md)–[22](22-native-readiness.md)

**Targets** Worker + Supabase + Cloudflare + Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/23/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/23/23-offline-repo.md) · [Backend](code/23/23-backend-repo.md) · [Supabase SQL](code/23/23-supabase-update.sql) · [Cloudflare](code/23/23-cloudflare.md)

## What changes

The current Worker switch controls both route access and object accounting. Turning it off after rollout could hide charged objects. Set an independent containment path before activation.

## Implementation reference

1. **Worker** — In [`src/offline-game-marketplace/release-policy.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/release-policy.ts), [`src/index.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/index.ts) and [`src/offline-game-marketplace/routes.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/routes.ts) separate authenticated request admission from continued accounting when obligations exist. Preserve the [`src/account-storage.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/account-storage.ts) and [`src/account-storage-inventory.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/account-storage-inventory.ts) contribution during containment. Keep maintenance and binary controls independent. Leave all new exposure disabled during construction.

2. **Supabase** — For the separately authorized release, apply only the coordinated additive migrations from 03–05 against the identified existing database, in dependency order. Record migration identifiers, role boundaries and effective shared meter ownership. Unresolved private enforcement, grants or retention block activation.

3. **Cloudflare** — Bind the approved request and maintenance connections, private B2 provider settings and scheduler from 08–09. Retain the existing QR trigger. Record the target Worker version and resource names without credentials. Keep provider recovery available before admitting new obligations.

4. **Worker then Offline** — Use the existing production path for a backward-compatible Worker first. Enable only approved capabilities after their dependencies are in place. Coordinate `offlineGameBinaryEnabled` with [`src/marketplace/releasePolicy.ts#marketplaceBinaryPackageEnabled`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/releasePolicy.ts). The client UI is already enabled. Verify online actions after Worker activation. Keep unavailable paid capabilities closed.

5. If delivery is interrupted, pause new requests and UI exposure. Retain the accounting, reconciliation and authorized cleanup paths, current objects, installed copies and saves. Use scoped forward corrections on the existing refs. Never drop the schema or revert unrelated work.

## Current outcome

Accounting, request admission, binary format and maintenance remain independently controlled. The Offline UI is enabled for local use. Keep Worker admission and binary formats closed until their respective access, quota, recovery and delivery requirements are met.

[Return to the shared tracker](README.md#progress).
