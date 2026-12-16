# 19 · Backend Worker

[Isolate account changes and network recovery](../../19-workspace-lifecycle.md) · [Shared progress](../../README.md#progress)

[Offline](19-offline-repo.md) · [Backend](19-backend-repo.md) · [Supabase · no SQL](19-supabase-update.sql) · [Cloudflare](19-cloudflare.md)

[Full files for step 19](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Keep the uncached authentication and active membership boundary. Browser connectivity is only a hint. A new session cannot resume a different owner’s transfer.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/index.ts#L89-L99)

```ts
  if(offlineGamePath&&!offlineGameAccountingEnabled())throw new HttpError(503,'Game marketplace is not available yet.','offline_game_unavailable');
  retiredSocialRoute(path);
  // One database client per request, closed before return: no leaked IO context.
  const db = new Client({ connectionString: selectDatabase(env, method, path, identity).connectionString, connectionTimeoutMillis: 6000, query_timeout: 9000 });
  await db.connect();
  try {
    if(offlineGamePath){
      if(!identity)throw new HttpError(401,'Authentication required','unauthorized');
      await requireMembership(db,identity.id);
      return await handleOfflineGameMarketplace(request,env,db,identity,path,method);
    }
```

### [src/offline-game-marketplace/transfer-status.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/transfer-status.ts#L15-L25)

```ts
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
