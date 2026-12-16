# 18 · Backend Worker

[Connect all four launch and teardown paths](../../18-category-launch.md) · [Shared progress](../../README.md#progress)

[Offline](18-offline-repo.md) · [Backend](18-backend-repo.md) · [Supabase · no SQL](18-supabase-update.sql) · [Cloudflare](18-cloudflare.md)

[Full files for step 18](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

The Worker supplies authorized metadata and compatible descriptors only. Preserve the four category IDs. No executable gameplay or new scoring endpoint belongs here.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/contracts.ts#L1-L7)

```ts
/** Offline distribution only. Do not connect these contracts to retired Online Game routes. */
export const OFFLINE_GAME_CATEGORIES = ['standard_study', 'study_session', 'study_adventure', 'independent'] as const;
export type OfflineGameCategory = typeof OFFLINE_GAME_CATEGORIES[number];

export const OFFLINE_GAME_STUDY_TYPES = ['flashcard', 'multiple_choice', 'multiple_select', 'fill_blank', 'short_answer', 'matching', 'ordering'] as const;
export type OfflineGameStudyType = typeof OFFLINE_GAME_STUDY_TYPES[number];
```

### [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/contracts.ts#L25-L39)

```ts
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
```
