import {MarketplaceTransferPanel} from './MarketplaceTransferPanel';
import {isSupportedRuntime} from '../../marketplace/runtimeLimits';
import {useEffect,useId,useRef,useState} from 'react';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {TopLayerDialog} from '../ui/TopLayerDialog';
import {MarketplaceMetadataDialog} from './MarketplaceMetadataDialog';
import {PublicationDialog} from './PublicationDialog';
import {PendingPublicationPanel} from './PendingPublicationPanel';
import {openMarketplaceManagement,editablePublicationDetails,type MarketplaceManagement,type DownloadSelection} from '../../marketplace/management';
import {deriveOwnedGameState,type OwnedGame,type PublicationMetadata} from '../../marketplace/domain';
import type {PublicationSummary} from '../../marketplace/api';
import type {LocalManagedInstallation,DownloadIntent} from '../../marketplace/localStore';
import {resolveManagedLaunch} from '../../marketplace/launch';
import {useMarketplaceConnection,useMarketplaceWorkspaceKey} from '../../marketplace/workspaceUi';
import type {StudyRepository} from '../../persistence/repository';
import type {GameIntegrationType} from '../../engine/gameIntegrationTypes';
import type {GameModuleRecord} from '../../types/study';

import { Gamepad2, RefreshCw } from 'lucide-react';
import { InstallationBadge, InstallationFilter, type LibrarySection } from './GameLibraryControls';
type Props={repo:StudyRepository;owner:string;category:GameIntegrationType;tab:LibrarySection;sourceModules:readonly GameModuleRecord[];
 installationBusy?:boolean;onChanged?:()=>void;onPlayAdventure?:(mod:GameModuleRecord)=>void;onPlayIndependent?:(mod:GameModuleRecord)=>void};
type Confirmation={requiresNetwork:boolean;title:string;description:string;label:string;destructive?:boolean;action:()=>void};
type Snapshot={owned:readonly OwnedGame[];publications:readonly PublicationSummary[];installed:readonly LocalManagedInstallation[];
 intents:readonly DownloadIntent[];ownedAt:string|null;publicationsAt:string|null};
const EMPTY:Snapshot={owned:[],publications:[],installed:[],intents:[],ownedAt:null,publicationsAt:null};
const btn='holo-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';
const primary='holo-btn-primary rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50';
const mb=(n:number)=>(n/(1024*1024)).toFixed(2)+' MiB';
function read(s:MarketplaceManagement):Snapshot{
 const owned=s.local.readOwned(),publications=s.local.readPublications();
 return {owned:owned?.items??[],publications:publications?.items??[],installed:s.local.listInstallations(),
  intents:s.local.listDownloadIntents(),ownedAt:owned?.fetchedAt??null,publicationsAt:publications?.fetchedAt??null};
}
function Details({metadata}:{metadata:PublicationMetadata}){
 return <details className="text-sm space-y-2"><summary className="cursor-pointer text-xs font-semibold">Game details</summary>
  <p className="whitespace-pre-wrap break-words">{metadata.description}</p>
  <p className="text-xs break-words">{metadata.tags.join(' · ')}</p>
  <p className="text-xs whitespace-pre-wrap break-words">{metadata.releaseNotes}</p>
  <a className="text-xs underline" target="_blank" rel="noopener noreferrer" href={'https://www.youtube.com/watch?v='+encodeURIComponent(metadata.youtubeVideoId)}>Gameplay preview on YouTube</a>
 </details>;
}
interface OwnedCardProps {
 game?: OwnedGame;
 installation?: LocalManagedInstallation;
 intent?: DownloadIntent;
 cancelDownload: (id:string)=>void;
 locked: boolean;
 online: boolean;
 canLaunch: boolean;
 repo: StudyRepository;
 requestDownload: (id:string, selection:DownloadSelection, reset:boolean)=>void;
 play: (installation:LocalManagedInstallation)=>void;
 uninstall: (installation:LocalManagedInstallation)=>void;
}

function OwnedGameCard({game,installation,repo,locked,online,intent,cancelDownload,canLaunch,requestDownload,play,uninstall}:OwnedCardProps){
 const projection=installation && repo.getManagedLaunchProjection(installation.accountId,installation.moduleId);
 const title=game?.metadata.title??projection?.name??(installation?'Installed game':'Pending download');
 const state=game?deriveOwnedGameState(game,installation??null):'inconsistent';
 const playable=Boolean(installation && projection && isSupportedRuntime(installation.runtime) &&
  game?.entitlement==='active' && (game.availability==='available'||game.availability==='deleted'));
 const update=state==='update_available';
 const target=game?.runtime;
 const available=target && isSupportedRuntime(target);
 const status=intent?(intent.installedRevision?'Update pending':'Installation pending'):state==='restricted'?'Access restricted':
  state==='unavailable'?'No longer available for download':
  state==='inconsistent'?'Choose Fetch Games to refresh access.':
  !available?'This version is temporarily unavailable.':
  update?'Update available':null;
 return (
  <article aria-label={title} className="holo-card flex min-w-0 flex-col gap-3 rounded-2xl p-5">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
     {game ? 'Version '+game.metadata.versionLabel : 'Account game'}
     {target && ' · '+mb(target.byteLength)}
    </span>
    <InstallationBadge installed={Boolean(installation)} />
   </div>
   <div className="flex min-w-0 items-center gap-2.5">
    <span className="holo-emblem flex size-7 shrink-0 items-center justify-center rounded-lg text-white"><Gamepad2 size={15} aria-hidden="true"/></span>
    <h3 className="min-w-0 font-semibold">{title}</h3>
   </div>
   {installation && <p className="text-xs text-slate-600 dark:text-slate-300">
    Installed revision {installation.runtime.revision} · {mb(installation.runtime.byteLength)}
   </p>}
   {status && <p className="text-xs font-semibold text-indigo-700 dark:text-sky-300">{status}</p>}
   {game && <Details metadata={game.metadata}/>}
   <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
    {installation && canLaunch && <button type="button" className={primary} disabled={locked||!playable} onClick={()=>play(installation)}>Play</button>}
    {installation && playable && !canLaunch && <p className="w-full text-xs">Choose this game in a compatible Study Set practice session.</p>}
    {intent && <>
     <button type="button" className={primary} disabled={locked||!online||!isSupportedRuntime(intent.runtime)}
      onClick={()=>requestDownload(intent.publicationId,{runtime:intent.runtime,generation:intent.expectedInstallGeneration},Boolean(intent.installedRevision))}>Resume</button>
     <button type="button" className={btn} disabled={locked||!online} onClick={()=>cancelDownload(intent.publicationId)}>Cancel Transfer</button>
    </>}
    {game && target && !intent && (update||state==='not_installed') && (
     <button type="button" className={primary} disabled={locked||!online||!available}
      onClick={()=>requestDownload(game.publicationId,{runtime:target,generation:installation?.generation??null},update)}>
      {update?'Update':'Install'}
     </button>
    )}
    {installation && <button type="button" className={btn} disabled={locked||Boolean(intent)} onClick={()=>uninstall(installation)}>Uninstall</button>}
   </div>
  </article>
 );
}

export function MarketplaceLibraryPanel(props:Props){
 const key=useMarketplaceWorkspaceKey(props.repo,props.owner,props.category);
 return <ScopedMarketplaceLibraryPanel key={key} {...props}/>;
}
function ScopedMarketplaceLibraryPanel(props:Props){
 const {repo,owner,category,tab,onChanged}=props;
 const online=useMarketplaceConnection();
 const [service,setService]=useState<MarketplaceManagement|null>(null),[snapshot,setSnapshot]=useState<Snapshot>(EMPTY);
 const [installedOnly,setInstalledOnly]=useState(false);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [confirm,setConfirm]=useState<Confirmation|null>(null),[edit,setEdit]=useState<PublicationSummary|null>(null);
 const [choose,setChoose]=useState<PublicationSummary|null>(null),[sourceId,setSourceId]=useState('');
 const [update,setUpdate]=useState<{publication:PublicationSummary;source:GameModuleRecord}|null>(null);
 const [downloading,setDownloading]=useState<string|null>(null);
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
 const active=useRef(false),working=useRef(false),abort=useRef<AbortController|null>(null);
 const chooseId=useId();
 const [openAttempt,retryOpen]=useState(0);
 useEffect(()=>{
  active.current=true;let current=true;setLoading(true);setService(null);setSnapshot(EMPTY);setError('');setNotice('');
  void openMarketplaceManagement(repo,owner).then(s=>{if(current){setSnapshot(read(s));setService(s);setNotice(s.initialCleanupWarning??'');setLoading(false);}})
   .catch(e=>{if(current){setError(e instanceof Error?e.message:'Unable to open marketplace library.');setLoading(false);}});
  return()=>{current=false;active.current=false;abort.current?.abort();};
 },[repo,owner,openAttempt]);
 function sync(s:MarketplaceManagement){if(active.current)setSnapshot(read(s));}
 async function run(work:(s:MarketplaceManagement,signal:AbortSignal)=>Promise<void>){
  if(!active.current||!service||working.current||props.installationBusy)return;
  const s=service,c=new AbortController();abort.current=c;working.current=true;setBusy(true);setError('');setNotice('');
  try{await work(s,c.signal);}
  catch(e){if(active.current)setError(c.signal.aborted?'Transfer paused. Resume when ready.':e instanceof Error?e.message:'Marketplace operation failed.');}
  finally{working.current=false;abort.current=null;if(active.current){try{sync(s);}catch{setError('Local marketplace state could not be refreshed. Reopen the library.');}setBusy(false);setProgress(null);setDownloading(null);}}
 }
 // Keep any active operation mounted across library changes. Local has its own catalog.
 if(tab==='local')return null;
 const locked=busy||Boolean(props.installationBusy)||!service;
 const networkLocked=locked||!online;
 const owned=snapshot.owned.filter(g=>g.category===category);
 const installed=snapshot.installed.filter(g=>g.category===category);
 const publications=snapshot.publications.filter(g=>g.category===category);
 const intents=snapshot.intents.filter(g=>g.descriptor.category===category);
 // Join on publication identity, never title. Keep uninstall available when
 // offline metadata is missing, without granting permission to play.
 const byPublication=new Map(owned.map(game=>[game.publicationId,game]));
 const byInstallation=new Map(installed.map(item=>[item.publicationId,item]));
 const byIntent=new Map(intents.map(item=>[item.publicationId,item]));
 const gameIds=installedOnly ? [...byInstallation.keys()] :
  [...new Set([...byIntent.keys(),...byInstallation.keys(),...byPublication.keys()])];
 const fetchedAt=tab==='owned'?snapshot.ownedAt:snapshot.publicationsAt;
 const canLaunch=category==='study_adventure'?Boolean(props.onPlayAdventure):category==='independent'&&Boolean(props.onPlayIndependent);
 const sourceCandidates=props.sourceModules.filter(m=>m.game_type===category&&!m.is_builtin&&!m.is_compiled_app&&!m.portable_package&&m.framework==='vanilla'&&!repo.isProtectedGameModule(m.id));
 function notify(text:string){if(active.current)setNotice(text);}
 function changed(){if(active.current)onChanged?.();}
 function download(id:string,selection:DownloadSelection,reset:boolean){if(!online||working.current)return;void run(async(s,signal)=>{
  setDownloading(owned.find(g=>g.publicationId===id)?.metadata.title??'Game');
  const result=await s.runDownload(id,selection,reset,(done,total)=>{if(active.current)setProgress({done,total});},signal);
  notify((reset?'Game updated.':'Game installed.')+(result.warning?' '+result.warning:''));changed();
 });}
 function requestDownload(id:string,selection:DownloadSelection,reset:boolean){
  if(reset)setConfirm({requiresNetwork:true,title:'Update installed game?',description:'A successful runtime update permanently resets this game’s local saves and progress. Completed study history and ownership remain. The old installation stays intact if the update fails.',label:'Update Game',destructive:true,action:()=>download(id,selection,true)});
  else download(id,selection,false);
 }
 function cancelDownload(id:string){setConfirm({requiresNetwork:true,title:'Cancel download?',description:'Discard staged download data. The current installed game and saves will not be changed.',label:'Cancel Download',destructive:true,action:()=>{void run(async(s,signal)=>{const warning=await s.cancelDownload(id,signal);notify(warning??'Download canceled.');});}});}
 function uninstall(g:LocalManagedInstallation){setConfirm({requiresNetwork:false,title:'Uninstall game?',description:'The installed runtime and game-local progress will be removed. Ownership and completed study history remain. Reinstallation is possible only if the publication is still available.',label:'Uninstall',destructive:true,action:()=>{void run(async s=>{const warning=await s.uninstall(g.publicationId,g.generation);notify(warning??'Game uninstalled.');changed();});}});}
 function play(g:LocalManagedInstallation){void run(async(s,signal)=>{
  s.local.assertInstalledEntitlement(g.publicationId,g.generation);
  const mod=repo.getManagedLaunchProjection(owner,g.moduleId);
  if(!mod)throw new Error('The installed game changed.');
  // Launch-only preflight; raw runtime never enters editable library state.
  const resolved=await resolveManagedLaunch(repo,owner,mod,g.category,signal);await resolved.recheck();
  if(!active.current||signal.aborted)return;
  if(g.category==='study_adventure')props.onPlayAdventure?.(mod);
  else if(g.category==='independent')props.onPlayIndependent?.(mod);
 });}
 function deletePublication(p:PublicationSummary){setConfirm({requiresNetwork:true,title:'Delete publication?',description:'The published runtime will no longer be available for new installations or updates. Your original local project and existing ownership history remain. Already installed authorized copies follow the existing access policy.',label:'Delete Publication',destructive:true,action:()=>{void run(async(s,signal)=>{await s.deletePublication(p,signal);notify('Publication deleted.');try{await s.fetchPublications(signal);await s.fetchOwned(signal);}catch{notify('Publication deleted. Fetch Publications and Fetch Games to refresh cached metadata.');}changed();});}});}
 const refresh=()=>void run(async(s,signal)=>{
  if(tab==='publications')await s.fetchPublications(signal);else await s.fetchOwned(signal);
  notify(tab==='publications'?'Publications refreshed.':'Owned games refreshed.');changed();
 });
 if(loading)return <p role="status" className="text-sm">Loading managed games…</p>;
 if(!service)return <section className="holo-card rounded-xl p-4 space-y-2">
  <p role="alert" className="text-sm">{error||'Unable to open the game library.'}</p>
  <button type="button" className={btn} onClick={()=>retryOpen(n=>n+1)}>Retry</button>
 </section>;
 return <section className="min-w-0 space-y-3 [overflow-wrap:anywhere]" aria-label={tab==='owned'?'Owned Games':'My Publications'}>
  <div className="holo-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
   <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
    <h2 className="text-sm font-semibold">{tab==='owned'?'Account library':'Your listings'}</h2>
    {tab==='owned' && <InstallationFilter count={installed.length} checked={installedOnly} onChange={setInstalledOnly}/>}
   </div>
   <div className="flex flex-wrap items-center gap-3">
    {fetchedAt && <span className="text-xs text-slate-600 dark:text-slate-300">Last refreshed {new Date(fetchedAt).toLocaleString()}</span>}
    <button type="button" className={primary+' inline-flex items-center gap-2'} disabled={networkLocked} onClick={refresh}>
     <RefreshCw size={14} aria-hidden="true" />{tab==='publications'?'Fetch Publications':'Fetch Games'}
    </button>
   </div>
  </div>
  {!online&&<p role="status" className="holo-card-subtle rounded-xl p-3 text-xs">Offline. You can use installed games. Reconnect to refresh lists, transfer games or edit listings.</p>}
  {error&&<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  {downloading!==null&&<MarketplaceTransferPanel direction="Download" game={downloading} progress={progress}
   onPause={()=>abort.current?.abort()}/>}
  {tab==='owned'&&<>
   {installedOnly && !gameIds.length && (
    <p className="holo-card-subtle rounded-xl p-4 text-sm">
     No owned games installed in this category. <button type="button" className="font-semibold underline" onClick={()=>setInstalledOnly(false)}>Show all owned games</button>
    </p>
   )}
   {!installedOnly && !gameIds.length && !intents.length && (
    <p className="holo-card rounded-xl p-4 text-sm">
     {snapshot.ownedAt?'No owned games in this category. ':''}Choose Fetch Games while connected to load your games, including recent publications.
    </p>
   )}
   <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
    {gameIds.map(id=><OwnedGameCard key={id} repo={repo} game={byPublication.get(id)}
      installation={byInstallation.get(id)} intent={byIntent.get(id)} cancelDownload={cancelDownload} locked={locked}
      online={online} canLaunch={canLaunch} requestDownload={requestDownload} play={play} uninstall={uninstall}/>)}
   </div>
  </>}
  {tab==='publications'&&<>
   <PendingPublicationPanel repo={repo} owner={owner} category={category} disabled={locked} onChanged={changed}/>
   {!publications.length&&<p className="holo-card rounded-xl p-4 text-sm">Choose Fetch Publications to load your listings or submit a saved project from Local.</p>}
   <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
   {publications.map(p=><article aria-label={p.metadata.title} key={p.publicationId} className="holo-card flex min-w-0 flex-col gap-3 rounded-2xl p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
     <p className="text-xs text-slate-600 dark:text-slate-300">{p.status==='published'?'Published':p.status==='draft'?'Draft':p.status==='deleted'?'Deleted':'Suspended'} · {p.metadata.visibility==='private'?'Only me':'Public'} · {p.metadata.versionLabel}</p>
     {byInstallation.has(p.publicationId)&&<InstallationBadge installed/>}
    </div>
    <h3 className="font-semibold break-words">{p.metadata.title}</h3>
    <Details metadata={p.metadata}/>
    <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
     {p.status==='published'&&p.metadata.pricing.kind==='free'&&<><button type="button" className={btn} disabled={networkLocked} onClick={()=>setEdit(p)}>Edit Details</button>
      <button type="button" className={primary} disabled={locked||!p.runtime} onClick={()=>{setChoose(p);setSourceId('');}}>Publish Update</button></>}
     {p.status!=='deleted'&&p.metadata.pricing.kind==='free'&&<button type="button" className={btn} disabled={networkLocked} onClick={()=>deletePublication(p)}>Delete</button>}
    </div>
   </article>)}
   </div>
  </>}
  <ConfirmDialog open={!!confirm} title={confirm?.title??''} description={confirm?.description??''} confirmLabel={confirm?.label??'Confirm'} destructive={confirm?.destructive}
   confirmDisabled={locked||Boolean(confirm?.requiresNetwork&&!online)}
   onCancel={()=>setConfirm(null)} onConfirm={()=>{
    if(!confirm||!active.current||locked||working.current)return;
    if(confirm.requiresNetwork&&!online)return;
    setConfirm(null);
    confirm.action();
   }}/>
  {edit&&service&&<MarketplaceMetadataDialog key={edit.publicationId} publication={edit} onClose={()=>setEdit(null)} onSave={async value=>{
   if(!active.current||working.current||!online)throw new Error('Reconnect to save publication details.');
   const c=new AbortController();abort.current=c;working.current=true;setBusy(true);
   try{
    await service.editPublication(edit,value,c.signal);
    // A failed refresh must not cause the committed mutation to be retried.
    try{await service.fetchPublications(c.signal);sync(service);notify('Publication details updated.');}
    catch{notify('Details saved. Fetch Publications to refresh the cached listing.');}
    changed();
   }finally{working.current=false;abort.current=null;if(active.current)setBusy(false);}
  }}/>}
  {choose&&<TopLayerDialog titleId={chooseId} onCancel={()=>setChoose(null)}><div className="holo-card rounded-2xl p-5 space-y-4 max-h-[85dvh] overflow-y-auto break-words">
   <h2 id={chooseId} className="font-semibold">Choose saved project for update</h2><p className="text-sm">Prepare and Live Test a new runnable for {choose.metadata.title}. The published version remains available until replacement succeeds.</p>
   <select aria-label="Saved project" className="holo-card-subtle rounded-xl w-full px-3 py-2 text-sm" value={sourceId} onChange={e=>setSourceId(e.target.value)}><option value="">Select a saved project</option>{sourceCandidates.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>
   {!sourceCandidates.length&&<p className="text-xs">Save a compatible editable project in the IDE first.</p>}
   <div className="flex flex-wrap justify-end gap-2"><button type="button" className={btn} onClick={()=>setChoose(null)}>Cancel</button><button type="button" className={primary} disabled={!sourceId} onClick={()=>{const source=sourceCandidates.find(m=>m.id===sourceId);if(source&&choose.runtime){setUpdate({publication:choose,source});setChoose(null);}}}>Prepare Update</button></div>
  </div></TopLayerDialog>}
  {update&&update.publication.runtime&&<PublicationDialog owner={owner} repo={repo} module={update.source}
   destination={{publicationId:update.publication.publicationId,expectedBaseRevision:update.publication.runtime.revision,expectedMetadataGeneration:update.publication.metadataGeneration}}
   initialMetadata={{...editablePublicationDetails(update.publication),releaseNotes:''}} onClose={()=>setUpdate(null)}
   onPublished={()=>{notify('Publication update committed. Fetch Publications to refresh the listing.');changed();}}/>}
 </section>;
}
