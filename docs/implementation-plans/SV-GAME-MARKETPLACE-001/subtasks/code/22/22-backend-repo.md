# 22 · Backend Worker

[Resolve native packaging and hosting gaps](../../22-native-readiness.md) · [Shared progress](../../README.md#progress)

[Offline](22-offline-repo.md) · [Backend](22-backend-repo.md) · [Supabase · no SQL](22-supabase-update.sql) · [Cloudflare](22-cloudflare.md)

[Full files for step 22](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Leave existing Worker deployment ownership and native controls unchanged. No extra service or new deployment target is required. The request routing contract stays in force.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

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
