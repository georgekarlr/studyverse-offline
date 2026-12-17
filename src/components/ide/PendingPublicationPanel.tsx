import {MarketplaceTransferPanel} from './MarketplaceTransferPanel';
import {useEffect,useRef,useState} from 'react';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {useMarketplaceConnection,useMarketplaceWorkspaceKey} from '../../marketplace/workspaceUi';
import type {StudyRepository} from '../../persistence/repository';
import {getGameIntegrationDescriptor,type GameIntegrationType} from '../../engine/gameIntegrationTypes';
import {openPublicationDrafts,type PublicationDraftSummary,type PublicationDraftStore} from '../../marketplace/publicationDrafts';

const btn='holo-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';
const primary='holo-btn-primary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';
type Action='resume'|'cancel'|'discard';
type Props={repo:StudyRepository;owner:string;category:GameIntegrationType;disabled:boolean;onChanged?:()=>void};

/** Frozen submissions can be managed without re-opening, importing or
 * recreating the original source. Untested local preparations cannot publish
 * from this panel; they can only be discarded or reopened through the local game picker. */
export function PendingPublicationPanel(props:Props){
 const key=useMarketplaceWorkspaceKey(props.repo,props.owner,props.category);
 return <ScopedPendingPublicationPanel key={key} {...props}/>;
}
function ScopedPendingPublicationPanel({repo,owner,category,disabled,onChanged}:Props){
 const online=useMarketplaceConnection();
 const [drafts,setDrafts]=useState<PublicationDraftSummary[]>([]);
 const items=drafts.filter(draft=>draft.descriptor.category===category);
 const [store,setStore]=useState<PublicationDraftStore|null>(null);
 const [loading,setLoading]=useState(true),[loadAttempt,setLoadAttempt]=useState(0);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [confirm,setConfirm]=useState<{item:PublicationDraftSummary;action:Action}|null>(null);
 const [resuming,setResuming]=useState<string|null>(null);
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
 const mounted=useRef(false),working=useRef(false),abort=useRef<AbortController|null>(null);
 useEffect(()=>{
  mounted.current=true;let active=true;setStore(null);setDrafts([]);setError('');setLoading(true);
  void openPublicationDrafts(repo,owner).then(async s=>{
   const list=await s.list();if(active){setStore(s);setDrafts(list);setLoading(false);}
  }).catch(e=>{if(active){setError(e instanceof Error?e.message:'Unable to load saved submissions.');setLoading(false);}});
  return()=>{active=false;mounted.current=false;abort.current?.abort();};
 },[repo,owner,loadAttempt]);
 async function run(item?:PublicationDraftSummary,action?:Action){
  if(!mounted.current||!store||working.current||disabled)return;
  if((action==='resume'||action==='cancel')&&!online){setError('Reconnect to manage this submission.');return;}
  const s=store,c=new AbortController();abort.current=c;working.current=true;
  setBusy(true);setError('');setNotice('');
  setResuming(action==='resume'&&item?item.title:null);
  try{
   if(item&&action){
    const d=await s.read(item.projectId);
    if(c.signal.aborted){if(mounted.current)setNotice('Upload paused. Resume when ready.');return;}
    if(!d||d.generation!==item.generation||d.revision!==item.revision)throw new Error('The saved submission changed. Refresh and choose again.');
    if(action==='resume'){
     if(!d.input||!d.confirmation||d.outcome)throw new Error('Choose this saved game in Submit to Marketplace to finish preparing it.');
     const result=await s.submit(d,d.input.metadata,(done,total)=>{if(mounted.current)setProgress({done,total});},c.signal);
     if(mounted.current){setNotice(result.outcome?'Publication committed.':'Submission saved.');if(result.outcome)onChanged?.();}
    }else if(action==='cancel'){
     const result=await s.cancel(d,c.signal);
     if(mounted.current){setNotice(result?.outcome?'Publication was already committed.':'Submission canceled.');if(result?.outcome)onChanged?.();}
    }else{await s.discard(d);if(mounted.current)setNotice('Local preparation cleared.');}
   }
  }catch(e){if(mounted.current)setError(c.signal.aborted?'Transfer paused. Resume when ready.':e instanceof Error?e.message:'Unable to recover submission.');}
  finally{
   try{const list=await s.list();if(mounted.current)setDrafts(list);}
   catch{if(mounted.current)setError('Unable to refresh the saved submission list.');}
   working.current=false;abort.current=null;if(mounted.current){setBusy(false);setProgress(null);setResuming(null);}
  }
 }
 const locked=disabled||busy||!store,networkLocked=locked||!online;
 return <section className="holo-card-subtle rounded-xl p-3 space-y-3">
  <div className="flex flex-wrap justify-between items-center gap-2"><h3 className="font-semibold text-sm">Saved submissions</h3>
   <button type="button" className={btn} disabled={disabled||busy||loading} onClick={()=>store?void run():setLoadAttempt(n=>n+1)}>Refresh Saved Submissions</button></div>
  <p className="text-xs">Resume or cancel a saved transfer even when its original editable project is unavailable.</p>
  {error&&<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  {resuming!==null&&<MarketplaceTransferPanel direction="Upload" game={resuming} progress={progress}
   onPause={()=>abort.current?.abort()}/>}
  {loading?<p role="status" className="text-xs">Loading saved submissions…</p>:store&&!items.length&&<p className="text-xs">No saved submissions in this category on this device.</p>}
  {items.map(d=><article aria-label={d.title} key={d.generation} className="holo-card rounded-xl p-3 space-y-2">
   <h4 className="text-sm font-semibold break-words">{d.title}</h4>
   <p className="text-xs">{getGameIntegrationDescriptor(d.descriptor.category).label} · {d.outcome?'Publication committed':d.submitted?'Submission saved':d.tested?'Live Test confirmed. Choose the saved game to submit.':'Prepared. Choose the saved game to Live Test.'} · {(d.byteLength/1048576).toFixed(2)} MiB</p>
   <div className="flex flex-wrap gap-2">
    {d.submitted&&!d.outcome?<><button type="button" className={primary} disabled={networkLocked} onClick={()=>void run(d,'resume')}>Resume Submission</button><button type="button" className={btn} disabled={networkLocked} onClick={()=>setConfirm({item:d,action:'cancel'})}>Cancel Submission</button></>:<button type="button" className={btn} disabled={locked} onClick={()=>setConfirm({item:d,action:'discard'})}>Clear Local Preparation</button>}
   </div>
  </article>)}
  <ConfirmDialog open={!!confirm} confirmDisabled={locked||(confirm?.action==='cancel'&&!online)} title={confirm?.action==='cancel'?'Cancel submission?':'Clear local preparation?'}
   description={confirm?.action==='cancel'?'Reconcile the original request and cancel it if it has not committed. A published version and your editable project will not be deleted.':'Remove this local prepared copy only. Any published version and original project remain.'}
   confirmLabel={confirm?.action==='cancel'?'Cancel Submission':'Clear Preparation'} destructive
   onCancel={()=>setConfirm(null)} onConfirm={()=>{const selected=confirm;setConfirm(null);if(selected)void run(selected.item,selected.action);}}/>
 </section>;
}
