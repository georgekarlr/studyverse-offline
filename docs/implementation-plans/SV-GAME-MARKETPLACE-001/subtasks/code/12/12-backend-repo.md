# 12 · Backend Worker

[Finish IDE submission and pending drafts](../../12-ide-submission.md) · [Shared progress](../../README.md#progress)

[Offline](12-offline-repo.md) · [Backend](12-backend-repo.md) · [Supabase · no SQL](12-supabase-update.sql) · [Cloudflare](12-cloudflare.md)

[Full files for step 12](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Use the existing authoritative abandonment path. Keep the original key bound to the authenticated owner. Never start a new publication to resolve a cancellation.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/request-reconciliation.ts#L16-L30)

```ts
export async function reconcileAbandonedRequest(db:Client,identity:Identity|null,input:unknown){
 const key=idempotencyKey(input);
 return withAccountTransaction(db,identity,async owner=>{
  const transfer=(await db.query(`SELECT ${GAME_TRANSFER_RECEIPT_COLUMNS} FROM studyverse_private.offline_game_transfers WHERE account_id=$1 AND idempotency_key=$2`,[owner,key])).rows[0];
  if(transfer)return {kind:'transfer' as const,transfer:statusReceipt(transfer)};
  const prior=await db.query('SELECT 1 FROM studyverse_private.offline_game_abandoned_requests WHERE account_id=$1 AND idempotency_key=$2',[owner,key]);
  if(!prior.rowCount){
   // Conservative source-only abuse bound. Never evict old keys to make room.
   const count=await db.query('SELECT count(*)::int AS total FROM studyverse_private.offline_game_abandoned_requests WHERE account_id=$1',[owner]);
   if(Number(count.rows[0]?.total)>=4096)throw new HttpError(409,'Request recovery limit reached. Contact support.','offline_game_recovery_limit');
   await db.query('INSERT INTO studyverse_private.offline_game_abandoned_requests(account_id,idempotency_key) VALUES($1,$2)',[owner,key]);
  }
  return {kind:'abandoned' as const};
 });
}
```

### [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/metadata.ts#L50-L73)

```ts
export function parseGamePublicationMetadata(input: unknown): GamePublicationMetadata {
  const m = record(input);
  if (m.visibility !== 'private' && m.visibility !== 'public') invalid('Select a publication visibility.');
  if (!Array.isArray(m.tags) || m.tags.length < 1 || m.tags.length > GAME_METADATA_LIMITS.tags) invalid('Enter valid game tags.');
  const tags = m.tags.map(tag => singleLine(tag, 'Tag', GAME_METADATA_LIMITS.tag));
  if (new Set(tags.map(tag => tag.toLowerCase())).size !== tags.length) invalid('Game tags must be unique.');
  return {
    title: singleLine(m.title, 'Game title', GAME_METADATA_LIMITS.title),
    description: boundedText(m.description, 'Description', GAME_METADATA_LIMITS.description),
    tags,
    youtubeVideoId: canonicalYoutubeVideo(m.youtubeUrl).videoId,
    visibility: m.visibility,
    pricing: parsePricing(m.pricing),
    versionLabel: singleLine(m.versionLabel, 'Version', GAME_METADATA_LIMITS.versionLabel),
    releaseNotes: boundedText(m.releaseNotes, 'Release notes', GAME_METADATA_LIMITS.releaseNotes),
  };
}

/** Initial Offline delivery cannot activate paid publication or checkout. */
export function requireFreeGamePublication(metadata: GamePublicationMetadata): void {
  if (metadata.pricing.kind !== 'free') {
    throw new HttpError(409, 'Paid game publication is not available yet.', 'offline_game_paid_unavailable');
  }
}
```
