# 14 · Offline application

[Separate Owned Games from installed copies](../../14-owned-games.md) · [Shared progress](../../README.md#progress)

[Offline](14-offline-repo.md) · [Backend](14-backend-repo.md) · [Supabase SQL](14-supabase-update.sql) · [Cloudflare](14-cloudflare.md)

[Full files for step 14](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Keep the existing whole-snapshot refresh and state derivation. A partial page cannot replace a complete cached result. Compare the selected publication against the current installation when offering Update.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/domain.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/domain.ts#L76-L98)

```ts
export function deriveOwnedGameState(game: OwnedGame, installation: ManagedInstallation | null): OwnedGameState {
  if (installation && (!sameMarketplaceIdentity(game, installation) || installation.category !== game.category)) {
    return 'inconsistent';
  }
  if (game.entitlement !== 'active' || game.availability === 'suspended') return 'restricted';
  if (game.availability !== 'available' || !game.runtime) return 'unavailable';
  if (!isRuntimeFingerprint(game.runtime) || (installation && !isRuntimeFingerprint(installation.runtime))) {
    return 'inconsistent';
  }
  if (!installation) return 'not_installed';
  if (sameRuntime(game.runtime, installation.runtime)) return 'installed';
  if (game.runtime.revision > installation.runtime.revision) return 'update_available';
  // A stale cache or divergent hash must not cause a downgrade or automatic replacement.
  return 'inconsistent';
}

export function listCategoryOwnedGames(
  accountId: string,
  category: GameIntegrationType,
  games: readonly OwnedGame[],
): OwnedGame[] {
  return games.filter(game => game.accountId === accountId && game.category === category);
}
```

### [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/localStore.ts#L152-L189)

```ts
 readOwned(){return this.readCache<OwnedGame>('owned');}
 readPublications(){return this.readCache<PublicationSummary>('publications');}
 /** Replace the entire cache only after every page succeeds. Stale responses
  * and concurrent refreshes never overwrite a newer committed snapshot.
  */
 private async refresh<T extends {publicationId:string}>(kind:CacheKind,load:(cursor:string|null)=>Promise<MarketplacePage<T>>):Promise<Cache<T>>{
  const previous=this.readCache<T>(kind);
  const items:T[]=[];const seen=new Set<string>();const cursors=new Set<string>();
  let cursor:string|null=null;
  do{
   this.requireWorkspace();
   const page=await load(cursor);
   for(const item of page.items){
    if(seen.has(item.publicationId)||items.length>=10000)throw new Error('Marketplace metadata changed or exceeds the local page budget.');
    seen.add(item.publicationId);items.push(item);
   }
   cursor=page.nextCursor;
   if(cursor!==null){if(cursors.has(cursor)||cursors.size>=100)throw new Error('Marketplace pagination is inconsistent.');cursors.add(cursor);}
  }while(cursor!==null);
  this.requireWorkspace();
  const snapshot:Cache<T>={generation:crypto.randomUUID(),fetchedAt:now(),items};
  await this.sqlite.runInTransaction(db=>{
   const current=one(db,'SELECT generation FROM marketplace_metadata_cache WHERE account_id=? AND kind=?',[this.owner,kind]);
   if((current?.generation??null)!==(previous?.generation??null))throw new Error('A newer marketplace refresh is available.');
   db.run(`INSERT INTO marketplace_metadata_cache(account_id,kind,generation,fetched_at,items_json) VALUES(?,?,?,?,?)
    ON CONFLICT(account_id,kind) DO UPDATE SET generation=excluded.generation,fetched_at=excluded.fetched_at,items_json=excluded.items_json`,
    [this.owner,kind,snapshot.generation,snapshot.fetchedAt,JSON.stringify(snapshot.items)]);
  });
  return snapshot;
 }
 fetchOwned(api:MarketplaceApi,signal?:AbortSignal){
  if(api.owner!==this.owner)throw new Error('Account changed.');
  return this.refresh('owned',cursor=>api.owned(cursor,signal));
 }
 fetchPublications(api:MarketplaceApi,signal?:AbortSignal){
  if(api.owner!==this.owner)throw new Error('Account changed.');
  return this.refresh('publications',cursor=>api.publications(cursor,signal));
 }
```
