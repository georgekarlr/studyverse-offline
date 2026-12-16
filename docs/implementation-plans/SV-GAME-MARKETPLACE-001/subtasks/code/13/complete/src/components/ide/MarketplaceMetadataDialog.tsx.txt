import {useMarketplaceConnection} from '../../marketplace/workspaceUi';
import {useId,useState,type FormEvent} from 'react';
import {TopLayerDialog} from '../ui/TopLayerDialog';
import type {PublicationSummary,PublicationInput} from '../../marketplace/api';
import {editablePublicationDetails} from '../../marketplace/management';

const field='holo-card-subtle w-full rounded-xl border px-3 py-2 text-sm';
const button='holo-btn-secondary rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
export function MarketplaceMetadataDialog({publication,onClose,onSave}:{publication:PublicationSummary;onClose:()=>void;onSave:(value:PublicationInput['metadata'])=>Promise<void>}){
 const titleId=useId();
 const [value,setValue]=useState(()=>editablePublicationDetails(publication));
 const [tags,setTags]=useState(()=>publication.metadata.tags.join(', '));
 const online=useMarketplaceConnection();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const update=<K extends keyof typeof value,>(key:K,v:(typeof value)[K])=>setValue(old=>({...old,[key]:v}));
 async function submit(e:FormEvent){e.preventDefault();if(busy||!online)return;setBusy(true);setError('');
  try{await onSave({...value,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)});onClose();}
  catch(e){setError(e instanceof Error?e.message:'Unable to update publication.');}finally{setBusy(false);}
 }
 return <TopLayerDialog titleId={titleId} busy={busy} onCancel={onClose}>
  <form onSubmit={submit} className="holo-card rounded-2xl p-5 max-h-[85dvh] overflow-y-auto space-y-4">
   <h2 id={titleId} className="text-lg font-semibold">Edit Publication Details</h2>
   <p className="text-sm">Metadata changes do not replace the runtime or reset installed game saves.</p>
   {error&&<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
   {!online&&<p role="status">Reconnect to save these details. Your edits remain here.</p>}
   <fieldset disabled={busy} className="space-y-3">
    <label className="block text-xs font-medium">Title<input className={field} required maxLength={120} value={value.title} onChange={e=>update('title',e.target.value)}/></label>
    <label className="block text-xs font-medium">Description<textarea className={field} required maxLength={12000} rows={4} value={value.description} onChange={e=>update('description',e.target.value)}/></label>
    <label className="block text-xs font-medium">Tags<input className={field} required value={tags} onChange={e=>setTags(e.target.value)}/></label>
    <label className="block text-xs font-medium">YouTube gameplay URL<input className={field} required type="url" value={value.youtubeUrl} onChange={e=>update('youtubeUrl',e.target.value)}/></label>
    <label className="block text-xs font-medium">Visibility<select className={field} value={value.visibility} onChange={e=>update('visibility',e.target.value==='public'?'public':'private')}><option value="private">Only me</option><option value="public">Public</option></select></label>
    <p className="text-xs">Public is publication metadata for Online discovery when available. It does not enable public browsing or purchases in Offline.</p>
    <label className="block text-xs font-medium">Version label<input className={field} readOnly value={value.versionLabel}/></label>
    <label className="block text-xs font-medium">Release notes<textarea className={field} readOnly rows={3} value={value.releaseNotes}/></label>
    <p className="text-xs">Version and release notes change only with a runtime update.</p>
    <p className="text-xs">Free publication.</p>
   </fieldset>
   <div className="flex justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={onClose}>Cancel</button><button className="holo-btn-primary rounded-xl px-3 py-2 text-sm font-semibold" disabled={busy||!online} type="submit">{busy?'Saving…':'Save Details'}</button></div>
  </form>
 </TopLayerDialog>;
}
