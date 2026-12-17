# 02 · Align client and Worker contracts

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 01](01-scope-and-ownership.md) · [Next · 03](03-private-schema.md)

**Parent phase** P01 &nbsp; · &nbsp; **Depends on** [01](01-scope-and-ownership.md)

**Targets** Offline + Worker  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/02/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/02/02-offline-repo.md) · [Backend](code/02/02-backend-repo.md) · [Supabase SQL](code/02/02-supabase-update.sql) · [Cloudflare](code/02/02-cloudflare.md)

## What changes

A locally saved intent must still mean the same thing after a reconnect, a server update or a category switch.

## Implementation reference

1. **Offline** — In [`src/marketplace/domain.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/domain.ts) keep account, publication and category identity separate from installation generation. Use `sameRuntime` for format, revision, byte length and SHA-256 comparisons. Use `deriveOwnedGameState` for display decisions across all categories.

2. Pair [`src/marketplace/api.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/api.ts) with Worker [`src/offline-game-marketplace/contracts.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/contracts.ts) and [`routes.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/routes.ts). Align request and receipt decoders for `requestKey`, `expectedBaseRevision`, `expectedMetadataGeneration`, `expectedRevision` and `installedRevision`. Reject conflicting identity or format before writing a local journal.

3. **Worker** — In [`src/offline-game-marketplace/metadata.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/metadata.ts) and [`reads.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/reads.ts) keep authenticated identity server-derived. Match required fields and pagination with the client. Limit list responses to metadata and availability. Keep provider keys, credentials and executable bytes private.

4. Coordinate [`src/marketplace/runtimeLimits.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/runtimeLimits.ts) with Worker [`src/offline-game-marketplace/release-policy.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/release-policy.ts). Preserve the current HTML ceiling of 14 MiB and binary ceiling of 269 MiB unless changed together. Distinguish readable historical metadata from permission to transfer or launch a format.

5. **Supabase and Cloudflare** — No resource changes. Carry any changed persisted fields into 03 before changing client writes. Keep the existing API origin and `/v1/game-marketplace` prefix.

## Current outcome

Client and Worker use the same account/publication identity, runtime format, revision, byte count and SHA-256. Missing historical format maps to HTML.

[Return to the shared tracker](README.md#progress).
