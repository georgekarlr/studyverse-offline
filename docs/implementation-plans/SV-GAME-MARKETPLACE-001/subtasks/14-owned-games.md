# 14 · Separate Owned Games from installed copies

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 13](13-my-publications.md) · [Next · 15](15-managed-storage.md)

**Parent phase** P08 &nbsp; · &nbsp; **Depends on** [02](02-contracts.md), [06](06-authenticated-api.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/14/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/14/14-offline-repo.md) · [Backend](code/14/14-backend-repo.md) · [Supabase SQL](code/14/14-supabase-update.sql) · [Cloudflare](code/14/14-cloudflare.md)

## What changes

Ownership can be cached without an installation. A failed fetch must leave the last successful account snapshot intact.

## Implementation reference

1. **Offline** — In [`src/marketplace/localStore.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/localStore.ts) refresh all pages for the active account before replacing its cached snapshot and fetch timestamp. Reject duplicate identities, stale workspace responses and incompatible descriptors.

2. In [`src/marketplace/domain.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/domain.ts) join by account and publication, then filter by category using `listCategoryOwnedGames`. Compare internal revisions. Keep installed and available display labels separate. Distinguish deletion from revoked access and loss of connectivity.

3. In [`src/components/ide/MarketplaceLibraryPanel.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/MarketplaceLibraryPanel.tsx) show Fetch Games, last successful refresh, status, details, release notes and explicit Install or Update. Present local transfer actions through [`src/marketplace/management.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/management.ts). Keep Play and Uninstall in Installed Modules.

4. At update confirmation, disclose permanent loss of game-local progress on successful replacement. Bind consent to the selected old generation and target revision. Ask again if either changes. No automatic install on fetch.

5. **Worker** — Reuse [`src/offline-game-marketplace/reads.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/reads.ts) and [`transfer-access.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/transfer-access.ts). **Supabase and Cloudflare** need no new tables, routes or public assets.

## Current outcome

The account cache updates after all pages arrive. Fetch, explicit install, revision comparison and reset consent are separate operations.

[Return to the shared tracker](README.md#progress).
