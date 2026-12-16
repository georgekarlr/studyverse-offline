# 21 · Backend Worker

[Update only changed manual instructions](../../21-manual.md) · [Shared progress](../../README.md#progress)

[Offline](21-offline-repo.md) · [Backend](21-backend-repo.md) · [Supabase · no SQL](21-supabase-update.sql) · [Cloudflare](21-cloudflare.md)

[Full files for step 21](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Keep internal release controls out of manual copy. The existing eligibility check establishes why paid publication remains unavailable. No backend edit belongs to this documentation task.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/metadata.ts#L68-L73)

```ts
/** Initial Offline delivery cannot activate paid publication or checkout. */
export function requireFreeGamePublication(metadata: GamePublicationMetadata): void {
  if (metadata.pricing.kind !== 'free') {
    throw new HttpError(409, 'Paid game publication is not available yet.', 'offline_game_paid_unavailable');
  }
}
```
