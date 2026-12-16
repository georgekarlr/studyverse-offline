# 23 · Offline application

[Sequence database, Worker and client activation](../../23-release-order.md) · [Shared progress](../../README.md#progress)

[Offline](23-offline-repo.md) · [Backend](23-backend-repo.md) · [Supabase SQL](23-supabase-update.sql) · [Cloudflare](23-cloudflare.md)

[Full files for step 23](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Keep the client controls off until the compatible backend and database are available. Binary compatibility is a separate decision and remains off in the example.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/releasePolicy.ts#L1-L7)

```ts
/** Keep incomplete marketplace UI and routes inaccessible until the product
 * and existing account/backend release dependencies are complete. */
export function marketplaceUiEnabled():boolean{return false;}

/** Separate format gate: do not enable without matching server validation,
 * negotiated format contract, quota and native release compatibility. */
export function marketplaceBinaryPackageEnabled():boolean{return false;}
```
