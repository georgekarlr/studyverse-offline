# 14 · Backend Worker

[Separate Owned Games from installed copies](../../14-owned-games.md) · [Shared progress](../../README.md#progress)

[Offline](14-offline-repo.md) · [Backend](14-backend-repo.md) · [Supabase SQL](14-supabase-update.sql) · [Cloudflare](14-cloudflare.md)

[Full files for step 14](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Use the account-filtered list below and the independent installation authorization. An entry in the cache never grants access to a runtime.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/reads.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/reads.ts#L77-L97)

```ts
export async function listOwnedOfflineGames(
  db: Client, identity: Identity | null, limit = 50, cursor: string | null = null,
): Promise<GameMetadataPage<OwnedGameSummary>> {
  const [size, after] = pageParameters(limit, cursor);
  const accountId = await activeIdentity(db, identity);
  const result = await db.query(`SELECT ${columns}, e.status AS entitlement_status,
     coalesce(owner.account_status='active', false) AS creator_active
    FROM studyverse_private.offline_game_entitlements e
    JOIN studyverse_private.offline_game_publications p ON p.id=e.publication_id
    LEFT JOIN public.profiles owner ON owner.id=p.creator_account_id
    WHERE e.account_id=$1 AND ($2::uuid IS NULL OR p.id>$2::uuid) AND p.status<>'draft'
    ORDER BY p.id LIMIT $3`, [accountId, after, size + 1]);
  return page(result.rows, size, row => {
    const {status, metadataGeneration: _generation, ...game} = summary(row);
    const entitlement = row.entitlement_status === 'active' ? 'active' :
      row.entitlement_status === 'revoked' ? 'revoked' : 'restricted';
    const availability = status === 'deleted' ? 'deleted' :
      status !== 'published' || row.creator_active !== true ? 'suspended' : 'available';
    return { ...game, accountId, entitlement, availability };
  });
}
```

### [src/offline-game-marketplace/transfer-access.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/transfer-access.ts#L27-L63)

```ts
export async function beginOwnedGameDownload(db:Client,identity:Identity|null,input:{
  publicationId:string; expectedRevision:number; installedRevision:number; requestKey:string;
}):Promise<DownloadReceipt> {
  const account = authenticatedAccount(identity);
  const id = requireUuid(input.publicationId);
  const target = safeInteger(input.expectedRevision,1);
  const base = safeInteger(input.installedRevision);
  if (base >= target) conflict('The selected runtime is not a newer installation.');
  const key = idempotencyKey(input.requestKey);
  const digest = await requestDigest({id,target,base});
  return withAccountTransaction(db,identity,async owner=>{
    const replay=(await db.query(`SELECT ${GAME_TRANSFER_REPLAY_COLUMNS} FROM studyverse_private.offline_game_transfers WHERE account_id=$1 AND idempotency_key=$2`,[owner,key])).rows[0];
    if(replay){
      if(replay.request_sha256!==digest || !['install','update'].includes(replay.operation))conflict('This request belongs to another transfer.');
      return receipt(replay);
    }
    await assertRequestNotAbandoned(db,owner,key);
    const result=await db.query(`SELECT p.*,e.status AS entitlement_status,creator.account_status AS creator_status
      FROM studyverse_private.offline_game_publications p JOIN studyverse_private.offline_game_entitlements e
      ON e.publication_id=p.id AND e.account_id=$2 JOIN public.profiles creator ON creator.id=p.creator_account_id
      WHERE p.id=$1 FOR SHARE OF p,e`,[id,owner]);
    const p=result.rows[0];
    if(!p||p.status!=='published'||p.entitlement_status!=='active'||p.creator_status!=='active')unavailable();
    const runtime=currentRuntime(p);
    assertRuntimeFormatEnabled(runtime.format);
    if(runtime.revision!==target || !p.current_object_version)conflict('The game version changed. Refresh Owned Games.');
    await assertLockedGameTransferAdmission(db,owner,'download');
    const inserted=await db.query(`INSERT INTO studyverse_private.offline_game_transfers
      (id,account_id,creator_account_id,publication_id,operation,status,expected_base_revision,target_revision,target_sha256,
       target_bytes,target_format,idempotency_key,request_sha256,expires_at)
      VALUES($1,$2,$3,$4,$5,'staging',$6,$7,$8,$9,$10,$11,$12,clock_timestamp()+interval '24 hours') RETURNING ${GAME_TRANSFER_RECEIPT_COLUMNS}`,
      [crypto.randomUUID(),account,p.creator_account_id,id,base===0?'install':'update',base,runtime.revision,runtime.sha256,runtime.byteLength,runtime.format,key,digest]);
    return receipt(inserted.rows[0]);
  });
}

/** Internal only; no private object references in a response DTO. Reauthorize every bounded range. */
```
