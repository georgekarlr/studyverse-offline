# 18 · Offline application

[Connect all four launch and teardown paths](../../18-category-launch.md) · [Shared progress](../../README.md#progress)

[Offline](18-offline-repo.md) · [Backend](18-backend-repo.md) · [Supabase · no SQL](18-supabase-update.sql) · [Cloudflare](18-cloudflare.md)

[Full files for step 18](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Resolve access and generation again at launch. Reuse the Practice selection hook for Standard and Session. Pass the resolved projection to the existing Adventure and Independent launch paths. Hold the lease until accepted work drains.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/launch.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/launch.ts#L32-L68)

```ts
export async function resolveManagedLaunch(repo:StudyRepository,owner:string,selected:GameModuleRecord,
 category:GameIntegrationType,signal?:AbortSignal):Promise<ResolvedManagedLaunch>{
 assertLaunchActive(signal);
 if(!isReservedMarketplaceModuleId(selected.id)||selected.game_type!==category)
  throw new Error('Invalid managed game selection.');
 const access=await assertExistingAccountAccess(owner);
 assertLaunchActive(signal);
 await repo.assertManagedWorkspaceDurable(owner);
 assertLaunchActive(signal);
 const store=await repo.openMarketplaceLocalStore(owner);
 assertLaunchActive(signal);
 const installed=store.getInstallationForModule(selected.id);
 const projection=repo.getManagedLaunchProjection(owner,selected.id);
 if(!installed||!projection||installed.category!==category||projection.game_type!==category||
    JSON.stringify({...selected,compiled_html:undefined})!==JSON.stringify(projection))
  throw new Error('The managed game changed. Select the current installation.');
 const assertCurrent=()=>{
  assertLaunchActive(signal);
  store.assertInstalledEntitlement(installed.publicationId,installed.generation);
  const current=repo.getManagedLaunchProjection(owner,selected.id);
  if(!current||JSON.stringify(current)!==JSON.stringify(projection))
   throw new Error('The managed game changed. Reopen the current installation.');
 };
 const recheck=async()=>{
  assertLaunchActive(signal);
  await assertExistingAccountAccess(owner,access);
  assertLaunchActive(signal);
  await repo.assertManagedWorkspaceDurable(owner);
  assertCurrent();
 };
 assertCurrent();
 const bytes=await store.readInstalledRuntime(installed.publicationId,installed.generation,assertCurrent);
 assertCurrent();
 const parsed=await inspectInstallableRuntime(bytes,installed.descriptor,installed.runtime,signal);
 await recheck();
 return {...(parsed.kind==='package'?{module:projection,preparedPackage:{...parsed.package,assetSource:guardManagedAssetSource(parsed.package.assetSource,assertCurrent,signal)}}:{module:{...projection,compiled_html:parsed.html}}),generation:installed.generation,assertCurrent,recheck};
}
```

### [src/marketplace/useManagedPracticeLaunch.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/useManagedPracticeLaunch.ts#L13-L32)

```ts
export function useManagedPracticeLaunch(repo:StudyRepository,owner:string,module:GameModuleRecord|null,visit:string|null):Result{
 const [entry,setEntry]=useState<Entry|null>(null);
 const key=visit&&module&&repo.isProtectedGameModule(module.id)?JSON.stringify([visit,module.id,module.updated_at]):null;
 useEffect(()=>{
  if(!key||!module){setEntry(null);return;}
  setEntry(null);
  let active=true;
  const controller=new AbortController();
  void resolveManagedLaunch(repo,owner,module,'standard_study',controller.signal).then(
   launch=>{if(active)setEntry({repo,owner,key,selection:module,result:{launch}});},
   error=>{if(active)setEntry({repo,owner,key,selection:module,result:{error:error instanceof Error?error.message:'Unable to prepare installed game.'}});}
  );
  return()=>{active=false;controller.abort();};
 },[repo,owner,key,module]);
 if(!key)return {kind:'plain'};
 if(entry?.repo!==repo||entry.owner!==owner||entry.key!==key||entry.selection!==module)return {kind:'loading'};
 if('error'in entry.result)return {kind:'error',message:entry.result.error};
 try{entry.result.launch.assertCurrent();return {kind:'ready',module:entry.result.launch.module,preparedPackage:entry.result.launch.preparedPackage};}
 catch(error){return {kind:'error',message:error instanceof Error?error.message:'Managed game changed.'};}
}
```

### [src/marketplace/playbackTeardown.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/playbackTeardown.ts#L13-L47)

```ts
export function createManagedPlaybackTeardown():ManagedPlaybackTeardown{
 const coordinators=new Set<LaunchGenerationCoordinator>();
 const pending=new Set<Promise<void>>();
 let closed=false,drain:Promise<void>|undefined;
 function track<T>(work:Promise<T>):Promise<T>{
  const task=Promise.resolve(work).then(()=>{},()=>{});
  pending.add(task);
  void task.then(()=>pending.delete(task));
  return work;
 }
 function dispose(coordinator:LaunchGenerationCoordinator){
  track(coordinator.disposeAll());
 }
 return {
  get closed(){return closed;},
  register(coordinator){
   if(closed){dispose(coordinator);return ()=>{};}
   coordinators.add(coordinator);
   return ()=>{
    if(coordinators.delete(coordinator))dispose(coordinator);
   };
  },
  track,
  close(){
   if(drain)return drain;
   closed=true;
   // Abort synchronously before waiting for already accepted setup/cleanup.
   for(const coordinator of coordinators)dispose(coordinator);
   coordinators.clear();
   drain=(async()=>{
    while(pending.size)await Promise.all([...pending]);
   })();
   return drain;
  },
 };
```
