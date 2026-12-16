# 20 · Offline application

[Finish keyboard, narrow-screen and progress states](../../20-accessible-layout.md) · [Shared progress](../../README.md#progress)

[Offline](20-offline-repo.md) · [Backend](20-backend-repo.md) · [Supabase · no SQL](20-supabase-update.sql) · [Cloudflare](20-cloudflare.md)

[Full files for step 20](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Complete replacements**

- [src/components/ide/GameModuleLibrary.tsx](complete/src/components/ide/GameModuleLibrary.tsx.txt)
- [src/components/ide/PublicationDialog.tsx](complete/src/components/ide/PublicationDialog.tsx.txt)
- [src/components/ide/PendingPublicationPanel.tsx](complete/src/components/ide/PendingPublicationPanel.tsx.txt)
- [src/components/ide/MarketplaceLibraryPanel.tsx](complete/src/components/ide/MarketplaceLibraryPanel.tsx.txt)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Apply after the dialog changes in 12 and the confirmation changes in 19. This patch connects the view controls, labels cards, makes the picker scrollable and exposes Pause before the first progress report. Keep existing layout tokens. Retain the full accessibility requirements in the parent task.

## Proposed source change

Apply after the changes in 12, 13 and 19. The diff is a proposal for this repository. Lines beginning with a minus sign are removed and lines beginning with a plus sign are added. Reconcile intervening edits in the target files.

```diff
--- a/src/components/ide/GameModuleLibrary.tsx
+++ b/src/components/ide/GameModuleLibrary.tsx
@@ -72,6 +72,7 @@
   onStartNewGame,
 }: GameModuleLibraryProps) {
   const [publicationTarget,setPublicationTarget]=React.useState<{module:GameModuleRecord;repo:StudyRepository;owner:string;category:string;epoch:number}|null>(null);
+  const viewId=React.useId();
   const [marketplaceTab,setMarketplaceTab]=React.useState<'installed'|'owned'|'publications'>('installed');
   const category=independentLibrary?'independent':adventureLibrary?'study_adventure':sessionLibrary?'study_session':'standard_study';
   const marketplace=marketplaceUiEnabled()&&marketplaceContext;
@@ -79,8 +80,9 @@
   return (
     <div className="space-y-4">
       {marketplace&&<div role="group" aria-label="Game library views" className="holo-card rounded-2xl p-2 flex flex-wrap gap-2">
-        {([{id:'installed',label:'Installed Modules'},{id:'owned',label:'Owned Games'},{id:'publications',label:'My Publications'}] as const).map(item=><button key={item.id} type="button" aria-pressed={marketplaceTab===item.id} className={(marketplaceTab===item.id?'holo-btn-primary':'holo-btn-secondary')+' rounded-xl px-3 py-2 text-sm font-semibold'} onClick={()=>setMarketplaceTab(item.id)}>{item.label}</button>)}
+        {([{id:'installed',label:'Installed Modules'},{id:'owned',label:'Owned Games'},{id:'publications',label:'My Publications'}] as const).map(item=><button key={item.id} type="button" aria-controls={viewId} aria-pressed={marketplaceTab===item.id} className={(marketplaceTab===item.id?'holo-btn-primary':'holo-btn-secondary')+' rounded-xl px-3 py-2 text-sm font-semibold'} onClick={()=>setMarketplaceTab(item.id)}>{item.label}</button>)}
       </div>}
+      <div id={viewId} className="contents">
       {marketplace&&<React.Suspense fallback={<p role="status" className="text-sm">Opening game library…</p>}>
         <MarketplaceLibraryPanel key={marketplace.owner+':'+category} {...marketplace} category={category} tab={marketplaceTab} sourceModules={modules} installationBusy={installationBusy} onPlayAdventure={onPlayAdventure} onPlayIndependent={onPlayIndependent}/>
       </React.Suspense>}
@@ -389,6 +391,7 @@
         )}
       </div>
       </>}
+      </div>
       {marketplaceUiEnabled()&&marketplaceContext&&publicationTarget&&publicationTarget.repo===marketplaceContext.repo&&publicationTarget.owner===marketplaceContext.owner&&publicationTarget.category===category&&publicationTarget.epoch===workspaceEpoch&&(
         <React.Suspense fallback={<p role="status" className="text-sm">Opening publication workspace…</p>}>
           <PublicationDialog key={marketplaceContext.owner+':'+publicationTarget.module.id} {...marketplaceContext}
--- a/src/components/ide/PublicationDialog.tsx
+++ b/src/components/ide/PublicationDialog.tsx
@@ -42,6 +42,7 @@
  const [error,setError]=useState('');
  const [preview,setPreview]=useState(false);
  const [previewStatus,setPreviewStatus]=useState<'starting'|'ready'|'failed'>('starting');
+ const [upload,setUpload]=useState<'idle'|'active'|'pausing'>('idle');
  const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
  const mounted=useRef(false);
  const working=useRef(false);
@@ -77,7 +78,7 @@
    }catch{/* Retain the displayed journal; do not invent a successful outcome. */}
   }finally{
    working.current=false;controller.current=null;
-   if(mounted.current)setBusy(false);
+   if(mounted.current){setBusy(false);setUpload('idle');setProgress(null);}
   }
  }
  function prepare(){
@@ -102,6 +103,7 @@
   const value={...metadata,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)};
   void run(async()=>{
    const abort=new AbortController();controller.current=abort;
+   setUpload('active');setProgress(null);
    const saved=await store.submit(draft,value,(done,total)=>{if(mounted.current)setProgress({done,total});},abort.signal);
    if(mounted.current){setDraft(saved);if(saved.outcome)onPublished?.();}
   });
@@ -172,13 +174,15 @@
        <p className="text-xs">Free publication. Paid publication is not available.</p>
       </fieldset>
       {frozen&&<p className="text-xs">Submission details are locked for this transfer. Resume using the same runnable and request.</p>}
-      {progress&&<div className="space-y-1">
-       <progress className="w-full" value={progress.done} max={progress.total}/>
-       <p className="text-xs" role="status">{mb(progress.done)} / {mb(progress.total)} acknowledged</p>
+      {upload!=='idle'&&<div className="space-y-1">
+       <progress aria-label={'Upload '+module.name} className="w-full" value={progress?.done} max={progress?.total}/>
+       <p className="text-xs" role="status">{progress?mb(progress.done)+' / '+mb(progress.total)+' acknowledged':'Starting upload…'}</p>
       </div>}
       <div className="flex flex-wrap gap-2">
-       <button type="submit" className={primary} disabled={busy||!online||!draft.confirmation}>{busy?'Submitting…':frozen?'Resume Submission':'Publish Game'}</button>
-       {busy&&controller.current&&progress&&<button type="button" className={secondary} onClick={()=>controller.current?.abort()}>Pause Transfer</button>}
+       <button type="submit" className={primary} disabled={busy||!online||!draft.confirmation}>{upload==='active'?'Submitting…':frozen?'Resume Submission':'Publish Game'}</button>
+       {upload!=='idle'&&<button type="button" className={secondary} disabled={upload==='pausing'}
+        onClick={()=>{setUpload('pausing');controller.current?.abort();}}>
+        {upload==='pausing'?'Pausing…':'Pause Transfer'}</button>}
        {draft.input&&!draft.outcome&&<button type="button" className={secondary} disabled={busy||!online} onClick={()=>setDecision('cancel')}>Cancel Submission</button>}
        {!frozen&&<button type="button" className={secondary} disabled={busy} onClick={()=>setDecision('discard')}>Discard Preparation</button>}
       </div>
--- a/src/components/ide/PendingPublicationPanel.tsx
+++ b/src/components/ide/PendingPublicationPanel.tsx
@@ -24,6 +24,8 @@
  const [loading,setLoading]=useState(true),[loadAttempt,setLoadAttempt]=useState(0);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [confirm,setConfirm]=useState<{item:PublicationDraftSummary;action:Action}|null>(null);
+ const [resuming,setResuming]=useState<string|null>(null);
+ const [pausing,setPausing]=useState(false);
  const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
  const mounted=useRef(false),working=useRef(false),abort=useRef<AbortController|null>(null);
  useEffect(()=>{
@@ -38,6 +40,7 @@
   if((action==='resume'||action==='cancel')&&!online){setError('Reconnect to manage this submission.');return;}
   const s=store,c=new AbortController();abort.current=c;working.current=true;
   setBusy(true);setError('');setNotice('');
+  setResuming(action==='resume'&&item?item.title:null);setPausing(false);
   try{
    if(item&&action){
     const d=await s.read(item.projectId);
@@ -56,7 +59,7 @@
   finally{
    try{const list=await s.list();if(mounted.current)setItems(list);}
    catch{if(mounted.current)setError('Unable to refresh the saved submission list.');}
-   working.current=false;abort.current=null;if(mounted.current){setBusy(false);setProgress(null);}
+   working.current=false;abort.current=null;if(mounted.current){setBusy(false);setProgress(null);setResuming(null);}
   }
  }
  const visible=items.filter(d=>d.descriptor.category===category),locked=disabled||busy||!store,networkLocked=locked||!online;
@@ -66,9 +69,14 @@
   <p className="text-xs">Resume or cancel a saved transfer even when its original editable project is unavailable.</p>
   {error&&<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
   {notice&&<p role="status" className="text-sm">{notice}</p>}
-  {progress&&<div><progress aria-label="Submission progress" className="w-full" value={progress.done} max={progress.total}/><p className="text-xs" role="status">{progress.done.toLocaleString()} / {progress.total.toLocaleString()} bytes acknowledged</p><button className={btn} type="button" onClick={()=>abort.current?.abort()}>Pause Transfer</button></div>}
+  {resuming!==null&&<div>
+   <progress aria-label={'Upload '+resuming} className="w-full" value={progress?.done} max={progress?.total}/>
+   <p role="status">{pausing?'Pausing…':progress?progress.done+' / '+progress.total+' bytes acknowledged':'Resuming…'}</p>
+   <button className={btn} type="button" disabled={pausing}
+    onClick={()=>{setPausing(true);abort.current?.abort();}}>Pause Transfer</button>
+  </div>}
   {loading?<p role="status" className="text-xs">Loading saved submissions…</p>:store&&!visible.length&&<p className="text-xs">No saved submissions in this category.</p>}
-  {visible.map(d=><article key={d.generation} className="holo-card rounded-xl p-3 space-y-2">
+  {visible.map(d=><article aria-label={d.title} key={d.generation} className="holo-card rounded-xl p-3 space-y-2">
    <h4 className="text-sm font-semibold break-words">{d.title}</h4>
    <p className="text-xs">{d.outcome?'Publication committed':d.submitted?'Submission saved':d.tested?'Live Test confirmed; open saved project to submit':'Prepared; open saved project to Live Test'} · {(d.byteLength/1048576).toFixed(2)} MiB</p>
    <div className="flex flex-wrap gap-2">
--- a/src/components/ide/MarketplaceLibraryPanel.tsx
+++ b/src/components/ide/MarketplaceLibraryPanel.tsx
@@ -50,6 +50,8 @@
  const [confirm,setConfirm]=useState<Confirmation|null>(null),[edit,setEdit]=useState<PublicationSummary|null>(null);
  const [choose,setChoose]=useState<PublicationSummary|null>(null),[sourceId,setSourceId]=useState('');
  const [update,setUpdate]=useState<{publication:PublicationSummary;source:GameModuleRecord}|null>(null);
+ const [downloading,setDownloading]=useState<string|null>(null);
+ const [pausing,setPausing]=useState(false);
  const [progress,setProgress]=useState<{id:string;done:number;total:number}|null>(null);
  const active=useRef(false),working=useRef(false),abort=useRef<AbortController|null>(null);
  const chooseId=useId();
@@ -65,7 +67,7 @@
   const s=service,c=new AbortController();abort.current=c;working.current=true;setBusy(true);setError('');setNotice('');
   try{await work(s,c.signal);}
   catch(e){if(active.current)setError(c.signal.aborted?'Transfer paused. Resume when ready.':e instanceof Error?e.message:'Marketplace operation failed.');}
-  finally{working.current=false;abort.current=null;if(active.current){try{sync(s);}catch{setError('Local marketplace state could not be refreshed. Reopen the library.');}setBusy(false);setProgress(null);}}
+  finally{working.current=false;abort.current=null;if(active.current){try{sync(s);}catch{setError('Local marketplace state could not be refreshed. Reopen the library.');}setBusy(false);setProgress(null);setDownloading(null);}}
  }
  const locked=busy||Boolean(props.installationBusy)||!service;
  const networkLocked=locked||!online;
@@ -77,6 +79,8 @@
  function notify(text:string){if(active.current)setNotice(text);}
  function changed(){if(active.current)onChanged?.();}
  function download(id:string,selection:DownloadSelection,reset:boolean){void run(async(s,signal)=>{
+  setDownloading(owned.find(g=>g.publicationId===id)?.metadata.title??'Game');
+  setPausing(false);
   const result=await s.runDownload(id,selection,reset,(done,total)=>{if(active.current)setProgress({id,done,total});},signal);
   notify((reset?'Game updated.':'Game installed.')+(result.warning?' '+result.warning:''));changed();
  });}
@@ -113,9 +117,14 @@
   {!online&&<p role="status" className="holo-card-subtle rounded-xl p-3 text-xs">Offline. Cached metadata and local installations remain available. Fetching, transfers and publication changes require a connection.</p>}
   {error&&<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
   {notice&&<p role="status" className="text-sm">{notice}</p>}
-  {progress&&<div className="holo-card rounded-xl p-3 space-y-2"><progress aria-label="Download progress" className="w-full" value={progress.done} max={progress.total}/><p className="text-xs" role="status">{mb(progress.done)} / {mb(progress.total)} stored</p><button type="button" className={btn} onClick={()=>abort.current?.abort()}>Pause Transfer</button></div>}
+  {downloading!==null&&<div className="holo-card rounded-xl p-3 space-y-2">
+   <progress aria-label={'Download '+downloading} className="w-full" value={progress?.done} max={progress?.total}/>
+   <p role="status">{pausing?'Pausing…':progress?mb(progress.done)+' / '+mb(progress.total)+' stored':'Starting download…'}</p>
+   <button type="button" className={btn} disabled={pausing}
+    onClick={()=>{setPausing(true);abort.current?.abort();}}>Pause Transfer</button>
+  </div>}
   {tab==='owned'&&<>
-   {intents.map(intent=><article key={intent.requestKey} className="holo-card rounded-xl p-4 space-y-2">
+   {intents.map(intent=><article aria-label={owned.find(g=>g.publicationId===intent.publicationId)?.metadata.title??'Pending transfer'} key={intent.requestKey} className="holo-card rounded-xl p-4 space-y-2">
     <h3 className="font-semibold">{owned.find(g=>g.publicationId===intent.publicationId)?.metadata.title??'Pending game transfer'}</h3>
     <p className="text-xs">Pending {intent.installedRevision?'update':'installation'} · {mb(intent.runtime.byteLength)}</p>
     <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={networkLocked||!isSupportedRuntime(intent.runtime)} onClick={()=>requestDownload(intent.publicationId,{runtime:intent.runtime,generation:intent.expectedInstallGeneration},Boolean(intent.installedRevision))}>Resume</button><button type="button" className={btn} disabled={networkLocked} onClick={()=>cancelDownload(intent.publicationId)}>Cancel Transfer</button></div>
@@ -123,7 +132,7 @@
    {!owned.length&&!intents.length&&<p className="holo-card rounded-xl p-4 text-sm">No owned games in this category. Fetch Games refreshes existing account ownership; it does not browse a public catalog or acquire new games.</p>}
    {owned.map(game=>{
     const local=installed.find(i=>i.publicationId===game.publicationId)??null,state=deriveOwnedGameState(game,local),pending=intents.some(i=>i.publicationId===game.publicationId);
-    return <article key={game.publicationId} className="holo-card rounded-2xl p-4 space-y-3"><h3 className="font-semibold break-words">{game.metadata.title}</h3>
+    return <article aria-label={game.metadata.title} key={game.publicationId} className="holo-card rounded-2xl p-4 space-y-3"><h3 className="font-semibold break-words">{game.metadata.title}</h3>
      <p className="text-xs">Version {game.metadata.versionLabel}{game.runtime?' · '+mb(game.runtime.byteLength):''} · {game.metadata.visibility==='private'?'Private':'Public'}</p>
      <p className="text-xs font-medium">{({not_installed:'Not installed',installed:'Installed',update_available:'Update available',unavailable:'No longer available for download',restricted:'Access restricted',inconsistent:'Refresh required'} as const)[state]}</p>
      <Details metadata={game.metadata}/>
@@ -138,7 +147,7 @@
     const formatAvailable=isSupportedRuntime(g.runtime);
     const playable=Boolean(projection&&formatAvailable&&game&&game.entitlement==='active'&&(game.availability==='available'||game.availability==='deleted'));
     const canPlay=g.category==='study_adventure'?Boolean(props.onPlayAdventure):g.category==='independent'?Boolean(props.onPlayIndependent):false;
-    return <article key={g.generation} className="holo-card rounded-2xl p-4 space-y-2">
+    return <article aria-label={game?.metadata.title??projection?.name??'Managed game'} key={g.generation} className="holo-card rounded-2xl p-4 space-y-2">
      <h3 className="font-semibold break-words">{game?.metadata.title??projection?.name??'Managed game'}</h3>
      <p className="text-xs">Installed revision {g.runtime.revision} · {mb(g.runtime.byteLength)} · {!formatAvailable?'Runtime format temporarily unavailable':playable?'Authorized':'Access unavailable'}</p>
      {game&&<Details metadata={game.metadata}/>}
@@ -153,7 +162,7 @@
   {tab==='publications'&&<>
    <PendingPublicationPanel repo={repo} owner={owner} category={category} disabled={locked} onChanged={changed}/>
    {!publications.length&&<p className="holo-card rounded-xl p-4 text-sm">No cached publications in this category. Submit a saved game from the library or fetch your publications.</p>}
-   {publications.map(p=><article key={p.publicationId} className="holo-card rounded-2xl p-4 space-y-3">
+   {publications.map(p=><article aria-label={p.metadata.title} key={p.publicationId} className="holo-card rounded-2xl p-4 space-y-3">
     <h3 className="font-semibold break-words">{p.metadata.title}</h3><p className="text-xs">{p.status==='published'?'Published':p.status==='draft'?'Draft':p.status==='deleted'?'Deleted':'Suspended'} · {p.metadata.visibility==='private'?'Only me':'Public'} · {p.metadata.versionLabel}</p>
     <Details metadata={p.metadata}/>
     <div className="flex flex-wrap gap-2">
@@ -182,11 +191,11 @@
     changed();
    }finally{working.current=false;abort.current=null;if(active.current)setBusy(false);}
   }}/>}
-  {choose&&<TopLayerDialog titleId={chooseId} onCancel={()=>setChoose(null)}><div className="holo-card rounded-2xl p-5 space-y-4">
+  {choose&&<TopLayerDialog titleId={chooseId} onCancel={()=>setChoose(null)}><div className="holo-card rounded-2xl p-5 space-y-4 max-h-[85dvh] overflow-y-auto break-words">
    <h2 id={chooseId} className="font-semibold">Choose saved project for update</h2><p className="text-sm">Prepare and Live Test a new runnable for {choose.metadata.title}. The published version remains available until replacement succeeds.</p>
    <select aria-label="Saved project" className="holo-card-subtle rounded-xl w-full px-3 py-2 text-sm" value={sourceId} onChange={e=>setSourceId(e.target.value)}><option value="">Select a saved project</option>{sourceCandidates.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>
    {!sourceCandidates.length&&<p className="text-xs">Save a compatible editable project in the IDE first.</p>}
-   <div className="flex justify-end gap-2"><button type="button" className={btn} onClick={()=>setChoose(null)}>Cancel</button><button type="button" className={primary} disabled={!sourceId} onClick={()=>{const source=sourceCandidates.find(m=>m.id===sourceId);if(source&&choose.runtime){setUpdate({publication:choose,source});setChoose(null);}}}>Prepare Update</button></div>
+   <div className="flex flex-wrap justify-end gap-2"><button type="button" className={btn} onClick={()=>setChoose(null)}>Cancel</button><button type="button" className={primary} disabled={!sourceId} onClick={()=>{const source=sourceCandidates.find(m=>m.id===sourceId);if(source&&choose.runtime){setUpdate({publication:choose,source});setChoose(null);}}}>Prepare Update</button></div>
   </div></TopLayerDialog>}
   {update&&update.publication.runtime&&<PublicationDialog owner={owner} repo={repo} module={update.source}
    destination={{publicationId:update.publication.publicationId,expectedBaseRevision:update.publication.runtime.revision,expectedMetadataGeneration:update.publication.metadataGeneration}}
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/components/ui/TopLayerDialog.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/components/ui/TopLayerDialog.tsx#L1-L30)

```tsx
import { useEffect, useRef, type ReactNode } from 'react';

/** Native top-layer modal, independent of IDE and shell stacking contexts. */
export function TopLayerDialog({ titleId, onCancel, children, busy = false, compact = false }: {
  titleId: string;
  onCancel: () => void;
  children: ReactNode;
  busy?: boolean;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-modal="true"
      className={`app-top-layer-dialog m-auto w-[calc(100%-1.5rem)] ${compact ? 'max-w-md' : 'max-w-2xl'} rounded-2xl border-0 bg-transparent p-0 backdrop:bg-slate-950/70`}
      onCancel={e => { e.preventDefault(); if (!busy) onCancel(); }}
    >
      {children}
    </dialog>
  );
}
```
