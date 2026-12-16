# 05 · Backend Worker

[Bound recovery space and account retention](../../05-reserve-retention.md) · [Shared progress](../../README.md#progress)

[Offline](05-offline-repo.md) · [Backend](05-backend-repo.md) · [Supabase SQL](05-supabase-update.sql) · [Cloudflare](05-cloudflare.md)

[Full files for step 05](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Generate complete private files** from the Offline checkout root using the authorized Worker checkout.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/assemble.mjs 05 ../studyverse-hyperdrive-worker
```

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Use the existing logical quota policy below. Its inputs must come from the same locked transaction and an approved obligation model. Untrusted requests cannot choose the safety classification. Retain request-fence ownership during account removal.

## Proposed transaction helper

Place this in `src/offline-game-marketplace/quota.ts` alongside the policy below. Call it only inside an owner-locked transaction after the approved shared meter is available. A failed policy check must abort the transaction. Supply the read function from trusted database code. Keep the database-side enforcement for concurrent writers.

```ts
export async function withMeteredGameWrite<T>(
  readLocked: () => Promise<{
    exposure: GameLogicalQuotaExposure;
    policy: GameLogicalQuotaPolicy;
  }>,
  mutate: () => Promise<T>,
  kind: GameLogicalQuotaChange = 'ordinary',
): Promise<T> {
  const before = await readLocked();
  const value = await mutate();
  const after = await readLocked();
  assertGameLogicalQuotaChange(
    before.exposure, after.exposure, after.policy, kind,
  );
  return value;
}
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/quota.ts#L22-L65)

```ts
/** Future shared logical-metadata enforcement contract, not wired to a route.
 * Inputs must come from reviewed exact owner-locked metering and a proven
 * obligation envelope, never request data or an unverified review diagnostic.
 * Reserve is incremental future growth, not actual metered bytes. */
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

### [src/offline-game-marketplace/request-reconciliation.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/request-reconciliation.ts#L8-L30)

```ts
export async function assertRequestNotAbandoned(db:Client,owner:string,key:string):Promise<void>{
 const r=await db.query('SELECT 1 FROM studyverse_private.offline_game_abandoned_requests WHERE account_id=$1 AND idempotency_key=$2',[owner,key]);
 if(r.rowCount)throw new HttpError(409,'This request was canceled. Start a new request.','offline_game_request_abandoned');
}

/** Explicit user cancellation, not a read-only status probe. If begin already
 * committed, return its owner-scoped receipt; do not mutate the transfer.
 * Otherwise durably fence delayed begin before returning absence. */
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
