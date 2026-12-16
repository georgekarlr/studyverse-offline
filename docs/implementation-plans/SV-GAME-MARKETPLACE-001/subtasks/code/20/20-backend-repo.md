# 20 · Backend Worker

[Finish keyboard, narrow-screen and progress states](../../20-accessible-layout.md) · [Shared progress](../../README.md#progress)

[Offline](20-offline-repo.md) · [Backend](20-backend-repo.md) · [Supabase · no SQL](20-supabase-update.sql) · [Cloudflare](20-cloudflare.md)

[Full files for step 20](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Progress is rendered locally. Continue to use the server receipt contract. No Worker UI implementation or new progress endpoint is needed.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/transfer-status.ts#L9-L25)

```ts
export function statusReceipt(s:Record<string,unknown>){
 return {transferId:String(s.id),publicationId:String(s.publication_id),operation:String(s.operation),status:String(s.status),
   runtime:parseGameRuntimeFingerprint({revision:s.target_revision,sha256:s.target_sha256,byteLength:safeInteger(s.target_bytes,1),format:s.target_format}),
   acknowledgedBytes:safeInteger(s.acknowledged_bytes),expiresAt:new Date(String(s.expires_at)).toISOString()};
}

export async function getGameTransferStatus(db:Client,identity:Identity|null,id:string){
 const owner=authenticatedAccount(identity);requireUuid(id);
 await ensureActive(db,owner);
 const s=(await db.query(`SELECT ${GAME_TRANSFER_RECEIPT_COLUMNS} FROM studyverse_private.offline_game_transfers WHERE id=$1 AND account_id=$2`,[id,owner])).rows[0];
 if(!s)unavailable();
 return statusReceipt(s);
}

/** Client acknowledgment is delivery status only, not evidence of a local installation.
 * Recheck current ownership and target before accepting it; no entitlement is created here.
 */
```
