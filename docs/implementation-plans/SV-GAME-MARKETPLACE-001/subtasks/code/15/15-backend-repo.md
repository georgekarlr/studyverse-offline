# 15 · Backend Worker

[Protect managed storage and ordinary backups](../../15-managed-storage.md) · [Shared progress](../../README.md#progress)

[Offline](15-offline-repo.md) · [Backend](15-backend-repo.md) · [Supabase · no SQL](15-supabase-update.sql) · [Cloudflare](15-cloudflare.md)

[Full files for step 15](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

This task changes local storage only. The server list remains metadata-only and the request decoder never creates an editable project. No new endpoint is needed.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/contracts.ts#L40-L63)

```ts
export interface GamePublicationSummary extends GameRuntimeDescriptor {
  readonly publicationId: string;
  readonly creatorAccountId: string;
  readonly metadata: GamePublicationMetadata;
  readonly status: 'draft' | 'published' | 'suspended' | 'deleted';
  readonly metadataGeneration: number;
  readonly runtime: GameRuntimeFingerprint | null;
}

export interface OwnedGameSummary extends GameRuntimeDescriptor {
  readonly publicationId: string;
  readonly accountId: string;
  readonly creatorAccountId: string;
  readonly metadata: GamePublicationMetadata;
  readonly entitlement: 'active' | 'restricted' | 'revoked';
  readonly availability: 'available' | 'deleted' | 'suspended';
  readonly runtime: GameRuntimeFingerprint | null;
}

/** Private storage references, upload credentials and entitlement provenance never belong in DTOs. */
export interface GameMetadataPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}
```
