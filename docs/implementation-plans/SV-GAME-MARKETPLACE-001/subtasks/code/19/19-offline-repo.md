# 19 · Offline application

[Isolate account changes and network recovery](../../19-workspace-lifecycle.md) · [Shared progress](../../README.md#progress)

[Offline](19-offline-repo.md) · [Backend](19-backend-repo.md) · [Supabase · no SQL](19-supabase-update.sql) · [Cloudflare](19-cloudflare.md)

[Full files for step 19](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Complete replacements**

- [src/components/ide/MarketplaceLibraryPanel.tsx](complete/src/components/ide/MarketplaceLibraryPanel.tsx.txt)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Classify every confirmation by whether the action requires connectivity. Block network mutations after disconnect. Keep local uninstall available. Preserve the workspace key and abort handling when remounting.

## Proposed source change

The diff is a proposal for this repository. Lines beginning with a minus sign are removed and lines beginning with a plus sign are added. Reconcile intervening edits in the target files.

```diff
--- a/src/components/ide/MarketplaceLibraryPanel.tsx
+++ b/src/components/ide/MarketplaceLibraryPanel.tsx
@@ -18,7 +18,7 @@
 type Tab='installed'|'owned'|'publications';
 type Props={repo:StudyRepository;owner:string;category:GameIntegrationType;tab:Tab;sourceModules:readonly GameModuleRecord[];
  installationBusy?:boolean;onChanged?:()=>void;onPlayAdventure?:(mod:GameModuleRecord)=>void;onPlayIndependent?:(mod:GameModuleRecord)=>void};
-type Confirmation={title:string;description:string;label:string;destructive?:boolean;action:()=>void};
+type Confirmation={requiresNetwork:boolean;title:string;description:string;label:string;destructive?:boolean;action:()=>void};
 type Snapshot={owned:readonly OwnedGame[];publications:readonly PublicationSummary[];installed:readonly LocalManagedInstallation[];
  intents:readonly DownloadIntent[];ownedAt:string|null;publicationsAt:string|null};
 const EMPTY:Snapshot={owned:[],publications:[],installed:[],intents:[],ownedAt:null,publicationsAt:null};
@@ -81,11 +81,11 @@
   notify((reset?'Game updated.':'Game installed.')+(result.warning?' '+result.warning:''));changed();
  });}
  function requestDownload(id:string,selection:DownloadSelection,reset:boolean){
-  if(reset)setConfirm({title:'Update installed game?',description:'A successful runtime update permanently resets this game’s local saves and progress. Completed study history and ownership remain. The old installation stays intact if the update fails.',label:'Update Game',destructive:true,action:()=>download(id,selection,true)});
+  if(reset)setConfirm({requiresNetwork:true,title:'Update installed game?',description:'A successful runtime update permanently resets this game’s local saves and progress. Completed study history and ownership remain. The old installation stays intact if the update fails.',label:'Update Game',destructive:true,action:()=>download(id,selection,true)});
   else download(id,selection,false);
  }
- function cancelDownload(id:string){setConfirm({title:'Cancel download?',description:'Discard staged download data. The current installed game and saves will not be changed.',label:'Cancel Download',destructive:true,action:()=>{void run(async(s,signal)=>{const warning=await s.cancelDownload(id,signal);notify(warning??'Download canceled.');});}});}
- function uninstall(g:LocalManagedInstallation){setConfirm({title:'Uninstall game?',description:'The installed runtime and game-local progress will be removed. Ownership and completed study history remain. Reinstallation is possible only if the publication is still available.',label:'Uninstall',destructive:true,action:()=>{void run(async s=>{const warning=await s.uninstall(g.publicationId,g.generation);notify(warning??'Game uninstalled.');changed();});}});}
+ function cancelDownload(id:string){setConfirm({requiresNetwork:true,title:'Cancel download?',description:'Discard staged download data. The current installed game and saves will not be changed.',label:'Cancel Download',destructive:true,action:()=>{void run(async(s,signal)=>{const warning=await s.cancelDownload(id,signal);notify(warning??'Download canceled.');});}});}
+ function uninstall(g:LocalManagedInstallation){setConfirm({requiresNetwork:false,title:'Uninstall game?',description:'The installed runtime and game-local progress will be removed. Ownership and completed study history remain. Reinstallation is possible only if the publication is still available.',label:'Uninstall',destructive:true,action:()=>{void run(async s=>{const warning=await s.uninstall(g.publicationId,g.generation);notify(warning??'Game uninstalled.');changed();});}});}
  function play(g:LocalManagedInstallation){void run(async(s,signal)=>{
   s.local.assertInstalledEntitlement(g.publicationId,g.generation);
   const mod=repo.getManagedLaunchProjection(owner,g.moduleId);
@@ -96,7 +96,7 @@
   if(g.category==='study_adventure')props.onPlayAdventure?.(mod);
   else if(g.category==='independent')props.onPlayIndependent?.(mod);
  });}
- function deletePublication(p:PublicationSummary){setConfirm({title:'Delete publication?',description:'The published runtime will no longer be available for new installations or updates. Your original local project and existing ownership history remain. Already installed authorized copies follow the existing access policy.',label:'Delete Publication',destructive:true,action:()=>{void run(async(s,signal)=>{await s.deletePublication(p,signal);notify('Publication deleted.');try{await s.fetchPublications(signal);await s.fetchOwned(signal);}catch{notify('Publication deleted. Fetch Publications and Fetch Games to refresh cached metadata.');}changed();});}});}
+ function deletePublication(p:PublicationSummary){setConfirm({requiresNetwork:true,title:'Delete publication?',description:'The published runtime will no longer be available for new installations or updates. Your original local project and existing ownership history remain. Already installed authorized copies follow the existing access policy.',label:'Delete Publication',destructive:true,action:()=>{void run(async(s,signal)=>{await s.deletePublication(p,signal);notify('Publication deleted.');try{await s.fetchPublications(signal);await s.fetchOwned(signal);}catch{notify('Publication deleted. Fetch Publications and Fetch Games to refresh cached metadata.');}changed();});}});}
  const refresh=()=>void run(async(s,signal)=>{
   if(tab==='publications')await s.fetchPublications(signal);else await s.fetchOwned(signal);
   notify(tab==='publications'?'Publications refreshed.':'Ownership metadata refreshed. No runtimes downloaded.');changed();
@@ -164,7 +164,13 @@
    </article>)}
   </>}
   <ConfirmDialog open={!!confirm} title={confirm?.title??''} description={confirm?.description??''} confirmLabel={confirm?.label??'Confirm'} destructive={confirm?.destructive}
-   onCancel={()=>setConfirm(null)} onConfirm={()=>{const action=confirm?.action;setConfirm(null);if(active.current&&!locked)action?.();}}/>
+   confirmDisabled={locked||Boolean(confirm?.requiresNetwork&&!online)}
+   onCancel={()=>setConfirm(null)} onConfirm={()=>{
+    if(!confirm||!active.current||locked||working.current)return;
+    if(confirm.requiresNetwork&&!online)return;
+    setConfirm(null);
+    confirm.action();
+   }}/>
   {edit&&service&&<MarketplaceMetadataDialog key={edit.publicationId} publication={edit} onClose={()=>setEdit(null)} onSave={async value=>{
    if(!active.current||working.current||!online)throw new Error('Reconnect to save publication details.');
    const c=new AbortController();abort.current=c;working.current=true;setBusy(true);
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/workspaceUi.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/workspaceUi.ts#L1-L26)

```ts
import {useEffect,useState} from 'react';
import type {StudyRepository} from '../persistence/repository';
import {getAppLifecycleCoordinator} from '../runtime/lifecycleCoordinator';

/** A same-owner repository replacement is still a different local workspace.
 * Remount operation state rather than reactivating old async closures. */
export function useMarketplaceWorkspaceKey(repo:StudyRepository|undefined,owner:string|undefined,scope:string):number{
 const [identity,setIdentity]=useState(()=>({repo,owner,scope,epoch:0}));
 if(identity.repo===repo&&identity.owner===owner&&identity.scope===scope)return identity.epoch;
 const next={repo,owner,scope,epoch:identity.epoch+1};
 setIdentity(next);
 return next.epoch;
}

/** Browser connectivity is a hint only; the existing authenticated API
 * remains authoritative. No polling, auto-fetch or new network dependency. */
export function useMarketplaceConnection():boolean{
 const [online,setOnline]=useState(()=>getAppLifecycleCoordinator().getSnapshot().online);
 useEffect(()=>{
  const lifecycle=getAppLifecycleCoordinator();
  const unsubscribe=lifecycle.subscribeState(snapshot=>setOnline(snapshot.online));
  setOnline(lifecycle.getSnapshot().online);
  return unsubscribe;
 },[]);
 return online;
}
```
