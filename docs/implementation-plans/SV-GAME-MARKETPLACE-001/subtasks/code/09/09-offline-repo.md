# 09 · Offline application

[Register isolated Cloudflare maintenance](../../09-maintenance.md) · [Shared progress](../../README.md#progress)

[Offline](09-offline-repo.md) · [Backend](09-backend-repo.md) · [Supabase SQL](09-supabase-update.sql) · [Cloudflare](09-cloudflare.md)

[Full files for step 09](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

The application does not initiate scheduled cleanup. Distinguish a completed publication receipt with pending cleanup from an interrupted upload.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/transferDriver.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/transferDriver.ts#L43-L52)

```ts
export function assertCommittedPublicationReceipt(status:TransferStatusReceipt,target:TransferTarget):void{
 assertReceipt(status,target);
 if(!['publish','publish_update'].includes(target.operation)||status.operation!==target.operation||
    !['complete','cleanup'].includes(status.status)||status.acknowledgedBytes!==target.runtime.byteLength)
  throw new Error('The publication completion receipt is inconsistent.');
}

/** Resume from server-acknowledged bytes using the same immutable, tested blob.
 * Pause = abort current request and retain the journal. No automatic update.
 */
```
