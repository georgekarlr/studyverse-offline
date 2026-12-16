# 17 · Backend Worker

[Commit replacements and retire local generations](../../17-swap-and-uninstall.md) · [Shared progress](../../README.md#progress)

[Offline](17-offline-repo.md) · [Backend](17-backend-repo.md) · [Supabase · no SQL](17-supabase-update.sql) · [Cloudflare](17-cloudflare.md)

[Full files for step 17](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

The final server download receipt acknowledges transfer bytes only. Never call the creator deletion endpoint during local uninstall.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/transfer-status.ts#L26-L40)

```ts
export async function acknowledgeGameDownload(db:Client,identity:Identity|null,id:string,hash:string,size:number){
 requireUuid(id);
 return withAccountTransaction(db,identity,async owner=>{
  const hint=(await db.query('SELECT publication_id FROM studyverse_private.offline_game_transfers WHERE id=$1 AND account_id=$2',[id,owner])).rows[0];
  if(!hint)unavailable();
  await db.query('SELECT id FROM studyverse_private.offline_game_publications WHERE id=$1 FOR SHARE',[hint.publication_id]);
  const s=(await db.query(`SELECT ${GAME_TRANSFER_RECEIPT_COLUMNS} FROM studyverse_private.offline_game_transfers WHERE id=$1 AND account_id=$2 FOR UPDATE`,[id,owner])).rows[0];
  if(!s||!['install','update'].includes(s.operation))unavailable();
  if(hash!==s.target_sha256||size!==safeInteger(s.target_bytes,1))conflict('Download integrity does not match.');
  if(s.status==='complete')return statusReceipt(s);
  await authorizeOwnedGameRange(db,identity,id,size-1,size-1);
  const r=await db.query(`UPDATE studyverse_private.offline_game_transfers SET status='complete',acknowledged_bytes=target_bytes,updated_at=clock_timestamp() WHERE id=$1 RETURNING ${GAME_TRANSFER_RECEIPT_COLUMNS}`,[id]);
  return statusReceipt(r.rows[0]);
 });
}
```
