# 13 · Complete My Publications in each category

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 12](12-ide-submission.md) · [Next · 14](14-owned-games.md)

**Parent phase** P07 &nbsp; · &nbsp; **Depends on** [06](06-authenticated-api.md), [12](12-ide-submission.md)

**Targets** Offline + Worker  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend edits go to [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1).

## Code and settings

[Full source files and exact commands](code/13/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/13/13-offline-repo.md) · [Backend](code/13/13-backend-repo.md) · [Supabase SQL](code/13/13-supabase-update.sql) · [Cloudflare](code/13/13-cloudflare.md)

## What changes

Listing edits, runtime replacement and cloud deletion have different consequences. Keep those actions separate in the existing cards.

## Implementation reference

1. **Offline** — In [`src/components/ide/MarketplaceLibraryPanel.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/MarketplaceLibraryPanel.tsx) show creator-only titles for the active category, version, visibility, pricing, status, current runtime size, storage context and release notes. Fetch Publications must request metadata only.

2. In [`MarketplaceMetadataDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/MarketplaceMetadataDialog.tsx) and [`src/marketplace/publicationDetails.ts`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/publicationDetails.ts), validate editable fields and use [`management.ts#editPublication`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/marketplace/management.ts) with the expected metadata generation. Disable Save on disconnect and preserve typed values. On a conflict, explain that a fresh listing is needed.

3. For Publish Update, filter the saved-project picker by category and protected identity. Bind the source to the selected publication, revision and metadata generation. Return to 10–12 for a new immutable runnable. Keep metadata-only edits independent of saves and runtime revision.

4. For Delete Publication, explain the loss of future installs and updates and preservation of the editable project. Recheck workspace, online status and pending locks when confirming. Refresh authoritative metadata after an uncertain response.

5. **Worker** — Keep creator checks and tombstones in [`src/offline-game-marketplace/publication-writes.ts`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/src/offline-game-marketplace/publication-writes.ts). **Supabase** preserves ownership history. **Cloudflare** relies on 08–09 for deferred private-object cleanup. No additional resources.

## Current outcome

Category listings, connectivity-aware editing, explicit replacement and confirmed deletion are integrated.

[Return to the shared tracker](README.md#progress).
