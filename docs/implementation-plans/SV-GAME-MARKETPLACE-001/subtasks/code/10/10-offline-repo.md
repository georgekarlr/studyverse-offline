# 10 · Offline application

[Seal the exact creator runnable](../../10-prepare-runnable.md) · [Shared progress](../../README.md#progress)

[Offline](10-offline-repo.md) · [Backend](10-backend-repo.md) · [Supabase · no SQL](10-supabase-update.sql) · [Cloudflare](10-cloudflare.md)

[Full files for step 10](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Complete replacements**

- [src/marketplace/publicationPreparation.ts](complete/src/marketplace/publicationPreparation.ts.txt)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Apply the managed-identity check at the shared preparation boundary so entry from any editor follows the same policy. Keep the digest and confirmation bound to the saved artifact.

## Proposed source change

The diff is a proposal for this repository. Lines beginning with a minus sign are removed and lines beginning with a plus sign are added. Reconcile intervening edits in the target files.

```diff
--- a/src/marketplace/publicationPreparation.ts
+++ b/src/marketplace/publicationPreparation.ts
@@ -62,7 +62,7 @@
  */
 export async function preparePublication(repo:StudyRepository,owner:string,module:GameModuleRecord):Promise<PublicationPreparation>{
  const workspace=await repo.openMarketplaceLocalStore(owner);
- if(module.is_builtin||module.is_compiled_app||module.portable_package||isReservedMarketplaceModuleId(module.id)||module.framework!=='vanilla')
+ if(module.is_builtin||module.is_compiled_app||module.portable_package||isReservedMarketplaceModuleId(module.id)||repo.isProtectedGameModule(module.id)||module.framework!=='vanilla')
   throw new Error('Choose a saved editable Vanilla game project.');
  const token=repo.verifyDisplayedModuleToken(module);
  if(token.universalRevision){
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/persistence/repository.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/persistence/repository.ts#L446-L448)

```ts
  isProtectedGameModule(moduleId:string):boolean{
    return isProtectedMarketplaceModuleId(this.sqlite.raw,moduleId);
  }
```

### [src/marketplace/preparedRuntime.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/preparedRuntime.ts#L37-L65)

```ts
export async function sealPreparedRuntime(category: GameIntegrationType, bytes: Blob): Promise<PreparedRuntime> {
  if (!Number.isSafeInteger(bytes.size) || bytes.size <= 0) throw new Error('The runnable application is empty or invalid.');
  return Object.freeze({ category, bytes, sha256: await sha256Blob(bytes), byteLength: bytes.size });
}

/** Called by the IDE only after the creator completes Live Test of this exact artifact. */
export function recordLiveTestConfirmation(prepared: PreparedRuntime): LiveTestConfirmation {
  return Object.freeze({
    category: prepared.category,
    sha256: prepared.sha256,
    byteLength: prepared.byteLength,
    confirmedAt: new Date().toISOString(),
  });
}

export function matchesLiveTest(prepared: PreparedRuntime, confirmation: LiveTestConfirmation | null): boolean {
  return confirmation !== null
    && prepared.category === confirmation.category
    && prepared.sha256 === confirmation.sha256
    && prepared.byteLength === confirmation.byteLength
    && prepared.bytes.size === prepared.byteLength;
}

/** Revalidate actual bytes at submission, not on each gameplay frame. */
export async function assertSubmissionRuntime(prepared: PreparedRuntime, confirmation: LiveTestConfirmation | null): Promise<void> {
  if (!matchesLiveTest(prepared, confirmation) || await sha256Blob(prepared.bytes) !== prepared.sha256) {
    throw new Error('Live Test the current runnable application before submitting it.');
  }
}
```
