import {isSupportedRuntime} from './runtimeLimits';
import type {StudyRepository} from '../persistence/repository';
import {createMarketplaceApi,type TransferStatusReceipt,type PublicationSummary,type PublicationInput} from './api';
import {deriveOwnedGameState,sameRuntime,type OwnedGame,type LibraryChange,type RuntimeFingerprint} from './domain';
import {normalizePublicationDetails} from './publicationDetails';
import {continueManagedDownload,type TransferProgress} from './transferDriver';
import {inspectInstallableRuntime} from './runtimeValidation';
import type {DownloadIntent} from './localStore';
import type {TransferTarget} from './transferState';

export interface DownloadSelection {readonly runtime:RuntimeFingerprint;readonly generation:string|null}

export async function openMarketplaceManagement(repo:StudyRepository,owner:string){
 const local=await repo.openMarketplaceLocalStore(owner),api=createMarketplaceApi(owner);
 const fetchOwned=(signal?:AbortSignal)=>local.fetchOwned(api,signal);
 const fetchPublications=(signal?:AbortSignal)=>local.fetchPublications(api,signal);
 async function cleanup():Promise<string|null>{
  // Independent retryable cleanup paths; a binary failure must not suppress
  // checkpoint cleanup or turn a durable uninstall into an operation failure.
  let pending=false;
  try{await local.drainRetiredBytes();pending=local.hasPendingRetiredBytes();}catch{pending=true;}
  try{const result=await local.drainRetiredRunCheckpoints();pending=pending||result.deferred>0;}catch{pending=true;}
  return pending?'Obsolete local data cleanup is pending. Reopening the library retries cleanup.':null;
 }
 function assertStatus(status:TransferStatusReceipt,target:TransferTarget){
  if(status.transferId!==target.sessionId||status.publicationId!==target.publicationId||
     status.operation!==target.operation||!sameRuntime(status.runtime,target.runtime))throw new Error('Download receipt changed.');
 }
 async function resolveIntent(intent:DownloadIntent,signal?:AbortSignal){
  const operation=intent.installedRevision?'update':'install';
  let current=intent;
  if(!intent.sessionId){
   const r=await api.beginDownload(intent.publicationId,intent.runtime.revision,intent.installedRevision,intent.requestKey,signal);
   if(r.publicationId!==intent.publicationId||!sameRuntime(r.runtime,intent.runtime))throw new Error('The game version changed.');
   current=await local.bindDownloadIntent(intent,{accountId:owner,publicationId:intent.publicationId,sessionId:r.transferId,operation,runtime:intent.runtime});
  }
  const target:TransferTarget={accountId:owner,publicationId:current.publicationId,sessionId:current.sessionId!,operation,runtime:current.runtime};
  const status=await api.transfer(target.sessionId,signal);
  assertStatus(status,target);
  return {current,target,status};
 }
 async function withDownloadRequest<T>(id:string,work:()=>Promise<T>):Promise<T>{
  if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Managed downloads require browser storage coordination support.');
  return navigator.locks.request('studyverse:marketplace:download:'+owner+':'+id,{mode:'exclusive',ifAvailable:true},lock=>{
   if(!lock)throw new Error('This download is being managed in another window.');
   return work();
  });
 }
 async function runDownload(id:string,selection:DownloadSelection,confirmReset:boolean,progress:TransferProgress,signal?:AbortSignal){
  return withDownloadRequest(id,()=>runDownloadCurrent(id,selection,confirmReset,progress,signal));
 }
 async function runDownloadCurrent(id:string,selection:DownloadSelection,confirmReset:boolean,progress:TransferProgress,signal?:AbortSignal){
  local.assertWorkspaceCurrent();
  if(!isSupportedRuntime(selection.runtime))throw new Error('This runtime format is temporarily unavailable. Cancel a pending request or wait for support to return.');
  let intent=local.getDownloadIntent(id);
  if(!intent){
   // Fetch only metadata; start the transfer after a specific Install/Update action.
   const snapshot=await fetchOwned(signal),game=snapshot.items.find(g=>g.publicationId===id);
   if(!game)throw new Error('This game is no longer in Owned Games.');
   const currentInstallation=local.getInstallation(id);
   if(!game.runtime||!sameRuntime(game.runtime,selection.runtime)||(currentInstallation?.generation??null)!==selection.generation)
    throw new Error('The selected game version or installation changed. Fetch Games and choose again.');
   const state=deriveOwnedGameState(game,currentInstallation);
   if(state!=='not_installed'&&state!=='update_available')throw new Error('This game cannot be installed or updated.');
   intent=await local.createDownloadIntent(game,confirmReset,selection.generation);
  }
  if(!sameRuntime(intent.runtime,selection.runtime)||intent.expectedInstallGeneration!==selection.generation)
   throw new Error('The download selection changed. Resume the saved request.');
  if(intent.installedRevision&&!confirmReset)throw new Error('Confirm the saved-progress reset before resuming this update.');
  const {current,target,status}=await resolveIntent(intent,signal);
  if(!['staging','paused','complete'].includes(status.status))throw new Error('This transfer ended. Cancel it before starting a new request.');
  if(status.status!=='complete'&&Date.parse(status.expiresAt)<=Date.now())
   throw new Error('The installation request expired. Cancel it before starting a new request.');
  const snapshot=await fetchOwned(signal);
  const game=snapshot.items.find(g=>g.publicationId===id);
  if(!game||game.entitlement!=='active'||game.availability!=='available'||!game.runtime||!sameRuntime(game.runtime,current.runtime))
   throw new Error('The available runtime changed. Cancel the old transfer and refresh.');
  await local.beginDownload(target,current.expectedInstallGeneration,status.expiresAt);
  const result=await continueManagedDownload(api,target,local.downloads,async bytes=>{await inspectInstallableRuntime(bytes,current.descriptor,target.runtime);},progress,signal);
  if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
  const installed=await local.commitInstallation(target,current.descriptor,result.acknowledgment,confirmReset);
  return {installed,warning:await cleanup()};
 }
 async function cancelDownload(id:string,signal?:AbortSignal){
  return withDownloadRequest(id,async()=>{
   let intent=local.getDownloadIntent(id);
   if(!intent)throw new Error('No pending download.');
   if(!intent.sessionId){
    const result=await api.abandonRequest(intent.requestKey,signal);
    if(result.kind==='abandoned'){
     await local.clearUnboundDownloadIntent(intent);
     return cleanup();
    }
    const r=result.transfer;
    const operation=intent.installedRevision?'update':'install';
    if(r.operation!==operation||r.publicationId!==id||!sameRuntime(r.runtime,intent.runtime))
     throw new Error('Download receipt changed.');
    intent=await local.bindDownloadIntent(intent,{accountId:owner,publicationId:id,sessionId:r.transferId,operation,runtime:intent.runtime});
   }
   const {current,target,status}=await resolveIntent(intent,signal);
   let final=status;
   if(!['failed','canceled','complete'].includes(status.status)){
    try{await api.cancelTransfer(target.sessionId,signal);}
    catch(error){
     final=await api.transfer(target.sessionId,signal);assertStatus(final,target);
     if(!['failed','canceled','complete'].includes(final.status))throw error;
    }
    final=await api.transfer(target.sessionId,signal);assertStatus(final,target);
   }
   if(!['failed','canceled','complete'].includes(final.status))throw new Error('Cancellation is not yet confirmed.');
   await local.abandonDownloadIntent(current,target);
   return cleanup();
  });
 }
 async function uninstall(id:string,generation:string){await local.uninstall(id,generation);return cleanup();}
 async function editPublication(p:PublicationSummary,metadata:PublicationInput['metadata'],signal?:AbortSignal){
  if(p.creatorAccountId!==owner||p.status!=='published')throw new Error('Refresh My Publications.');
  await api.editMetadata(p.publicationId,p.metadataGeneration,normalizePublicationDetails(metadata),signal);
 }
 async function deletePublication(p:PublicationSummary,signal?:AbortSignal){
  if(p.creatorAccountId!==owner||p.status==='deleted')throw new Error('Refresh My Publications.');
  await api.deletePublication(p.publicationId,signal);
 }
 async function changeLibrary(game:OwnedGame,action:LibraryChange,signal?:AbortSignal){
  if(local.getDownloadIntent(game.publicationId))throw new Error('Finish or cancel the download first.');
  if(action==='surrender'&&local.getInstallation(game.publicationId))
   throw new Error('Uninstall this game on this device before giving up paid access.');
  await api.changeLibrary(game,action,signal);
  await fetchOwned(signal).catch(()=>{throw new Error('Account updated. Choose Fetch Games to refresh this device.');});
 }
 const initialCleanupWarning=await cleanup();
 return {local,changeLibrary,fetchOwned,fetchPublications,runDownload,cancelDownload,uninstall,editPublication,deletePublication,cleanup,initialCleanupWarning};
}
export type MarketplaceManagement=Awaited<ReturnType<typeof openMarketplaceManagement>>;
export function editablePublicationDetails(p:PublicationSummary):PublicationInput['metadata']{
 const m=p.metadata;
 return {title:m.title,description:m.description,tags:m.tags,youtubeUrl:'https://www.youtube.com/watch?v='+m.youtubeVideoId,
  visibility:m.visibility,pricing:m.pricing,versionLabel:m.versionLabel,releaseNotes:m.releaseNotes};
}
