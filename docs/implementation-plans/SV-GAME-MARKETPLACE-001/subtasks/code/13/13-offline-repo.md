# 13 · Offline application

[Complete My Publications in each category](../../13-my-publications.md) · [Shared progress](../../README.md#progress)

[Offline](13-offline-repo.md) · [Backend](13-backend-repo.md) · [Supabase SQL](13-supabase-update.sql) · [Cloudflare](13-cloudflare.md)

[Full files for step 13](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Complete replacements**

- [src/components/ide/MarketplaceMetadataDialog.tsx](complete/src/components/ide/MarketplaceMetadataDialog.tsx.txt)

**Target** [studyverse-offline / main](https://github.com/georgekarlr/studyverse-offline/tree/main) · [Source snapshot 6d1b835](https://github.com/georgekarlr/studyverse-offline/tree/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36)

Use the existing connectivity hook inside the editor. Keep typed values during disconnection. Leave the parent mutation guard in place. The service passes the expected generation on metadata edits.

## Proposed source change

The diff is a proposal for this repository. Lines beginning with a minus sign are removed and lines beginning with a plus sign are added. Reconcile intervening edits in the target files.

```diff
--- a/src/components/ide/MarketplaceMetadataDialog.tsx
+++ b/src/components/ide/MarketplaceMetadataDialog.tsx
@@ -1,3 +1,4 @@
+import {useMarketplaceConnection} from '../../marketplace/workspaceUi';
 import {useId,useState,type FormEvent} from 'react';
 import {TopLayerDialog} from '../ui/TopLayerDialog';
 import type {PublicationSummary,PublicationInput} from '../../marketplace/api';
@@ -9,9 +10,10 @@
  const titleId=useId();
  const [value,setValue]=useState(()=>editablePublicationDetails(publication));
  const [tags,setTags]=useState(()=>publication.metadata.tags.join(', '));
+ const online=useMarketplaceConnection();
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const update=<K extends keyof typeof value,>(key:K,v:(typeof value)[K])=>setValue(old=>({...old,[key]:v}));
- async function submit(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');
+ async function submit(e:FormEvent){e.preventDefault();if(busy||!online)return;setBusy(true);setError('');
   try{await onSave({...value,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)});onClose();}
   catch(e){setError(e instanceof Error?e.message:'Unable to update publication.');}finally{setBusy(false);}
  }
@@ -20,6 +22,7 @@
    <h2 id={titleId} className="text-lg font-semibold">Edit Publication Details</h2>
    <p className="text-sm">Metadata changes do not replace the runtime or reset installed game saves.</p>
    {error&&<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
+   {!online&&<p role="status">Reconnect to save these details. Your edits remain here.</p>}
    <fieldset disabled={busy} className="space-y-3">
     <label className="block text-xs font-medium">Title<input className={field} required maxLength={120} value={value.title} onChange={e=>update('title',e.target.value)}/></label>
     <label className="block text-xs font-medium">Description<textarea className={field} required maxLength={12000} rows={4} value={value.description} onChange={e=>update('description',e.target.value)}/></label>
@@ -32,7 +35,7 @@
     <p className="text-xs">Version and release notes change only with a runtime update.</p>
     <p className="text-xs">Free publication.</p>
    </fieldset>
-   <div className="flex justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={onClose}>Cancel</button><button className="holo-btn-primary rounded-xl px-3 py-2 text-sm font-semibold" disabled={busy} type="submit">{busy?'Saving…':'Save Details'}</button></div>
+   <div className="flex justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={onClose}>Cancel</button><button className="holo-btn-primary rounded-xl px-3 py-2 text-sm font-semibold" disabled={busy||!online} type="submit">{busy?'Saving…':'Save Details'}</button></div>
   </form>
  </TopLayerDialog>;
 }
```

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/marketplace/management.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/management.ts#L116-L132)

```ts
 async function editPublication(p:PublicationSummary,metadata:PublicationInput['metadata'],signal?:AbortSignal){
  if(p.creatorAccountId!==owner||p.status!=='published')throw new Error('Refresh My Publications.');
  await api.editMetadata(p.publicationId,p.metadataGeneration,normalizePublicationDetails(metadata),signal);
 }
 async function deletePublication(p:PublicationSummary,signal?:AbortSignal){
  if(p.creatorAccountId!==owner||p.status==='deleted')throw new Error('Refresh My Publications.');
  await api.deletePublication(p.publicationId,signal);
 }
 const initialCleanupWarning=await cleanup();
 return {local,fetchOwned,fetchPublications,runDownload,cancelDownload,uninstall,editPublication,deletePublication,cleanup,initialCleanupWarning};
}
export type MarketplaceManagement=Awaited<ReturnType<typeof openMarketplaceManagement>>;
export function editablePublicationDetails(p:PublicationSummary):PublicationInput['metadata']{
 const m=p.metadata;
 return {title:m.title,description:m.description,tags:m.tags,youtubeUrl:'https://www.youtube.com/watch?v='+m.youtubeVideoId,
  visibility:m.visibility,pricing:m.pricing,versionLabel:m.versionLabel,releaseNotes:m.releaseNotes};
}
```

### [src/marketplace/publicationDetails.ts](https://github.com/georgekarlr/studyverse-offline/blob/6d1b835d95b0bb70bd8a3c9dfb89a7a2ed711c36/src/marketplace/publicationDetails.ts#L31-L40)

```ts
export function normalizePublicationDetails(value:Details):Details{
 if(value.visibility!=='private'&&value.visibility!=='public')throw new Error('Choose a visibility.');
 if(value.pricing.kind!=='free')throw new Error('Paid publication is not available.');
 if(value.tags.length<1||value.tags.length>12)throw new Error('Enter 1 to 12 tags.');
 const tags=value.tags.map(t=>bounded(t,'Tag',40,true));
 if(new Set(tags.map(t=>t.toLowerCase())).size!==tags.length)throw new Error('Tags must be unique.');
 return {title:bounded(value.title,'Title',120,true),description:bounded(value.description,'Description',12000),
  tags,youtubeUrl:canonicalPublicationVideo(value.youtubeUrl),visibility:value.visibility,pricing:{kind:'free'},
  versionLabel:bounded(value.versionLabel,'Version',80,true),releaseNotes:bounded(value.releaseNotes,'Release notes',6000)};
}
```
