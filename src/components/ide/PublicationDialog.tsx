import {GameId,MarketplaceTitle} from './GameIdentity';
import {MarketplaceTransferPanel} from './MarketplaceTransferPanel';
import {useEffect,useId,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {TopLayerDialog} from '../ui/TopLayerDialog';
import {PublicationLiveTest} from './PublicationLiveTest';
import type {StudyRepository} from '../../persistence/repository';
import type {GameModuleRecord} from '../../types/study';
import {publicationSizeWarning} from '../../marketplace/runtimeLimits';
import {preparePublication} from '../../marketplace/publicationPreparation';
import {openPublicationDrafts,type PublicationDestination,type PublicationDraft,type PublicationDraftStore} from '../../marketplace/publicationDrafts';
import type {PublicationInput} from '../../marketplace/api';
import {useMarketplaceConnection,useMarketplaceWorkspaceKey} from '../../marketplace/workspaceUi';

const NEW:PublicationDestination={publicationId:null,expectedBaseRevision:0,expectedMetadataGeneration:null};
type Metadata=PublicationInput['metadata'];
const secondary='holo-btn-secondary rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-50';
const primary='holo-btn-primary rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
const inputClass='holo-card-subtle w-full rounded-xl border px-3 py-2 text-sm';
const mb=(bytes:number)=>(bytes/(1024*1024)).toFixed(2)+' MiB';

function defaults(module:GameModuleRecord):Metadata{
 return {title:module.name,description:module.description,tags:[],youtubeUrl:'',visibility:'private',pricing:{kind:'free'},versionLabel:'1.0.0',releaseNotes:'Initial release'};
}

type Props={
 owner:string;repo:StudyRepository;module:GameModuleRecord;destination?:PublicationDestination;initialMetadata?:Metadata;onClose:()=>void;onPublished?:()=>void;
};
export function PublicationDialog(props:Props){
 const destination=props.destination??NEW;
 const key=useMarketplaceWorkspaceKey(props.repo,props.owner,JSON.stringify([props.module.id,destination.publicationId,destination.expectedBaseRevision,destination.expectedMetadataGeneration]));
 return <ScopedPublicationDialog key={key} {...props}/>;
}
function ScopedPublicationDialog({owner,repo,module,destination=NEW,initialMetadata,onClose,onPublished}:Props){
 const online=useMarketplaceConnection();
 const titleId=useId();
 const [decision,setDecision]=useState<'cancel'|'discard'|null>(null);
 const [store,setStore]=useState<PublicationDraftStore|null>(null);
 const [draft,setDraft]=useState<PublicationDraft|null>(null);
 const [metadata,setMetadata]=useState<Metadata>(()=>initialMetadata??defaults(module));
 const [tags,setTags]=useState(()=>initialMetadata?.tags.join(', ')??'');
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [preview,setPreview]=useState(false);
 const [previewStatus,setPreviewStatus]=useState<'starting'|'ready'|'failed'>('starting');
 const [uploading,setUploading]=useState(false);
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
 const mounted=useRef(false);
 const working=useRef(false);
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>{
  mounted.current=true;
  let active=true;
  void openPublicationDrafts(repo,owner).then(async service=>{
   const saved=await service.read(module.id);
   if(!active)return;
   setStore(service);setDraft(saved);
   const details=saved?.input?.metadata??saved?.rejectedDetails;
   if(details){setMetadata(details);setTags(details.tags.join(', '));}
   setLoading(false);
  }).catch(e=>{if(active){setError(e instanceof Error?e.message:'Unable to open publication workspace.');setLoading(false);}});
  return()=>{active=false;mounted.current=false;controller.current?.abort();};
 },[repo,owner,module.id]);
 const matchesDestination=!draft||(draft.destination.publicationId===destination.publicationId
  &&draft.destination.expectedBaseRevision===destination.expectedBaseRevision
  &&draft.destination.expectedMetadataGeneration===destination.expectedMetadataGeneration);
 const frozen=Boolean(draft?.input);
 const sizeWarning=draft&&!draft.outcome&&!frozen?publicationSizeWarning(draft.prepared.byteLength):null;
 const update=<K extends keyof Metadata,>(key:K,value:Metadata[K])=>setMetadata(old=>({...old,[key]:value}));
 async function run(work:()=>Promise<void>){
  if(!mounted.current||working.current||!store)return;
  working.current=true;setBusy(true);setError('');
  try{await work();}
  catch(e){
   if(!mounted.current)return;
   const paused=controller.current?.signal.aborted;
   setError(paused?'Upload paused. Resume with this account when ready.':e instanceof Error?e.message:'Publication operation failed.');
   try{
    const saved=await store.read(module.id);
    if(mounted.current){setDraft(saved);if(saved?.outcome&&!draft?.outcome){setError('');onPublished?.();}if(saved?.input){setMetadata(saved.input.metadata);setTags(saved.input.metadata.tags.join(', '));}}
   }catch{/* Retain the displayed journal; do not invent a successful outcome. */}
  }finally{
   working.current=false;controller.current=null;
   if(mounted.current){setBusy(false);setUploading(false);setProgress(null);}
  }
 }
 function prepare(){
  if(!store)return;
  void run(async()=>{
   const preparation=await preparePublication(repo,owner,module);
   if(!mounted.current)return;
   const saved=await store.create(preparation,destination,draft?.generation??null);
   if(mounted.current){setDraft(saved);setPreview(false);setPreviewStatus('starting');setProgress(null);}
  });
 }
 function confirm(){
  if(!draft||!store||previewStatus!=='ready')return;
  void run(async()=>{
   const saved=await store.confirm(draft);
   if(mounted.current){setDraft(saved);setPreview(false);}
  });
 }
 function submit(event:FormEvent){
  event.preventDefault();
  if(!online||!store||!draft?.confirmation||draft.outcome||!matchesDestination||decision)return;
  const value={...metadata,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)};
  void run(async()=>{
   const abort=new AbortController();controller.current=abort;
   setUploading(true);setProgress(null);
   const saved=await store.submit(draft,value,(done,total)=>{if(mounted.current)setProgress({done,total});},abort.signal);
   if(mounted.current){setDraft(saved);if(saved.outcome)onPublished?.();}
  });
 }
 function cancel(){
  if(!online||!store||!draft?.input||draft.outcome)return;
  void run(async()=>{
   const abort=new AbortController();controller.current=abort;
   const result=await store.cancel(draft,abort.signal);
   if(mounted.current){setDraft(result);setPreview(false);setProgress(null);if(result?.outcome)onPublished?.();}
  });
 }
 function discard(){
  if(!store||!draft)return;
  void run(async()=>{
   await store.discard(draft);
   if(mounted.current){setDraft(null);setPreview(false);setProgress(null);setMetadata(initialMetadata??defaults(module));setTags(initialMetadata?.tags.join(', ')??'');}
  });
 }
 return <TopLayerDialog titleId={titleId} onCancel={onClose} busy={busy}>
  <div className="holo-card max-h-[85dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 space-y-4">
   <header className="flex items-start justify-between gap-3">
    <div><h2 id={titleId} className="text-lg font-semibold">{destination.publicationId?'Publish Game Update':'Submit to Marketplace'}</h2>
     <p className="text-sm text-slate-600 dark:text-slate-300 break-words">{module.name}</p></div>
    <button type="button" className={secondary} disabled={busy} onClick={onClose}>Close</button>
   </header>
   <p className="text-xs text-slate-600 dark:text-slate-300">Only the playable game and its packaged assets are submitted. Your editable project and study history stay local.</p>
   {!online&&<p role="status" className="holo-card-subtle rounded-xl p-3 text-xs">Offline. Prepare and preview locally. Connect to publish, resume or cancel a submission.</p>}
   {error&&<p role="alert" className="rounded-xl border border-rose-400 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
   {loading?<p role="status">Loading saved publication…</p>:!store?null:!draft?(
    <div className="holo-card-subtle rounded-xl p-4 space-y-3">
     <h3 className="font-semibold text-sm">Prepare runnable</h3>
     <p className="text-sm">Prepare Game automatically includes assets from your saved project. Open Live Test and confirm this version before publishing.</p>
     <button className={primary} disabled={busy} type="button" onClick={prepare}>{busy?'Preparing…':'Prepare Game'}</button>
    </div>
   ):<>
    <div className="holo-card-subtle rounded-xl p-3 text-sm flex flex-wrap justify-between gap-2">
     <span>Prepared runnable · {mb(draft.prepared.byteLength)}</span>
     <span>{draft.confirmation?'Live Test confirmed':'Live Test required'}</span>
    </div>
    {sizeWarning&&<p role="alert" className="text-sm text-amber-800 dark:text-amber-300">{sizeWarning}</p>}
    {!matchesDestination?<p role="alert" className="text-sm">This saved preparation belongs to a different publication or version. Finish its existing workflow or discard it before preparing another version.</p>:null}
    {draft.outcome?<div className="holo-card-subtle rounded-xl p-4 space-y-2">
     <h3 className="font-semibold">Publication committed</h3>
     <GameId id={draft.outcome.publicationId}/>
     <p className="text-sm">Version {draft.outcome.runtime.revision} is committed. {draft.outcome.status==='cleanup'?'Previous runtime cleanup is pending.':''}</p>
     <button type="button" className={secondary} disabled={busy} onClick={()=>setDecision('discard')}>Clear Local Preparation</button>
    </div>:<>
     {!draft.confirmation&&matchesDestination&&<section className="space-y-3">
      <h3 className="font-semibold">Live Test prepared game</h3>
      {!preview?<button className={primary} type="button" disabled={busy} onClick={()=>{setPreviewStatus('starting');setPreview(true);}}>Open Live Test</button>:<>
       <PublicationLiveTest key={draft.generation} draft={draft} onStatus={setPreviewStatus}/>
       <p className="text-xs" role="status">{previewStatus==='ready'?'Runtime started. Check the gameplay before confirming.':previewStatus==='failed'?'Live Test failed. Prepare a corrected game.':'Waiting for the runtime to start…'}</p>
       <button className={primary} type="button" disabled={busy||previewStatus!=='ready'} onClick={confirm}>Confirm I Tested This Runnable</button>
      </>}
     </section>}
     {matchesDestination&&<form className="space-y-3" onSubmit={submit}>
      <fieldset disabled={busy||frozen||!draft.confirmation} className="space-y-3">
       <h3 className="font-semibold text-sm">Publication details</h3>
       <MarketplaceTitle className={inputClass} value={metadata.title}
        taken={!busy && !frozen && !!draft.rejectedDetails && draft.rejectedDetails.title===metadata.title.trim()}
        onChange={title=>{update('title',title);if(draft.rejectedDetails)setError('');}}/>
       <label className="block text-xs font-medium">Description<textarea className={inputClass} rows={3} required maxLength={12000} value={metadata.description} onChange={e=>update('description',e.target.value)}/></label>
       <label className="block text-xs font-medium">Tags (comma separated)<input className={inputClass} required value={tags} onChange={e=>setTags(e.target.value)}/></label>
       <label className="block text-xs font-medium">YouTube gameplay URL<input className={inputClass} type="url" required value={metadata.youtubeUrl} onChange={e=>update('youtubeUrl',e.target.value)}/></label>
       <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-xs font-medium">Visibility<select className={inputClass} value={metadata.visibility} onChange={e=>update('visibility',e.target.value==='public'?'public':'private')}><option value="private">Only me</option><option value="public">Public</option></select></label>
        <p className="text-xs">Public games can appear in Marketplace → Offline Games. Only me keeps the listing private. Both require a unique title.</p>
        <label className="block text-xs font-medium">Version<input className={inputClass} required maxLength={80} value={metadata.versionLabel} onChange={e=>update('versionLabel',e.target.value)}/></label>
       </div>
       <label className="block text-xs font-medium">Release notes<textarea className={inputClass} required maxLength={6000} rows={3} value={metadata.releaseNotes} onChange={e=>update('releaseNotes',e.target.value)}/></label>
       <p className="text-xs">Free publication. Paid publication is not available.</p>
      </fieldset>
      {frozen&&<p className="text-xs">Submission details are locked for this transfer. Resume using the same runnable and request.</p>}
      {uploading&&<MarketplaceTransferPanel direction="Upload" game={module.name} progress={progress}
       onPause={()=>controller.current?.abort()}/>}
      <div className="flex flex-wrap gap-2">
       <button type="submit" className={primary} disabled={busy||!online||!draft.confirmation||Boolean(sizeWarning)}>{uploading?'Submitting…':frozen?'Resume Submission':'Publish Game'}</button>
       {draft.input&&!draft.outcome&&<button type="button" className={secondary} disabled={busy||!online} onClick={()=>setDecision('cancel')}>Cancel Submission</button>}
       {!frozen&&<button type="button" className={secondary} disabled={busy} onClick={()=>setDecision('discard')}>Discard Preparation</button>}
      </div>
     </form>}
     {!matchesDestination&&!frozen&&<button type="button" className={secondary} disabled={busy} onClick={()=>setDecision('discard')}>Discard Preparation</button>}
     {!matchesDestination&&draft.input&&!draft.outcome&&<button type="button" className={secondary} disabled={busy||!online} onClick={()=>setDecision('cancel')}>Cancel Previous Submission</button>}
    </>}
   </>}
  </div>
  <ConfirmDialog open={decision!==null} destructive
   title={decision==='cancel'?'Cancel submission?':'Clear preparation?'}
   description={decision==='cancel'
    ?'Cancel the submission if it is still pending. This keeps your editable project and any published version.'
    :'Remove only the locally prepared copy. Your editable project and published version stay available.'}
   confirmLabel={decision==='cancel'?'Cancel Submission':'Clear Preparation'}
   confirmDisabled={busy||(decision==='cancel'&&!online)}
   onCancel={()=>setDecision(null)}
   onConfirm={()=>{
    const action=decision;
    setDecision(null);
    if(!draft||working.current)return;
    if(action==='cancel')cancel();
    if(action==='discard'&&(!draft.input||draft.outcome))discard();
   }}/>
 </TopLayerDialog>;
}
