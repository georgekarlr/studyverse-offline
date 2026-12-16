# 01 · Backend Worker

[Confirm scope and shared ownership](../../01-scope-and-ownership.md) · [Shared progress](../../README.md#progress)

[Offline](01-offline-repo.md) · [Backend](01-backend-repo.md) · [Supabase SQL](01-supabase-update.sql) · [Cloudflare](01-cloudflare.md)

[Full files for step 01](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Trace the Worker switch and the database selector. Identify the owner of the fresh binding, the provider and shared accounting. Keep the switch closed.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/release-policy.ts#L1-L32)

```ts
import {HttpError} from '../types.ts';
import type {GameRuntimeFormat} from './contracts.ts';
/** Shared release switch. Do not enable until DB privileges, quota, inventory,
 * provider recovery, authenticated routes and Offline integration are ready.
 * A deployed intermediate source commit must not expose the unfinished feature.
 */
export function offlineGameAccountingEnabled(): boolean {
  return false;
}

export const MAX_MARKETPLACE_HTML_BYTES=14*1024*1024;
export const MAX_MARKETPLACE_BINARY_BYTES=269*1024*1024;
export function offlineGameBinaryEnabled():boolean{return false;}
/** Format activation is independent of metadata and terminal cleanup. */
export function assertRuntimeFormatEnabled(format:GameRuntimeFormat):void{
 if(format==='binary-v1'&&!offlineGameBinaryEnabled())
  throw new HttpError(409,'Runnable asset packages are not available yet.','offline_game_binary_unavailable');
 if(format!=='html-v1'&&format!=='binary-v1')
  throw new HttpError(422,'Unsupported runnable format.','offline_game_runtime_format');
}
export function assertRuntimeFormatSize(format:GameRuntimeFormat,bytes:number):void{
 if(format!=='html-v1'&&format!=='binary-v1')
  throw new HttpError(422,'Unsupported runnable format.','offline_game_runtime_format');
 const max=format==='html-v1'?MAX_MARKETPLACE_HTML_BYTES:MAX_MARKETPLACE_BINARY_BYTES;
 if(!Number.isSafeInteger(bytes)||bytes<1||bytes>max)
  throw new HttpError(413,'This runnable exceeds its supported size limit.','offline_game_runtime_size');
}

/** Independent from market access so retained obligations can eventually drain
 * after rollout reversal. Requires maintenance role, native scheduling and
 * provider reconciliation approval; never enable this intermediate source. */
export function offlineGameMaintenanceEnabled():boolean{return false;}
```

### [src/db-routing.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/db-routing.ts#L1-L31)

```ts
import { HttpError, type Env, type Identity } from './types.ts';

export type DatabaseMode = 'catalog' | 'fresh';
export interface DatabaseTarget {
  connectionString: string;
  mode: DatabaseMode;
}
const PUBLIC_CATALOG = new Set(['/v1/content-types','/v1/study-sets','/v1/applications','/v1/marketplace/listings']);

export function isAnonymousCatalog(method: string, path: string, identity: Identity | null): boolean {
  return method.toUpperCase()==='GET' && identity===null && PUBLIC_CATALOG.has(path);
}

/**
 * Only the verified restricted split connections are eligible for request SQL.
 * Missing/legacy/unknown modes fail closed; no privileged fallback is available.
 * Anonymous public catalog GET requests use the cache-eligible restricted reader;
 * every other operation uses the uncached, account-scoped runtime connection.
 */
export function selectDatabase(
  env: Pick<Env,'CATALOG_HYPERDRIVE'|'FRESH_HYPERDRIVE'|'DB_CONNECTION_MODE'>,
  method: string, path: string, identity: Identity | null,
): DatabaseTarget {
  if (env.DB_CONNECTION_MODE !== 'split') {
    throw new HttpError(503,'Database unavailable','database_unavailable');
  }
  const publicCatalog = isAnonymousCatalog(method,path,identity);
  const selected = publicCatalog ? env.CATALOG_HYPERDRIVE : env.FRESH_HYPERDRIVE;
  if (!selected?.connectionString) throw new HttpError(503,'Database unavailable','database_unavailable');
  return {connectionString:selected.connectionString,mode:publicCatalog?'catalog':'fresh'};
}
```
