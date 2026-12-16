# 12 · Offline application

[Finish IDE submission and pending drafts](../../12-ide-submission.md) · [Shared progress](../../README.md#progress)

[Offline](12-offline-repo.md) · [Backend](12-backend-repo.md) · [Supabase · no SQL](12-supabase-update.sql) · [Cloudflare](12-cloudflare.md)

[Full files for step 12](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Complete replacements**

- [src/components/ide/PendingPublicationPanel.tsx](complete/src/components/ide/PendingPublicationPanel.tsx.txt)
- [src/components/ide/PublicationDialog.tsx](complete/src/components/ide/PublicationDialog.tsx.txt)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Use the existing confirmation dialog for both remote cancellation and local discard. Notify the parent only on a committed outcome. Keep the pending intent visible after a lost reply.

## Proposed source change

The diff is a proposal for this repository. Lines beginning with a minus sign are removed and lines beginning with a plus sign are added. Reconcile intervening edits in the target files.

```diff
--- a/src/components/ide/PendingPublicationPanel.tsx
+++ b/src/components/ide/PendingPublicationPanel.tsx
@@ -46,7 +46,7 @@
     if(action==='resume'){
      if(!d.input||!d.confirmation||d.outcome)throw new Error('This preparation must be opened in the IDE.');
      const result=await s.submit(d,d.input.metadata,(done,total)=>{if(mounted.current)setProgress({done,total});},c.signal);
-     if(mounted.current){setNotice(result.outcome?'Publication committed. Fetch Publications to refresh.':'Submission saved.');onChanged?.();}
+     if(mounted.current){setNotice(result.outcome?'Publication committed. Fetch Publications to refresh.':'Submission saved.');if(result.outcome)onChanged?.();}
     }else if(action==='cancel'){
      const result=await s.cancel(d,c.signal);
      if(mounted.current){setNotice(result?.outcome?'Publication was already committed. Fetch Publications to refresh.':'Submission canceled.');if(result?.outcome)onChanged?.();}
--- a/src/components/ide/PublicationDialog.tsx
+++ b/src/components/ide/PublicationDialog.tsx
@@ -1,5 +1,6 @@
 import {useEffect,useId,useRef,useState} from 'react';
 import type {FormEvent} from 'react';
+import {ConfirmDialog} from '../ui/ConfirmDialog';
 import {TopLayerDialog} from '../ui/TopLayerDialog';
 import {PublicationLiveTest} from './PublicationLiveTest';
 import type {StudyRepository} from '../../persistence/repository';
@@ -31,6 +32,7 @@
 function ScopedPublicationDialog({owner,repo,module,destination=NEW,initialMetadata,onClose,onPublished}:Props){
  const online=useMarketplaceConnection();
  const titleId=useId();
+ const [decision,setDecision]=useState<'cancel'|'discard'|null>(null);
  const [store,setStore]=useState<PublicationDraftStore|null>(null);
  const [draft,setDraft]=useState<PublicationDraft|null>(null);
  const [metadata,setMetadata]=useState<Metadata>(()=>initialMetadata??defaults(module));
@@ -105,7 +107,7 @@
   });
  }
  function cancel(){
-  if(!online||!store||!draft?.input||draft.outcome||!window.confirm('Cancel this publication transfer? The saved editable project and any existing published version will be kept.'))return;
+  if(!online||!store||!draft?.input||draft.outcome)return;
   void run(async()=>{
    const abort=new AbortController();controller.current=abort;
    const result=await store.cancel(draft,abort.signal);
@@ -144,7 +146,7 @@
     {draft.outcome?<div className="holo-card-subtle rounded-xl p-4 space-y-2">
      <h3 className="font-semibold">Publication committed</h3>
      <p className="text-sm">Version {draft.outcome.runtime.revision} is committed. {draft.outcome.status==='cleanup'?'Previous runtime cleanup is pending.':''}</p>
-     <button type="button" className={secondary} disabled={busy} onClick={discard}>Clear Local Preparation</button>
+     <button type="button" className={secondary} disabled={busy} onClick={()=>setDecision('discard')}>Clear Local Preparation</button>
     </div>:<>
      {!draft.confirmation&&matchesDestination&&<section className="space-y-3">
       <h3 className="font-semibold">Live Test prepared game</h3>
@@ -177,14 +179,29 @@
       <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary} disabled={busy||!online||!draft.confirmation}>{busy?'Submitting…':frozen?'Resume Submission':'Publish Game'}</button>
        {busy&&controller.current&&progress&&<button type="button" className={secondary} onClick={()=>controller.current?.abort()}>Pause Transfer</button>}
-       {draft.input&&!draft.outcome&&<button type="button" className={secondary} disabled={busy||!online} onClick={cancel}>Cancel Submission</button>}
-       {!frozen&&<button type="button" className={secondary} disabled={busy} onClick={discard}>Discard Preparation</button>}
+       {draft.input&&!draft.outcome&&<button type="button" className={secondary} disabled={busy||!online} onClick={()=>setDecision('cancel')}>Cancel Submission</button>}
+       {!frozen&&<button type="button" className={secondary} disabled={busy} onClick={()=>setDecision('discard')}>Discard Preparation</button>}
       </div>
      </form>}
-     {!matchesDestination&&!frozen&&<button type="button" className={secondary} disabled={busy} onClick={discard}>Discard Preparation</button>}
-     {!matchesDestination&&draft.input&&!draft.outcome&&<button type="button" className={secondary} disabled={busy||!online} onClick={cancel}>Cancel Previous Submission</button>}
+     {!matchesDestination&&!frozen&&<button type="button" className={secondary} disabled={busy} onClick={()=>setDecision('discard')}>Discard Preparation</button>}
+     {!matchesDestination&&draft.input&&!draft.outcome&&<button type="button" className={secondary} disabled={busy||!online} onClick={()=>setDecision('cancel')}>Cancel Previous Submission</button>}
     </>}
    </>}
   </div>
+  <ConfirmDialog open={decision!==null} destructive
+   title={decision==='cancel'?'Cancel submission?':'Clear preparation?'}
+   description={decision==='cancel'
+    ?'Reconcile the saved request and cancel it if still pending. Your project and published version stay available.'
+    :'Remove only the locally prepared copy. Your editable project and published version stay available.'}
+   confirmLabel={decision==='cancel'?'Cancel Submission':'Clear Preparation'}
+   confirmDisabled={busy||(decision==='cancel'&&!online)}
+   onCancel={()=>setDecision(null)}
+   onConfirm={()=>{
+    const action=decision;
+    setDecision(null);
+    if(!draft||working.current)return;
+    if(action==='cancel')cancel();
+    if(action==='discard'&&(!draft.input||draft.outcome))discard();
+   }}/>
  </TopLayerDialog>;
 }
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/publicationDrafts.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/publicationDrafts.ts#L115-L147)

```ts
 async function confirm(draft:PublicationDraft):Promise<PublicationDraft>{
  if(draft.input||draft.outcome)conflict();
  await assertPublicationSourceCurrent(repo,draft.projectId,draft.sourceFingerprint);
  // Called by the trusted preview UI only after the creator runs this exact artifact.
  const confirmation=recordLiveTestConfirmation(draft.prepared);
  await assertSubmissionRuntime(draft.prepared,confirmation);
  return change(draft,{confirmation});
 }
 async function submit(draft:PublicationDraft,metadata:PublicationInput['metadata'],progress:TransferProgress,signal?:AbortSignal):Promise<PublicationDraft>{
  return exclusive(draft,current=>submitCurrent(current,metadata,progress,signal));
 }
 async function submitCurrent(draft:PublicationDraft,metadata:PublicationInput['metadata'],progress:TransferProgress,signal?:AbortSignal):Promise<PublicationDraft>{
  if(draft.outcome)return draft;
  let current=draft;
  if(!current.input){
   await assertSubmissionRuntime(draft.prepared,draft.confirmation);
   await assertPublicationSourceCurrent(repo,current.projectId,current.sourceFingerprint);
   // Freeze the intent before ANY network write. Retries reuse the same key and fields.
   current=await change(current,{input:{expectedBaseRevision:current.destination.expectedBaseRevision,
    expectedMetadataGeneration:current.destination.expectedMetadataGeneration,requestKey:current.requestKey,
    metadata:normalizePublicationDetails(metadata),descriptor:current.descriptor}});
  }
  const api=createMarketplaceApi(owner);
  if(!current.target){
   const r=await startPublication(api,current.destination.publicationId,current.input!,current.prepared,current.confirmation,signal);
   const target:TransferTarget={accountId:owner,publicationId:r.publicationId,sessionId:r.transferId,
    operation:current.destination.publicationId===null?'publish':'publish_update',runtime:r.runtime};
   current=await change(current,{target});
  }
  const receipt=await continuePublication(api,current.target!,current.prepared,current.confirmation,progress,signal);
  if(!sameRuntime(receipt.runtime,current.target!.runtime))conflict();
  return change(current,{outcome:receipt});
 }
```
