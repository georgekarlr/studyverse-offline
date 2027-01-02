import {PublicationWaitPanel} from './PublicationWaitPanel';
import type {PublicationWait} from '../../marketplace/publicationWait';
import {GamePlatformBadge,GamePlatformDetails} from './GamePlatformDetails';
import {WEB_TARGET} from '../../marketplace/gamePlatform';
import {GamePricingFields} from './GamePricingFields';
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
import {MarketplaceApiError,type PublicationInput,type TransferReceipt} from '../../marketplace/api';
import {normalizeListingFields,normalizePublicationDetails} from '../../marketplace/publicationDetails';
import {PublicationSteps,PublicationReview,type PublicationStep} from './PublicationSteps';
import {useMarketplaceConnection,useMarketplaceWorkspaceKey} from '../../marketplace/workspaceUi';

const NEW:PublicationDestination={publicationId:null,expectedBaseRevision:0,expectedMetadataGeneration:null};
type Metadata=PublicationInput['metadata'];
const secondary='holo-btn-secondary rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-50';
const primary='holo-btn-primary rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
const inputClass='holo-card-subtle mt-1 w-full rounded-xl border px-3 py-2 text-sm';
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
 const [step,setStep]=useState<PublicationStep>(0);
 const [waiting,setWaiting]=useState<PublicationWait|null>(null);
 const [receipt,setReceipt]=useState<TransferReceipt|null>(null);
 const body=useRef<HTMLDivElement>(null);
 const updating=destination.publicationId!==null;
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
   setStep(saved?.input?4:saved?.confirmation?2:saved?1:0);
   const details=saved?.input?.metadata??saved?.recoveredDetails??saved?.rejectedDetails;
   if(details){setMetadata(details);setTags(details.tags.join(', '));}
   if(saved?.recoveredDetails)setError('The previous upload ended. Review the saved details to submit this game again.');
   setLoading(false);
  }).catch(e=>{if(active){setError(e instanceof Error?e.message:'Unable to open publication workspace.');setLoading(false);}});
  return()=>{active=false;mounted.current=false;controller.current?.abort();};
 },[repo,owner,module.id]);
 const matchesDestination=!draft||(draft.destination.publicationId===destination.publicationId
  &&draft.destination.expectedBaseRevision===destination.expectedBaseRevision
  &&draft.destination.expectedMetadataGeneration===destination.expectedMetadataGeneration);
 const frozen=Boolean(draft?.input);
 useEffect(()=>{
  if(!loading&&body.current){
   body.current.scrollTop=0;
   body.current.focus({preventScroll:true});
  }
 },[step,loading,receipt]);
 function go(next:PublicationStep){
  setPreview(false);setError('');setStep(next);
 }
 function completed(result:TransferReceipt){
  setReceipt(result);setDraft(null);setPreview(false);onPublished?.();
 }
 function advance(event:FormEvent){
  event.preventDefault();
  if(busy||frozen||!draft?.confirmation)return;
  try{
   const input={...metadata,tags:tags.split(',').map(t=>t.trim()).filter(Boolean)};
   const normalized=step===2?{...input,...normalizeListingFields(input)}:normalizePublicationDetails(input);
   setMetadata(normalized);setTags(normalized.tags.join(', '));go(step===2?3:4);
  }catch(e){
   setError(e instanceof Error?e.message:'Check your publication details.');
   if(body.current)body.current.scrollTop=0;
  }
 }
 const sizeWarning=draft&&!draft.outcome&&!frozen?publicationSizeWarning(draft.prepared.byteLength):null;
 const update=<K extends keyof Metadata,>(key:K,value:Metadata[K])=>setMetadata(old=>({...old,[key]:value}));
 async function run(work:()=>Promise<void>){
  if(!mounted.current||working.current||!store)return;
  working.current=true;setBusy(true);setError('');
  try{await work();}
  catch(e){
   if(!mounted.current)return;
   const paused=controller.current?.signal.aborted;
   setError(paused?'Submission paused. Choose Resume Submission when ready.':e instanceof Error?e.message:'Publication operation failed.');
   try{
    const saved=await store.read(module.id);
    if(mounted.current){
     setDraft(saved);
     if(!saved)setStep(0);
     else if(saved.input){setStep(4);setMetadata(saved.input.metadata);setTags(saved.input.metadata.tags.join(', '));}
     else if(saved.recoveredDetails){setStep(2);setMetadata(saved.recoveredDetails);setTags(saved.recoveredDetails.tags.join(', '));}
     else if(e instanceof MarketplaceApiError&&e.code==='game_title_taken')setStep(2);
     if(body.current)body.current.scrollTop=0;
    }
   }catch{/* Retain the displayed journal; do not invent a successful outcome. */}
  }finally{
   working.current=false;controller.current=null;
   if(mounted.current){setBusy(false);setUploading(false);setWaiting(null);setProgress(null);}
  }
 }
 function prepare(){
  if(!store)return;
  void run(async()=>{
   const preparation=await preparePublication(repo,owner,module);
   if(!mounted.current)return;
   const saved=await store.create(preparation,destination,draft?.generation??null);
   if(mounted.current){setDraft(saved);go(1);setPreviewStatus('starting');setProgress(null);}
  });
 }
 function confirm(){
  if(!draft||!store||previewStatus!=='ready')return;
  void run(async()=>{
   const saved=await store.confirm(draft);
   if(mounted.current){setDraft(saved);go(2);}
  });
 }
 function submit(){
  if(step!==4)return;
  if(!online||!store||!draft?.confirmation||draft.outcome||!matchesDestination||decision)return;
  const value=draft.input?.metadata??metadata;
  void run(async()=>{
   const abort=new AbortController();controller.current=abort;
   setUploading(true);setProgress(null);
   if(body.current)body.current.scrollTop=0;
   const saved=await store.submit(draft,value,(done,total)=>{if(mounted.current)setProgress({done,total});},abort.signal,
    value=>{if(mounted.current)setWaiting(value);});
   if(mounted.current&&saved.outcome)completed(saved.outcome);
  });
 }
 function cancel(){
  if(!online||!store||!draft?.input||draft.outcome)return;
  void run(async()=>{
   const abort=new AbortController();controller.current=abort;
   const result=await store.cancel(draft,abort.signal);
   if(mounted.current){
    if(result?.outcome)completed(result.outcome);
    else{setDraft(null);go(0);setProgress(null);setMetadata(initialMetadata??defaults(module));setTags(initialMetadata?.tags.join(', ')??'');}
   }
  });
 }
 function discard(){
  if(!store||!draft)return;
  void run(async()=>{
   await store.discard(draft);
   if(mounted.current){setDraft(null);go(0);setProgress(null);setMetadata(initialMetadata??defaults(module));setTags(initialMetadata?.tags.join(', ')??'');}
  });
 }
 function close(){
  if(working.current)return;
  // Keep only an unresolved network intent. An editable project can always
  // prepare a fresh package, and discard checks the exact local revision.
  if(store&&draft&&!draft.input&&matchesDestination){
   void run(async()=>{await store.discard(draft);if(mounted.current)onClose();});
  }else onClose();
 }
 const heading=updating?'Publish Game Update':'Submit to Marketplace';
 const reviewLabel=updating?'Review update':'Review publication';
 const publishLabel=updating?'Publish Update':metadata.pricing.kind==='paid'?'Publish Privately':'Publish Game';
 return <TopLayerDialog titleId={titleId} onCancel={close} busy={busy}>
  <div className="holo-card flex max-h-[90dvh] flex-col overflow-hidden rounded-2xl">
   <header className="shrink-0 space-y-4 border-b border-slate-400/20 p-4 sm:px-6">
    <div className="flex items-start justify-between gap-3">
     <div className="min-w-0">
      <h2 id={titleId} className="text-lg font-semibold">{heading}</h2>
      <p className="break-words text-sm text-slate-600 dark:text-slate-300">{module.name}</p>
     </div>
     <button type="button" className={secondary} disabled={busy} onClick={close}>Close</button>
    </div>
    {!receipt&&matchesDestination&&!loading&&<PublicationSteps step={step}/>}
   </header>
   <div ref={body} tabIndex={-1} className="min-h-0 space-y-4 overflow-y-auto p-4 outline-none sm:p-6">
    {!online&&!receipt&&<p role="status" className="holo-card-subtle rounded-xl p-3 text-sm">You can prepare and preview offline. Connect to publish or manage an upload.</p>}
    {error&&<p role="alert" className="rounded-xl border border-rose-400 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
    {loading?<p role="status">Opening publisher…</p>:receipt?<section className="space-y-4">
     <h3 className="text-lg font-semibold" role="status">{updating?'Update published':'Game published'}</h3>
     <p className="break-words text-sm">{metadata.title} · {metadata.versionLabel}</p>
     <GamePlatformBadge target={WEB_TARGET}/>
     <GameId id={receipt.publicationId}/>
     <p className="text-sm">Your game is in My Publications. Your editable project stays on this device.</p>
     <button className={primary} type="button" onClick={onClose}>Done</button>
    </section>:!store?null:!matchesDestination?<section className="space-y-3">
     <h3 className="font-semibold">Another version is in progress</h3>
     <p className="text-sm">This project has a preparation for a different listing or revision. Return to that listing or cancel the previous attempt to continue here.</p>
     <button type="button" className={secondary} disabled={busy||(frozen&&!online)} onClick={()=>setDecision(frozen?'cancel':'discard')}>{frozen?'Cancel Previous Submission':'Discard Preparation'}</button>
    </section>:<>
     {sizeWarning&&<p role="alert" className="text-sm text-amber-800 dark:text-amber-300">{sizeWarning}</p>}
     {step===0&&<section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">Prepare your game</h3><GamePlatformBadge target={WEB_TARGET}/></div>
      <p className="text-sm">Only the playable game and its packaged assets will be uploaded. Your editable project and study history stay local.</p>
      {updating&&<p className="holo-card-subtle rounded-xl p-3 text-sm">You’re updating <strong>{initialMetadata?.title}</strong>. Your current release stays available until you publish.</p>}
      <div className="flex flex-wrap gap-2">
       <button className={primary} disabled={busy} type="button" onClick={prepare}>{busy?'Preparing…':draft?'Prepare Again':'Prepare Game'}</button>
       {draft&&<button className={secondary} disabled={busy} type="button" onClick={()=>go(1)}>Use Prepared Game</button>}
      </div>
     </section>}
     {step===1&&draft&&<section className="space-y-3">
      <h3 className="font-semibold">Live Test · {mb(draft.prepared.byteLength)}</h3>
      {!preview?<p className="text-sm">{draft.confirmation?'You confirmed this version. You can test it again or continue.':'Play this exact version, then confirm it runs as expected.'}</p>:<>
       <PublicationLiveTest key={draft.generation} draft={draft} onStatus={setPreviewStatus}/>
       <p className="text-sm" role="status">{previewStatus==='ready'?'Check the gameplay before confirming.':previewStatus==='failed'?'Live Test failed. Go back and prepare a corrected game.':'Opening your game…'}</p>
      </>}
      <div className="flex flex-wrap justify-between gap-2">
       <button type="button" className={secondary} disabled={busy} onClick={()=>go(0)}>Back</button>
       {!preview&&<button type="button" className={draft.confirmation?secondary:primary} disabled={busy||Boolean(sizeWarning)} onClick={()=>{setPreviewStatus('starting');setPreview(true);}}>Open Live Test</button>}
       {preview?<button type="button" className={primary} disabled={busy||previewStatus!=='ready'} onClick={confirm}>Confirm Live Test</button>
        :draft.confirmation&&<button type="button" className={primary} disabled={busy||Boolean(sizeWarning)} onClick={()=>go(2)}>Continue</button>}
      </div>
     </section>}
     {(step===2||step===3)&&draft?.confirmation&&!frozen&&<form key={step} onSubmit={advance} className="space-y-4">
      <fieldset disabled={busy} className="space-y-3">
       {step===2?<>
       <legend className="font-semibold">Listing details</legend>
       <MarketplaceTitle className={inputClass} value={metadata.title}
        taken={!busy && !frozen && !!draft.rejectedDetails && draft.rejectedDetails.title===metadata.title.trim()}
        onChange={title=>{update('title',title);if(draft.rejectedDetails)setError('');}}/>
       <label className="block text-xs font-medium">Description<textarea className={inputClass} rows={3} required maxLength={12000} value={metadata.description} onChange={e=>update('description',e.target.value)}/></label>
       <label className="block text-xs font-medium">Tags (comma separated)<input className={inputClass} required value={tags} onChange={e=>setTags(e.target.value)}/></label>
       <label className="block text-xs font-medium">YouTube gameplay URL<input className={inputClass} type="url" required value={metadata.youtubeUrl} onChange={e=>update('youtubeUrl',e.target.value)}/></label>
       </>:<>
       <legend className="font-semibold">Pricing and release</legend>
       <GamePlatformDetails/>
       <GamePricingFields field={inputClass} value={metadata} onChange={next=>setMetadata(old=>({...old,...next}))}/>
       <label className="block text-xs font-medium">Version<input className={inputClass} required maxLength={80} value={metadata.versionLabel} onChange={e=>update('versionLabel',e.target.value)}/></label>
       <label className="block text-xs font-medium">Release notes<textarea className={inputClass} required maxLength={6000} rows={3} value={metadata.releaseNotes} onChange={e=>update('releaseNotes',e.target.value)}/></label>
       </>}
      </fieldset>
      <div className="flex flex-wrap justify-between gap-2">
       <button type="button" className={secondary} disabled={busy} onClick={()=>go(step===2?1:2)}>Back</button>
       <button type="submit" className={primary} disabled={busy}>{step===2?'Continue':reviewLabel}</button>
      </div>
     </form>}
     {step===4&&draft?.confirmation&&<section className="space-y-4">
      <h3 className="font-semibold">{reviewLabel}</h3>
      {waiting?<PublicationWaitPanel wait={waiting} online={online} pause={()=>controller.current?.abort()}/>:uploading&&<MarketplaceTransferPanel direction="Upload" game={metadata.title} progress={progress} onPause={()=>controller.current?.abort()}/>}
      <PublicationReview details={metadata} publicationId={destination.publicationId} size={mb(draft.prepared.byteLength)}/>
      {frozen&&!uploading&&<p className="text-xs">Resume this upload with the same version and details, or cancel it to start over.</p>}
      {!uploading&&<div className="flex flex-wrap justify-between gap-2">
       {frozen?<button type="button" className={secondary} disabled={busy||!online} onClick={()=>setDecision('cancel')}>Cancel Submission</button>
        :<button type="button" className={secondary} disabled={busy} onClick={()=>go(3)}>Back</button>}
       <button type="button" className={primary} disabled={busy||!online||Boolean(sizeWarning)} onClick={submit}>{frozen?'Resume Submission':publishLabel}</button>
      </div>}
     </section>}
    </>}
   </div>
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
