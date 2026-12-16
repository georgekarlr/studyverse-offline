# 07 · Backend Worker

[Reconcile object quota and staging](../../07-object-quota.md) · [Shared progress](../../README.md#progress)

[Offline](07-offline-repo.md) · [Backend](07-backend-repo.md) · [Supabase SQL](07-supabase-update.sql) · [Cloudflare](07-cloudflare.md)

[Full files for step 07](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Keep one object charge query in totals and inventory. Match the positive net reservation to full physical staging exposure. Do not count the current request twice during commit.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/accounting.ts#L12-L35)

```ts
export function gameChargedRowsSql(exclude:'$2'|'NULL::uuid'):string{
  return `SELECT 'game'::text AS category,p.id::text AS object_id,
    'application/octet-stream'::text AS mime_type,p.current_bytes::bigint AS size_bytes,
    'stored'::text AS state,p.updated_at AS created_at,NULL::text AS material_usage_id,
    'game'::text AS location_kind,p.id::text AS location_id,p.title::text AS location_title
    FROM studyverse_private.offline_game_publications p
    WHERE p.creator_account_id=$1 AND p.current_bytes IS NOT NULL
    UNION ALL
    SELECT 'game'::text,s.id::text,'application/octet-stream'::text,s.net_reserved_bytes::bigint,
    'reserved'::text,s.created_at,NULL::text,'game'::text,p.id::text,p.title::text
    FROM studyverse_private.offline_game_transfers s JOIN studyverse_private.offline_game_publications p
    ON p.id=s.publication_id WHERE s.creator_account_id=$1
    AND s.operation IN ('publish','publish_update') AND s.status IN ('staging','paused','verifying','committing')
    AND s.net_reserved_bytes>0 AND (${exclude}::uuid IS NULL OR s.id<>${exclude}::uuid)
    UNION ALL
    SELECT 'game'::text,c.id::text,'application/octet-stream'::text,c.object_bytes::bigint,
    'stored'::text,c.created_at,NULL::text,'game'::text,p.id::text,p.title::text
    FROM studyverse_private.offline_game_cleanup c JOIN studyverse_private.offline_game_publications p
    ON p.id=c.publication_id WHERE c.creator_account_id=$1 AND c.reason='deleted' AND c.object_bytes>0`;
}

/** Call only for a new request, under the requester profile lock.
 * Expired nonterminal rows still occupy slots until durable retirement.
 * Count distinct upload keys across active transfers, cleanup and guards;
```

### [src/offline-game-marketplace/quota.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/quota.ts#L80-L126)

```ts
export function runtimeReservation(currentBytes: number, replacementBytes: number): RuntimeReservation {
  bytes(currentBytes, true);
  bytes(replacementBytes, false);
  return { currentBytes, replacementBytes, netReservedBytes: Math.max(0, replacementBytes - currentBytes), stagedBytes: replacementBytes };
}

export interface GameQuotaSnapshot {
  /** Existing account snapshot, including current game objects and all other live reservations. */
  readonly accountUsedBytes: number;
  readonly accountCapacityBytes: number;
  /** Peak temporary obligations for this owner, excluding the proposed transfer. */
  readonly stagingReservedBytes: number;
  readonly stagingCapacityBytes: number;
}

/** Peak of the temporary obligation before and after the pointer swap.
 * Persisted stagedBytes remains the incoming target size, not this projection.
 * The old object is charged to permanent storage before the swap and to
 * temporary cleanup afterward; they are not two simultaneous staging charges. */
export function runtimeStagingPeak(reservation: RuntimeReservation): number {
  const expected=runtimeReservation(reservation.currentBytes,reservation.replacementBytes);
  if(reservation.netReservedBytes!==expected.netReservedBytes||reservation.stagedBytes!==expected.stagedBytes)
    throw new HttpError(409,'Game storage reservation changed.','offline_game_quota_conflict');
  return Math.max(expected.currentBytes,expected.stagedBytes);
}

/** Invoke only inside the same owner-profile lock/transaction that creates the reservation.
 * Actual account snapshot integration and staged-object inventory must be connected before activation.
 */
export function assertRuntimeReservationFits(snapshot: GameQuotaSnapshot, reservation: RuntimeReservation): void {
  const used = bytes(snapshot.accountUsedBytes, true);
  const capacity = bytes(snapshot.accountCapacityBytes, true);
  const staged = bytes(snapshot.stagingReservedBytes, true);
  const stageCapacity = bytes(snapshot.stagingCapacityBytes, true);
  const expected = runtimeReservation(reservation.currentBytes, reservation.replacementBytes);
  if (reservation.netReservedBytes !== expected.netReservedBytes || reservation.stagedBytes !== expected.stagedBytes
      || expected.currentBytes > used) {
    throw new HttpError(409, 'Game storage reservation changed.', 'offline_game_quota_conflict');
  }
  // Non-growing replacements remain possible when already over quota.
  if (expected.netReservedBytes > 0 && expected.netReservedBytes > capacity - used) {
    throw new HttpError(409, 'Account storage limit exceeded.', 'storage_quota_exceeded');
  }
  if (runtimeStagingPeak(expected) > stageCapacity - staged) {
    throw new HttpError(409, 'Temporary game transfer storage is full.', 'offline_game_staging_quota_exceeded');
  }
}
```

### [src/account-storage-inventory.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/account-storage-inventory.ts#L31-L31)

```ts
 ${offlineGameAccountingEnabled()?'UNION ALL '+gameChargedRowsSql('NULL::uuid'):''}
```
