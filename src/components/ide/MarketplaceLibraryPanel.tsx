import {useGameUpdateFocus} from '../notifications/gameUpdateFocus';
import {ownedGamesChanged} from '../../marketplace/metadataPages';
import {GamePlatformBadge} from './GamePlatformDetails';
import {cachedTarget} from '../../marketplace/gamePlatform';
import {pricingLabel} from '../../marketplace/gamePricing';
import {GameId} from './GameIdentity';
import {MarketplaceTransferPanel} from './MarketplaceTransferPanel';
import {isSupportedRuntime} from '../../marketplace/runtimeLimits';
import {useEffect,useRef,useState} from 'react';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {LocalGamePicker} from './LocalGamePicker';
import {MarketplaceMetadataDialog} from './MarketplaceMetadataDialog';
import {PublicationDialog} from './PublicationDialog';
import {openPublicationDrafts} from '../../marketplace/publicationDrafts';
import {openMarketplaceManagement,editablePublicationDetails,type MarketplaceManagement,type DownloadSelection} from '../../marketplace/management';
import {deriveOwnedGameState,listCategoryOwnedGames,librarySource,type LibraryChange,type LibrarySource,type LibrarySourceFilter,type OwnedGame,type PublicationMetadata} from '../../marketplace/domain';
import type {PublicationSummary} from '../../marketplace/api';
import type {LocalManagedInstallation,DownloadIntent} from '../../marketplace/localStore';
import {resolveManagedLaunch} from '../../marketplace/launch';
import {useMarketplaceConnection,useMarketplaceWorkspaceKey} from '../../marketplace/workspaceUi';
import type {StudyRepository} from '../../persistence/repository';
import {getGameIntegrationDescriptor,type GameIntegrationType} from '../../engine/gameIntegrationTypes';
import type {GameModuleRecord} from '../../types/study';

import { Gamepad2, RefreshCw, UploadCloud } from 'lucide-react';
import { InstallationBadge, InstallationFilter, LibrarySourceBadge, LibrarySourcePicker, type LibrarySection } from './GameLibraryControls';
type Props={repo:StudyRepository;owner:string;category:GameIntegrationType;tab:LibrarySection;
 installationBusy?:boolean;onChanged?:()=>void;onPlayAdventure?:(mod:GameModuleRecord)=>void;onPlayIndependent?:(mod:GameModuleRecord)=>void};
type Confirmation={requiresNetwork:boolean;title:string;description:string;label:string;destructive?:boolean;action:()=>void};
type Snapshot={owned:readonly OwnedGame[];publications:readonly PublicationSummary[];installed:readonly LocalManagedInstallation[];
 intents:readonly DownloadIntent[];ownedAt:string|null;publicationsAt:string|null};
const EMPTY:Snapshot={owned:[],publications:[],installed:[],intents:[],ownedAt:null,publicationsAt:null};
const btn='holo-btn-secondary min-h-11 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
const primary='holo-btn-primary min-h-11 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
const mb=(n:number)=>(n/(1024*1024)).toFixed(2)+' MiB';
// Keep the full account cache for offline use. Scope each source before joining
// so installations and paused downloads also work without cached listings.
function readCategory(s:MarketplaceManagement,owner:string,category:GameIntegrationType):Snapshot{
 const owned=s.local.readOwned(),publications=s.local.readPublications();
 return {
  owned:listCategoryOwnedGames(owner,category,owned?.items??[]),
  publications:(publications?.items??[]).filter(item=>item.category===category),
  installed:s.local.listInstallations().filter(item=>item.category===category),
  intents:s.local.listDownloadIntents().filter(item=>item.descriptor.category===category),
  ownedAt:owned?.fetchedAt??null,
  publicationsAt:publications?.fetchedAt??null,
 };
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
 changeLibrary:(game:OwnedGame,action:LibraryChange)=>void;
 source: LibrarySource;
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

function OwnedGameCard({changeLibrary,source,game,installation,repo,locked,online,intent,cancelDownload,canLaunch,requestDownload,play,uninstall}:OwnedCardProps){
 const publicationId=game?.publicationId??installation?.publicationId??intent?.publicationId;
 const category=game?.category??installation?.category??intent?.descriptor.category;
 const projection=installation && repo.getManagedLaunchProjection(installation.accountId,installation.moduleId);
 const title=game?.metadata.title??projection?.name??(installation?'Installed game':'Pending download');
 const state=game?deriveOwnedGameState(game,installation??null):'inconsistent';
 const playable=Boolean(installation && projection && isSupportedRuntime(installation.runtime) &&
  game?.entitlement==='active' && (game.availability==='available'||game.availability==='deleted'));
 const update=state==='update_available';
 const target=game?.runtime;
 const available=target && isSupportedRuntime(target);
 const localOnly=playable&&game?.availability==='deleted';
 const canManage=game?.entitlement==='active'&&!intent&&!game.removed&&source==='acquired';
 const status=localOnly?'Playable on this device. Cloud installation and updates are unavailable.':intent?(intent.installedRevision?'Update pending':'Installation pending'):state==='restricted'?'Access restricted':
  state==='unavailable'?'No longer available for download':
  state==='inconsistent'?'Choose Fetch Games to refresh access.':
  !available?'This version is temporarily unavailable.':
  update?'Update available':null;
 return (
  <article id={'owned-game-'+publicationId} tabIndex={-1} aria-label={title} className="holo-card flex min-w-0 flex-col gap-3 rounded-2xl p-5">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
     {game ? 'Version '+game.metadata.versionLabel : 'Account game'}
     {target && ' · '+mb(target.byteLength)}
    </span>
    <div className="flex flex-wrap items-center gap-2">
     <GamePlatformBadge target={cachedTarget(target??installation?.runtime,game?.targetPlatform)}/>
     <LibrarySourceBadge source={source}/>
     <InstallationBadge installed={Boolean(installation)} />
    </div>
   </div>
   <div className="flex min-w-0 items-center gap-2.5">
    <span className="holo-emblem flex size-7 shrink-0 items-center justify-center rounded-lg text-white"><Gamepad2 size={15} aria-hidden="true"/></span>
    <h3 className="min-w-0 font-semibold">{title}</h3>
   </div>
   {publicationId && <GameId id={publicationId}/>}
   {category && <p className="text-xs text-slate-600 dark:text-slate-300">{getGameIntegrationDescriptor(category).label}</p>}
   {installation && <p className="text-xs text-slate-600 dark:text-slate-300">
    Installed revision {installation.runtime.revision} · {mb(installation.runtime.byteLength)}
   </p>}
   {status && <p className="text-xs font-semibold text-indigo-700 dark:text-sky-300">{status}</p>}
   {game?.accessKind==='free'&&<p className="text-xs">Free acquisition · No cloud storage used</p>}
   {game?.accessKind==='paid'&&target&&<p className="text-xs">Purchased · {mb(target.byteLength)} of cloud storage</p>}
   {game?.upgrade&&<p className="text-sm">Version {game.upgrade.label} available · {mb(game.upgrade.byteLength)}. Keep your current version or switch in your account.</p>}
   {game && <Details metadata={game.metadata}/>}
   <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
    {installation && canLaunch && <button type="button" className={primary} disabled={locked||!playable} onClick={()=>play(installation)}>Play</button>}
    {installation && playable && !canLaunch && <p className="w-full text-xs">Choose this game in a compatible Study Set practice session.</p>}
    {intent && <>
     <button type="button" className={primary} disabled={locked||!online||game?.availability!=='available'||!isSupportedRuntime(intent.runtime)}
      onClick={()=>requestDownload(intent.publicationId,{runtime:intent.runtime,generation:intent.expectedInstallGeneration},Boolean(intent.installedRevision))}>Resume</button>
     <button type="button" className={btn} disabled={locked||!online} onClick={()=>cancelDownload(intent.publicationId)}>Cancel Transfer</button>
    </>}
    {game && target && !intent && (update||state==='not_installed') && (
     <button type="button" className={primary} disabled={locked||!online||!available}
      onClick={()=>requestDownload(game.publicationId,{runtime:target,generation:installation?.generation??null},update)}>
      {update?'Update':'Install'}
     </button>
    )}
    {game&&canManage&&game.accessKind==='free'&&<button type="button" className={btn} disabled={locked||!online}
      onClick={()=>changeLibrary(game,'remove')}>Remove from Account</button>}
    {game&&canManage&&game.upgrade&&<button type="button" className={btn} disabled={locked||!online}
      onClick={()=>changeLibrary(game,'upgrade')}>Switch Cloud Version</button>}
    {game&&canManage&&game.accessKind==='paid'&&target&&!installation&&<button type="button" className={btn} disabled={locked||!online}
      onClick={()=>changeLibrary(game,'surrender')}>Give Up Paid Access</button>}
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
 const [sourceFilter,setSourceFilter]=useState<LibrarySourceFilter>('all');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [confirm,setConfirm]=useState<Confirmation|null>(null),[edit,setEdit]=useState<PublicationSummary|null>(null);
 const [choose,setChoose]=useState<{publication?:PublicationSummary}|null>(null);
 const [submission,setSubmission]=useState<{publication?:PublicationSummary;source:GameModuleRecord}|null>(null);
 // Sweep legacy committed copies on entry, including projects no longer in Local.
 useEffect(()=>{
  if(tab!=='publications')return;
  const controller=new AbortController();
  void openPublicationDrafts(repo,owner).then(store=>{
   if(!controller.signal.aborted)return store.retireCompleted(online,controller.signal);
  }).catch(()=>{if(!controller.signal.aborted)setNotice('Unable to check previous uploads on this device.');});
  return()=>controller.abort();
 },[tab,repo,owner,online]);
 const [refreshBoth,setRefreshBoth]=useState(false);
 const [refreshing,setRefreshing]=useState(false);
 const lastVisit=useRef<LibrarySection>('local');
 const [downloading,setDownloading]=useState<string|null>(null);
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
 const active=useRef(false),working=useRef(false),abort=useRef<AbortController|null>(null);
 const [openAttempt,retryOpen]=useState(0);
 useEffect(()=>{
  active.current=true;let current=true;setLoading(true);setService(null);setSnapshot(EMPTY);setError('');setNotice('');
  void openMarketplaceManagement(repo,owner).then(s=>{if(current){setSnapshot(readCategory(s,owner,category));setService(s);setNotice(s.initialCleanupWarning??'');setLoading(false);}})
   .catch(e=>{if(current){setError(e instanceof Error?e.message:'Unable to open marketplace library.');setLoading(false);}});
  return()=>{current=false;active.current=false;abort.current?.abort();};
 },[repo,owner,category,openAttempt]);
 function sync(s:MarketplaceManagement){if(active.current)setSnapshot(readCategory(s,owner,category));}
 async function run(work:(s:MarketplaceManagement,signal:AbortSignal)=>Promise<void>){
  if(!active.current||!service||working.current||props.installationBusy)return;
  const s=service,c=new AbortController();abort.current=c;working.current=true;setBusy(true);setError('');setNotice('');
  try{await work(s,c.signal);}
  catch(e){if(active.current)setError(c.signal.aborted?'Transfer paused. Resume when ready.':e instanceof Error?e.message:'Marketplace operation failed.');}
  finally{working.current=false;abort.current=null;if(active.current){try{sync(s);}catch{setError('Local marketplace state could not be refreshed. Reopen the library.');}setBusy(false);setProgress(null);setDownloading(null);}}
 }
 // Refresh the active account list on entry or reconnect. Queue reads behind
 // transfers so switching tabs never cancels or restarts a mutation.
 function refresh(both=false){
  if(tab==='local')return;
  const first=tab;
  const lists:LibrarySection[]=both?[first,first==='owned'?'publications':'owned']:[first];
  void run(async(s,signal)=>{
   setRefreshing(true);
   const failures:string[]=[];
   try{
    for(const list of lists){
     if(signal.aborted)return;
     try{
      if(list==='owned')await s.fetchOwned(signal);else await s.fetchPublications(signal);
      sync(s);
     }catch(e){
      if(signal.aborted)return;
      const label=list==='owned'?'Owned Games':'My Publications';
      failures.push('Could not refresh '+label+'. '+(e instanceof Error?e.message:'Try again when connected.'));
     }
    }
    if(failures.length)throw new Error(failures.join(' '));
    if(both)notify('Published. My Publications and Owned Games refreshed.');
   }finally{if(active.current)setRefreshing(false);}
  });
 }
 const updateFocus=useGameUpdateFocus();
 useEffect(()=>{
  if(!updateFocus)return;
  lastVisit.current='local';
  setInstalledOnly(false);
  setSourceFilter('all');
 },[updateFocus]);
 useEffect(()=>{
  if(tab!=='owned'){setInstalledOnly(false);setSourceFilter('all');}
  if(!online&&refreshing)abort.current?.abort();
  if(!service||!online||tab==='local'){lastVisit.current='local';return;}
  if(busy||working.current||props.installationBusy)return;
  if(lastVisit.current===tab&&!refreshBoth)return;
  lastVisit.current=tab;
  if(refreshBoth)setRefreshBoth(false);
  refresh(refreshBoth);
 },[service,online,tab,busy,props.installationBusy,refreshBoth,refreshing,updateFocus]);
 useEffect(()=>{
  if(!updateFocus||tab!=='owned'||loading||busy||working.current||props.installationBusy||
     installedOnly||sourceFilter!=='all'||!service)return;
  const frame=requestAnimationFrame(()=>{
   const card=document.getElementById('owned-game-'+updateFocus.publicationId);
   if(card){
    card.focus({preventScroll:true});
    card.scrollIntoView({block:'center'});
   }else if(!error)setNotice('This game is no longer listed. Refresh Owned Games to check again.');
   updateFocus.complete();
  });
  return ()=>cancelAnimationFrame(frame);
 },[updateFocus,tab,loading,busy,props.installationBusy,installedOnly,sourceFilter,service,error]);
 function published(){
  if(!active.current)return;
  setInstalledOnly(false);
  setSourceFilter('all');
  setRefreshBoth(true);
  changed();
 }
 // Keep any active operation mounted across library changes. Local has its own catalog.
 if(tab==='local')return null;
 const locked=busy||Boolean(props.installationBusy)||!service;
 const networkLocked=locked||!online;
 const {owned,installed,publications,intents}=snapshot;
 // Join on publication identity, never title. Keep uninstall available when
 // offline metadata is missing, without granting permission to play.
 const byPublication=new Map(owned.map(game=>[game.publicationId,game]));
 const byInstallation=new Map(installed.map(item=>[item.publicationId,item]));
 const byIntent=new Map(intents.map(item=>[item.publicationId,item]));
 const allIds=new Set([...byIntent.keys(),...byInstallation.keys(),...byPublication.keys()]);
 const counts={all:0,owned:0,acquired:0};
 const visibleGames:{id:string;source:LibrarySource}[]=[];
 let installedCount=0;
 for(const id of allIds){
  const entry=byPublication.get(id);
  if(!byInstallation.has(id)&&!byIntent.has(id)&&(entry?.removed||entry?.availability==='deleted'))continue;
  const source=librarySource(owner,entry);
  const matches=sourceFilter==='all'||sourceFilter===source;
  const isInstalled=byInstallation.has(id);
  if(matches&&isInstalled)installedCount++;
  if(installedOnly&&!isInstalled)continue;
  counts.all++;
  if(source!=='unknown')counts[source]++;
  if(matches)visibleGames.push({id,source});
 }
 const fetchedAt=tab==='owned'?snapshot.ownedAt:snapshot.publicationsAt;
 function canLaunch(game?:LocalManagedInstallation){
  return game?.category==='study_adventure'?Boolean(props.onPlayAdventure):
   game?.category==='independent'&&Boolean(props.onPlayIndependent);
 }
 const listing=submission?.publication;
 function notify(text:string){if(active.current)setNotice(text);}
 function changed(){
  window.dispatchEvent(new Event(ownedGamesChanged));
  if(active.current)onChanged?.();
 }
 function download(id:string,selection:DownloadSelection,reset:boolean){if(!online||working.current)return;void run(async(s,signal)=>{
  setDownloading(owned.find(g=>g.publicationId===id)?.metadata.title??'Game');
  const result=await s.runDownload(id,selection,reset,(done,total)=>{if(active.current)setProgress({done,total});},signal);
  notify((reset?'Game updated.':'Game installed.')+(result.warning?' '+result.warning:''));changed();
 });}
 function requestDownload(id:string,selection:DownloadSelection,reset:boolean){
  if(reset)setConfirm({requiresNetwork:true,title:'Update installed game?',description:'A successful runtime update permanently resets this game’s local saves and progress. Your library entry and completed study history remain. The old installation stays intact if the update fails.',label:'Update Game',destructive:true,action:()=>download(id,selection,true)});
  else download(id,selection,false);
 }
 function cancelDownload(id:string){setConfirm({requiresNetwork:true,title:'Cancel download?',description:'Discard staged download data. The current installed game and saves will not be changed.',label:'Cancel Download',destructive:true,action:()=>{void run(async(s,signal)=>{const warning=await s.cancelDownload(id,signal);notify(warning??'Download canceled.');changed();});}});}
 function changeLibrary(game:OwnedGame,action:LibraryChange){
  const size=mb(game.runtime?.byteLength??0);
  const prompt=action==='remove'?{
   title:'Remove from your account?',label:'Remove from Account',
   description:'Installed copies stay playable. You can add this game again only while the publisher makes it available.'
  }:action==='surrender'?{
   title:'Permanently give up '+game.metadata.title+'?',label:'Permanently Give Up Access',
   description:'This releases '+size+' and ends paid access on all devices once they reconnect. You cannot restore this purchase or download it again. Your receipt stays in your history. This is not a refund.'
  }:{
   title:'Switch to version '+game.upgrade?.label+'?',label:'Switch Cloud Version',
   description:'Your cloud copy will change from '+size+' to '+mb(game.upgrade?.byteLength??0)+'. If space is insufficient, nothing changes. After switching, you cannot download the old version. Update this device separately.'
  };
  setConfirm({...prompt,requiresNetwork:true,destructive:action!=='upgrade',action:()=>{void run(async(s,signal)=>{
   await s.changeLibrary(game,action,signal);changed();
   notify(action==='upgrade'?'Cloud version updated.':action==='remove'?'Removed from your account.':'Paid access surrendered. Purchase history retained.');
  });}});
 }
 function uninstall(g:LocalManagedInstallation){
  const entry=byPublication.get(g.publicationId);
  const finalCopy=entry?.availability==='deleted';
  setConfirm({requiresNetwork:false,title:'Uninstall game?',description:finalCopy?'This removes your playable copy and local progress. Cloud installation is unavailable. You may permanently lose access to this game.':entry?.accessKind==='paid'?'This removes the game and its progress on this device. Your purchase and cloud storage allocation remain.':'This removes the game and local progress. Your completed study history stays. Reinstallation depends on cloud availability.',label:'Uninstall',destructive:true,action:()=>{void run(async s=>{const warning=await s.uninstall(g.publicationId,g.generation);notify(warning??'Game uninstalled.');changed();});}});}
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
 function deletePublication(p:PublicationSummary){setConfirm({requiresNetwork:true,title:'Delete publication?',description:'This removes the listing and frees your game storage. Free players can keep playing installed copies but cannot install again. Paid buyers retain their cloud copies. Your editable project stays on this device.',label:'Delete Publication',destructive:true,action:()=>{void run(async(s,signal)=>{await s.deletePublication(p,signal);notify('Publication deleted.');try{await s.fetchPublications(signal);await s.fetchOwned(signal);}catch{notify('Publication deleted. Fetch Publications and Fetch Games to refresh cached metadata.');}changed();});}});}
 if(loading)return <p role="status" className="text-sm">Opening your game library…</p>;
 if(!service)return <section className="holo-card rounded-xl p-4 space-y-2">
  <p role="alert" className="text-sm">{error||'Unable to open the game library.'}</p>
  <button type="button" className={btn} onClick={()=>retryOpen(n=>n+1)}>Retry</button>
 </section>;
 return <section className="min-w-0 space-y-3 [overflow-wrap:anywhere]" aria-label={tab==='owned'?'Owned Games':'My Publications'}>
  <div className="holo-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
   <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
    {tab==='owned'?<>
     <h2 className="sr-only">Account library</h2>
     <LibrarySourcePicker value={sourceFilter} counts={counts} onChange={setSourceFilter}/>
     <InstallationFilter count={installedCount} checked={installedOnly} onChange={setInstalledOnly}/>
    </>:<h2 className="text-sm font-semibold">Your listings ({publications.length})</h2>}
   </div>
   <div className="flex flex-wrap items-center gap-3">
    {fetchedAt && <span className="text-xs text-slate-600 dark:text-slate-300">Last refreshed {new Date(fetchedAt).toLocaleString()}</span>}
    <button type="button" className={(tab==='owned'?primary:btn)+' inline-flex items-center gap-2'} disabled={networkLocked} onClick={()=>refresh()}>
     <RefreshCw size={14} className={refreshing?'motion-safe:animate-spin':undefined} aria-hidden="true" />{tab==='publications'?'Fetch Publications':'Fetch Games'}
    </button>
    {tab==='publications'&&<button type="button" className={primary+' inline-flex items-center gap-2'} disabled={props.installationBusy||(busy&&!refreshing)}
      onClick={()=>setChoose({})}>
     <UploadCloud size={16} aria-hidden="true" />Submit to Marketplace
    </button>}
   </div>
  </div>
  {refreshing&&<p role="status" className="text-xs">Refreshing your game library…</p>}
  {!online&&<p role="status" className="holo-card-subtle rounded-xl p-3 text-xs">Offline. You can use installed games. Reconnect to refresh lists, transfer games or edit listings.</p>}
  {error&&<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  {downloading!==null&&<MarketplaceTransferPanel direction="Download" game={downloading} progress={progress}
   onPause={()=>abort.current?.abort()}/>}
  {tab==='owned'&&<>
   {counts.all>counts.owned+counts.acquired&&!refreshing&&(
    <p className="text-xs text-slate-600 dark:text-slate-300">
     Games with an unknown publisher appear only in All. {online?'Choose Fetch Games to refresh their details.':'Reconnect to refresh their details.'}
    </p>
   )}
   {!visibleGames.length && !busy && !error && (
    <p role="status" className="holo-card-subtle rounded-xl p-4 text-sm">
     {installedOnly ? 'No installed games match these filters.'
      :!online&&!snapshot.ownedAt?'Connect to see your games in this category.'
      :!snapshot.ownedAt?'Choose Fetch Games to load your library.'
      :sourceFilter==='owned'?'No games published by you in this category.'
      :sourceFilter==='acquired'?'No acquired games in this category.'
      :'No games in this category yet. Publish a game or add one from the marketplace.'}
     {(installedOnly||sourceFilter!=='all')&&<button type="button" className="ml-2 min-h-11 font-semibold underline"
      onClick={()=>{setInstalledOnly(false);setSourceFilter('all');}}>Show all games in this category</button>}
    </p>
   )}
   <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4">
    {visibleGames.map(({id,source})=><OwnedGameCard key={id} changeLibrary={changeLibrary} source={source} repo={repo} game={byPublication.get(id)}
      installation={byInstallation.get(id)} intent={byIntent.get(id)} cancelDownload={cancelDownload} locked={locked}
      online={online} canLaunch={canLaunch(byInstallation.get(id))} requestDownload={requestDownload} play={play} uninstall={uninstall}/>)}
   </div>
  </>}
  {tab==='publications'&&<>
   {!publications.length&&!busy&&!error&&<p className="holo-card rounded-xl p-4 text-sm">
    {!online?'Connect to see your latest publications in this category.':snapshot.publicationsAt?'No listings in this category yet. Choose Submit to Marketplace to publish a local game.':'Choose Fetch Publications to load your listings.'}
   </p>}
   <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4">
   {publications.map(p=><article aria-label={p.metadata.title} key={p.publicationId} className="holo-card flex min-w-0 flex-col gap-3 rounded-2xl p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
     <p className="text-xs text-slate-600 dark:text-slate-300">{p.status==='published'?'Published':p.status==='draft'?'Draft':p.status==='deleted'?'Deleted':'Suspended'} · {p.metadata.visibility==='private'?'Only me':'Public'} · {pricingLabel(p.metadata.pricing)} · {p.metadata.versionLabel}</p>
     <div className="flex flex-wrap items-center gap-2">
      <GamePlatformBadge target={cachedTarget(p.runtime,p.targetPlatform)}/>
      {byInstallation.has(p.publicationId)&&<InstallationBadge installed/>}
     </div>
    </div>
    <h3 className="font-semibold break-words">{p.metadata.title}</h3>
    <p className="text-xs text-slate-600 dark:text-slate-300">{getGameIntegrationDescriptor(p.category).label}</p>
    <GameId id={p.publicationId}/>
    <Details metadata={p.metadata}/>
    <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
     {p.status==='published'&&(p.metadata.pricing.kind==='free'||p.metadata.visibility==='private')&&<><button type="button" className={btn} disabled={networkLocked} onClick={()=>setEdit(p)}>Edit Details</button>
      <button type="button" className={primary} disabled={locked||!p.runtime} onClick={()=>setChoose({publication:p})}>Publish Update</button></>}
     {p.status!=='deleted'&&<button type="button" className={btn} disabled={networkLocked} onClick={()=>deletePublication(p)}>Delete</button>}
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
    // Study setup reads the same account-scoped titles as Owned Games.
    try{
     await service.fetchPublications(c.signal);
     sync(service);
     if(edit.metadata.title!==value.title.trim())await service.fetchOwned(c.signal);
     notify('Publication details updated.');
    }catch{notify('Details saved. Refresh My Publications and Owned Games to see the latest titles.');}
    changed();
   }finally{working.current=false;abort.current=null;if(active.current)setBusy(false);}
  }}/>}
  {choose&&<LocalGamePicker repo={repo} category={category} publication={choose.publication} onClose={()=>setChoose(null)}
   onSelect={source=>{setSubmission({...choose,source});setChoose(null);}}/>}
  {submission&&(!listing||listing.runtime)&&<PublicationDialog owner={owner} repo={repo} module={submission.source}
   destination={listing?.runtime?{publicationId:listing.publicationId,expectedBaseRevision:listing.runtime.revision,expectedMetadataGeneration:listing.metadataGeneration}:undefined}
   initialMetadata={listing?{...editablePublicationDetails(listing),releaseNotes:''}:undefined}
   onClose={()=>setSubmission(null)} onPublished={published}/>}
 </section>;
}
