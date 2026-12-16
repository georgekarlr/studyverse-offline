# 06 · Backend Worker

[Connect publication and ownership routes](../../06-authenticated-api.md) · [Shared progress](../../README.md#progress)

[Offline](06-offline-repo.md) · [Backend](06-backend-repo.md) · [Supabase SQL](06-supabase-update.sql) · [Cloudflare](06-cloudflare.md)

[Full files for step 06](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Keep the membership check before dispatch. Reuse the existing authenticated namespace for metadata, reconciliation and publication. Route-specific code must never derive creator identity from JSON.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/index.ts#L89-L99)

```ts
  if(offlineGamePath&&!offlineGameAccountingEnabled())throw new HttpError(503,'Game marketplace is not available yet.','offline_game_unavailable');
  retiredSocialRoute(path);
  // One database client per request, closed before return: no leaked IO context.
  const db = new Client({ connectionString: selectDatabase(env, method, path, identity).connectionString, connectionTimeoutMillis: 6000, query_timeout: 9000 });
  await db.connect();
  try {
    if(offlineGamePath){
      if(!identity)throw new HttpError(401,'Authentication required','unauthorized');
      await requireMembership(db,identity.id);
      return await handleOfflineGameMarketplace(request,env,db,identity,path,method);
    }
```

### [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/routes.ts#L45-L80)

```ts
export async function handleOfflineGameMarketplace(request:Request,env:Env,db:Client,identity:Identity,path:string,method:string):Promise<Response>{
 if(!offlineGameAccountingEnabled())throw new HttpError(503,'Game marketplace is not available yet.','offline_game_unavailable');
 if(!identity)throw new HttpError(401,'Authentication required','unauthorized');
 const url=new URL(request.url),suffix=path.slice(ROOT.length);
 const quota=createLockedGameQuotaReader(accountStorageSnapshot,offlineGameAccountingEnabled);
 if(method==='GET'&&(suffix==='/publications'||suffix==='/owned')){
  const limit=takeLimit(url.searchParams.get('limit'),100),cursor=pageCursor(url.searchParams.get('cursor'));
  return json(await (suffix==='/publications'?listOwnGamePublications:listOwnedOfflineGames)(db,identity,limit,cursor));
 }
 if(method==='POST'&&suffix==='/requests/abandon'){
  const b=await body(request);
  return json(await reconcileAbandonedRequest(db,identity,b.requestKey));
 }
 const update=/^\/publications\/([^/]+)\/update$/.exec(suffix);
 if(method==='POST'&&(suffix==='/publications'||update)){
  const b=await body(request);
  return json(await beginGamePublication(db,identity,{
   publicationId:update?requireUuid(update[1]):null,expectedBaseRevision:integer(b.expectedBaseRevision),
   expectedMetadataGeneration:b.expectedMetadataGeneration===null?null:integer(b.expectedMetadataGeneration),
   requestKey:str(b.requestKey),metadata:b.metadata,descriptor:b.descriptor,runtime:b.runtime,
  },quota),201);
 }
 const publication=/^\/publications\/([^/]+)$/.exec(suffix);
 if(publication&&method==='PATCH'){
  const b=await body(request);
  return json(await editGamePublicationMetadata(db,identity,requireUuid(publication[1]),integer(b.expectedMetadataGeneration),b.metadata));
 }
 if(publication&&method==='DELETE'){
  await deleteOwnGamePublication(db,identity,requireUuid(publication[1]));return json({deleted:true});
 }
 const install=/^\/owned\/([^/]+)\/install$/.exec(suffix);
 if(install&&method==='POST'){
  const b=await body(request);
  return json(await beginOwnedGameDownload(db,identity,{publicationId:requireUuid(install[1]),expectedRevision:integer(b.expectedRevision),
   installedRevision:integer(b.installedRevision),requestKey:str(b.requestKey)}),201);
 }
```
