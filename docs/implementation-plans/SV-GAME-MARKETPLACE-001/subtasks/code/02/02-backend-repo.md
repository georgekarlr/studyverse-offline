# 02 · Backend Worker

[Align client and Worker contracts](../../02-contracts.md) · [Shared progress](../../README.md#progress)

[Offline](02-offline-repo.md) · [Backend](02-backend-repo.md) · [Supabase SQL](02-supabase-update.sql) · [Cloudflare](02-cloudflare.md)

[Full files for step 02](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Use the Worker wire types for the server response and the metadata parser for untrusted input. Compare revision, digest, length and format together when adjusting a DTO. Preserve the PHP price model and the current free-only eligibility restriction.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/contracts.ts#L8-L64)

```ts
export type GamePricing = { readonly kind: 'free' } | {
  readonly kind: 'paid';
  readonly amountMinor: number;
  readonly currency: 'PHP';
};

export interface GamePublicationMetadata {
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly youtubeVideoId: string;
  readonly visibility: 'private' | 'public';
  readonly pricing: GamePricing;
  readonly versionLabel: string;
  readonly releaseNotes: string;
}

export type GameRuntimeFormat = 'html-v1' | 'binary-v1';

export interface GameRuntimeFingerprint {
  readonly format: GameRuntimeFormat;
  readonly revision: number;
  readonly sha256: string;
  readonly byteLength: number;
}

export interface GameRuntimeDescriptor {
  readonly category: OfflineGameCategory;
  readonly framework: 'vanilla';
  readonly supportedTypes: readonly OfflineGameStudyType[];
}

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

### [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/metadata.ts#L94-L107)

```ts
export function parseGameRuntimeFingerprint(input: unknown): GameRuntimeFingerprint {
  const r = record(input);
  if (typeof r.revision !== 'number' || !Number.isSafeInteger(r.revision) || r.revision < 1 || r.revision > 2147483647
      || typeof r.byteLength !== 'number' || !Number.isSafeInteger(r.byteLength) || r.byteLength <= 0
      || typeof r.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(r.sha256)) {
    return invalid('Invalid runnable application revision, size or integrity hash.');
  }
  // Omitted format is the pre-binary HTML contract. Unknown explicit values
  // are never guessed from file names, content-type or object size.
  const format=r.format===undefined?'html-v1':r.format;
  if(format!=='html-v1'&&format!=='binary-v1')return invalid('Unsupported runnable format.');
  assertRuntimeFormatSize(format,r.byteLength);
  return { revision: r.revision, byteLength: r.byteLength, sha256: r.sha256, format };
}
```
