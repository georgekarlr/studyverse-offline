# 04 · Backend Worker

[Integrate shared PostgreSQL usage and enforcement](../../04-shared-meter.md) · [Shared progress](../../README.md#progress)

[Offline](04-offline-repo.md) · [Backend](04-backend-repo.md) · [Supabase SQL](04-supabase-update.sql) · [Cloudflare](04-cloudflare.md) · [Review-only DDL](04-review-only.sql)

[Full files for step 04](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

The profile lock below is the integration point. Insert the agreed nonwaiting policy lock before the existing profile lock, in the same transaction. Coordinate the shared predecessor definitions with their owners. The review SQL supplies diagnostic functions only. Never attach a public-only trigger to private tables.

## Shared owner comparison

Once the separate diagnostic candidate has been approved and installed, use the [owner comparison](04-owner-comparison.sql) for the selected owner. A predecessor conflict blocks the shared change. Do not replace the live shared functions with a historical definition.

## Database source

The [review candidate](04-review-only.sql) contains the full text from [the pinned Worker SQL](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/sql/review/offline_game_marketplace_accounting_candidate.sql). Keep the Worker SQL authoritative. Require a coordinated delta if the live objects differ.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/transactions.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/transactions.ts#L69-L97)

```ts
export async function withGameOwnerTransaction<T>(
  db:Client,ownerId:string,mode:OwnerTransactionMode,work:(xid:string)=>Promise<T>,
):Promise<T>{
  const owner=requireUuid(ownerId).toLowerCase();
  if(mode!=='request'&&mode!=='guard'&&mode!=='maintenance')
    throw new Error('Invalid game transaction mode.');
  const maintenance=mode==='maintenance';
  return withGameTransaction(db,async()=>{
    const context=await checkedGameDatabaseStep(()=>db.query(
      'SELECT pg_current_xact_id()::text AS xid'+(maintenance?' WHERE '+MAINTENANCE_CONTEXT:'')));
    const xid=context.rows[0]?.xid;
    if(context.rowCount!==1||typeof xid!=='string'||!/^\d+$/.test(xid))
      throw new GameDatabaseOutcomeUnknown();
    const profile=await checkedGameDatabaseStep(()=>db.query(
      'SELECT id'+(mode==='request'?',account_status':'')+
      ' FROM public.profiles WHERE id=$1 AND pg_current_xact_id_if_assigned()::text=$2 FOR UPDATE',[owner,xid]));
    if(profile.rowCount!==1||profile.rows[0]?.id!==owner){
      if(mode==='request')throw new HttpError(403,'Account is not active','forbidden');
      throw new Error('Game transaction owner unavailable.');
    }
    if(mode==='request'&&profile.rows[0].account_status!=='active')
      throw new HttpError(403,'Account is not active','forbidden');
    const value=await work(xid);
    const final=await checkedGameDatabaseStep(()=>db.query(
      'SELECT pg_current_xact_id_if_assigned()::text AS xid'+(maintenance?' WHERE '+MAINTENANCE_CONTEXT:'')));
    if(final.rowCount!==1||final.rows[0]?.xid!==xid)throw new GameDatabaseOutcomeUnknown();
    return value;
  });
}
```

### [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/quota.ts#L26-L65)

```ts
export interface GameLogicalQuotaExposure {
  readonly actualBytes:bigint;
  readonly safetyReserveBytes:bigint;
}
export interface GameLogicalQuotaPolicy {
  readonly capacityBytes:bigint;
  readonly safetyReserveCeilingBytes:bigint;
}
export type GameLogicalQuotaChange='ordinary'|'existing_safety_obligation';

export function assertGameLogicalQuotaChange(
  before:GameLogicalQuotaExposure,after:GameLogicalQuotaExposure,
  policy:GameLogicalQuotaPolicy,kind:GameLogicalQuotaChange
):void{
  const values=[before.actualBytes,before.safetyReserveBytes,after.actualBytes,after.safetyReserveBytes,
    policy.capacityBytes,policy.safetyReserveCeilingBytes];
  if(values.some(n=>typeof n!=='bigint'||n<0n)
    ||(kind!=='ordinary'&&kind!=='existing_safety_obligation'))
    throw new HttpError(409,'Game database capacity requires reconciliation.','offline_game_quota_conflict');
  const prior=before.actualBytes+before.safetyReserveBytes;
  const next=after.actualBytes+after.safetyReserveBytes;
  if(kind==='existing_safety_obligation'){
    // Only an independently authorized, already admitted obligation can
    // use this path. Even when capacity expires, actual growth must come
    // out of previously reserved headroom; combined exposure cannot grow.
    if(next>prior)
      throw new HttpError(409,'Game cleanup reserve requires reconciliation.','offline_game_quota_conflict');
    return;
  }
  // Ordinary writes may reduce exposure after capacity expires, but may not
  // increase either an already-exceeded total or an already-exceeded reserve.
  const exposureLimit=prior>policy.capacityBytes?prior:policy.capacityBytes;
  const reserveLimit=before.safetyReserveBytes>policy.safetyReserveCeilingBytes
    ?before.safetyReserveBytes:policy.safetyReserveCeilingBytes;
  if(next>exposureLimit||after.safetyReserveBytes>reserveLimit
    ||(prior>policy.capacityBytes&&after.actualBytes>before.actualBytes))
    throw new HttpError(409,'Account database storage limit exceeded.','storage_quota_exceeded');
}

/** Pure reservation math; not a replacement for existing serialized account quota checks. */
```
