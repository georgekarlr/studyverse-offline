import type {OnPublicationWait} from './publicationWait';
import {WEB_TARGET} from './gamePlatform';
import type {StudyRepository} from '../persistence/repository';
import {assertQuotaForStagedBytes,normalizeStorageError} from '../persistence/projectContent/quotaManager';
import {openMarketplaceLibrary} from './managedBytes';
import {createMarketplaceApi,MarketplaceApiError,type PublicationInput,type TransferReceipt} from './api';
import {sameRuntime} from './domain';
import {preparedRuntimeFormat,publicationSizeWarning} from './runtimeLimits';
import {normalizePublicationDetails} from './publicationDetails';
import {assertPublicationSourceCurrent,type PublicationPreparation} from './publicationPreparation';
import {assertSubmissionRuntime,recordLiveTestConfirmation,type LiveTestConfirmation} from './preparedRuntime';
import {PublicationEnded,publicationEnded,startPublication,continuePublication,assertCommittedPublicationReceipt,type TransferProgress} from './transferDriver';
import type {TransferTarget} from './transferState';

type Input=Omit<PublicationInput,'runtime'>;
export type PublicationDestination={publicationId:string|null;expectedBaseRevision:number;expectedMetadataGeneration:number|null};
export interface PublicationDraft extends PublicationPreparation{
 readonly owner:string;
 readonly generation:string;
 readonly revision:number;
 readonly destination:PublicationDestination;
 readonly requestKey:string;
 readonly confirmation:LiveTestConfirmation|null;
 readonly input:Input|null;
 /** Editable metadata retained after a confirmed title conflict. */
 readonly rejectedDetails?:Input['metadata'];
 readonly recoveredDetails?:Input['metadata'];
 readonly target:TransferTarget|null;
 readonly outcome:TransferReceipt|null;
}
const STORE='database';
const prefix=(owner:string)=>'marketplace:account:'+owner+':publication:';
const key=(owner:string,id:string)=>prefix(owner)+encodeURIComponent(id);
type PendingTarget=Pick<PublicationDraft,'projectId'|'generation'|'revision'>;
type Mutation<T>=(current:PublicationDraft|null,put:(value:PublicationDraft|null)=>void)=>T;
function conflict():never{throw new Error('The publication draft changed in another window. Reopen it.');}

/** Account-local durable snapshot: request key, tested bytes, frozen metadata,
 * and transfer target. A verified receipt retires the journal in one transaction.
 */
export async function openPublicationDrafts(repo:StudyRepository,owner:string){
 const workspace=await repo.openMarketplaceLocalStore(owner);
 async function access<T>(projectId:string,mode:IDBTransactionMode,fn:Mutation<T>):Promise<T>{
  workspace.assertWorkspaceCurrent();
  const db=await openMarketplaceLibrary();
  try{
   workspace.assertWorkspaceCurrent();
   return await new Promise<T>((resolve,reject)=>{
    const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE),k=key(owner,projectId),get=store.get(k);
    let result:T;let failure:unknown;
    get.onsuccess=()=>{
     try{
      workspace.assertWorkspaceCurrent();
      const current=(get.result??null) as PublicationDraft|null;
      if(current&&(current.owner!==owner||current.projectId!==projectId||!(current.prepared.bytes instanceof Blob)))conflict();
      result=fn(current,value=>{if(value===null)store.delete(k);else store.put(value,k);});
     }catch(e){failure=e;tx.abort();}
    };
    tx.oncomplete=()=>resolve(result);
    tx.onerror=tx.onabort=()=>reject(failure??tx.error??new Error('Publication draft storage failed.'));
   });
  }catch(e){throw normalizeStorageError(e,'saving publication preparation');}finally{db.close();}
 }
 const read=(id:string)=>access(id,'readwrite',(current,put)=>{
  if(current?.outcome){put(null);return null;}
  return current;
 });
 /** Remove pre-upgrade receipts and collect only IDs for interrupted uploads.
  * Network calls must stay outside the IndexedDB transaction. */
 async function sweepLocal():Promise<PendingTarget[]>{
  workspace.assertWorkspaceCurrent();
  const db=await openMarketplaceLibrary();
  try{
   workspace.assertWorkspaceCurrent();
   return await new Promise<PendingTarget[]>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),p=prefix(owner);
    const request=tx.objectStore(STORE).openCursor(IDBKeyRange.bound(p,p+'\uffff'));
    const results:PendingTarget[]=[];let failure:unknown;
    request.onsuccess=()=>{
     try{
      workspace.assertWorkspaceCurrent();
      const cursor=request.result;if(!cursor)return;
      const d=cursor.value as PublicationDraft;
      if(d.owner!==owner||key(owner,d.projectId)!==cursor.key||!(d.prepared.bytes instanceof Blob))conflict();
      if(d.outcome){cursor.delete();cursor.continue();return;}
      if(d.input&&d.target)results.push({projectId:d.projectId,generation:d.generation,revision:d.revision});
      cursor.continue();
     }catch(e){failure=e;tx.abort();}
    };
    tx.oncomplete=()=>resolve(results);
    tx.onabort=tx.onerror=()=>reject(failure??tx.error??new Error('Unable to check interrupted uploads.'));
   });
  }finally{db.close();}
 }
 async function retireCompleted(online:boolean,signal:AbortSignal){
  const pending=await sweepLocal();
  if(!online||!pending.length||signal.aborted)return;
  const api=createMarketplaceApi(owner);
  for(const item of pending){
   if(signal.aborted)return;
   try{
    await exclusive(item,async current=>{
     const target=current.target;
     if(!target||target.accountId!==owner||!current.input)return;
     const receipt=await api.transfer(target.sessionId,signal);
     if(publicationEnded(receipt,target)){
      await recoverPreparation(current);
      return;
     }
     if(receipt.status!=='complete'&&receipt.status!=='cleanup')return;
     assertCommittedPublicationReceipt(receipt,target);
     await change(current,{outcome:receipt});
    });
   }catch{
    // Another tab may be sending this upload. Never infer success or
    // cancel a transfer on a busy lock, connection loss or unknown reply.
    workspace.assertWorkspaceCurrent();
   }
  }
 }
 async function exclusive<T>(d:PendingTarget,work:(current:PublicationDraft)=>Promise<T>):Promise<T>{
  if(typeof navigator==='undefined'||!navigator.locks)throw new Error('Publication recovery requires browser storage coordination support.');
  return navigator.locks.request('studyverse:marketplace:publication:'+owner+':'+encodeURIComponent(d.projectId),
   {mode:'exclusive',ifAvailable:true},async lock=>{
    if(!lock)throw new Error('This submission is being managed in another window.');
    const current=await read(d.projectId);
    if(!current||current.generation!==d.generation||current.revision!==d.revision)conflict();
    return work(current);
   });
 }
 async function recoverPreparation(current:PublicationDraft){
  // No automatic republishing. Only a fresh explicit submission gets a new key.
  return change(current,{requestKey:crypto.randomUUID(),recoveredDetails:current.input!.metadata,input:null,target:null});
 }
 async function change(draft:PublicationDraft,patch:Partial<Pick<PublicationDraft,'confirmation'|'input'|'target'|'outcome'|'rejectedDetails'|'requestKey'|'recoveredDetails'>>):Promise<PublicationDraft>{
  return access(draft.projectId,'readwrite',(current,put)=>{
   if(!current||current.generation!==draft.generation||current.revision!==draft.revision)conflict();
   const next={...current,...patch,revision:current.revision+1};
   // A cleanup receipt also means the new version is already committed.
   // Return it to the dialog without storing the package or a receipt locally.
   put(next.outcome?null:next);return next;
  });
 }
 async function create(preparation:PublicationPreparation,destination:PublicationDestination,replaceGeneration:string|null=null):Promise<PublicationDraft>{
  await assertQuotaForStagedBytes(preparation.prepared.byteLength);
  await assertPublicationSourceCurrent(repo,preparation.projectId,preparation.sourceFingerprint);
  return access(preparation.projectId,'readwrite',(current,put)=>{
   if((current?.generation??null)!==replaceGeneration||(current?.input&&!current.outcome))conflict();
   const next:PublicationDraft={...preparation,owner,destination,generation:crypto.randomUUID(),revision:1,
    requestKey:crypto.randomUUID(),confirmation:null,input:null,target:null,outcome:null};
   put(next);return next;
  });
 }
 async function confirm(draft:PublicationDraft):Promise<PublicationDraft>{
  if(draft.input||draft.outcome)conflict();
  await assertPublicationSourceCurrent(repo,draft.projectId,draft.sourceFingerprint);
  // Called by the trusted preview UI only after the creator runs this exact artifact.
  const confirmation=recordLiveTestConfirmation(draft.prepared);
  await assertSubmissionRuntime(draft.prepared,confirmation);
  return change(draft,{confirmation});
 }
 async function submit(draft:PublicationDraft,metadata:PublicationInput['metadata'],progress:TransferProgress,signal?:AbortSignal,onWaiting?:OnPublicationWait):Promise<PublicationDraft>{
  return exclusive(draft,current=>submitCurrent(current,metadata,progress,signal,onWaiting));
 }
 async function submitCurrent(draft:PublicationDraft,metadata:PublicationInput['metadata'],progress:TransferProgress,signal?:AbortSignal,onWaiting?:OnPublicationWait):Promise<PublicationDraft>{
  if(draft.outcome)return draft;
  let current=draft;
  const api=createMarketplaceApi(owner);
  if(!current.input){
   const warning=publicationSizeWarning(current.prepared.bytes.size);
   if(warning)throw new Error(warning);
   await assertSubmissionRuntime(draft.prepared,draft.confirmation);
   const details=normalizePublicationDetails(metadata);
   // Keep the preparation editable if the server is closed. Never clear
   // or re-key a previous attempt whose outcome may still be unknown.
   await api.checkPublicationAccess(signal);
   await assertPublicationSourceCurrent(repo,current.projectId,current.sourceFingerprint);
   signal?.throwIfAborted();
   // Freeze the intent before ANY network write. Retries reuse the same key and fields.
   current=await change(current,{rejectedDetails:undefined,recoveredDetails:undefined,input:{expectedBaseRevision:current.destination.expectedBaseRevision,
    expectedMetadataGeneration:current.destination.expectedMetadataGeneration,requestKey:current.requestKey,
    metadata:details,descriptor:{...current.descriptor,targetPlatform:WEB_TARGET}}});
  }
  try {
   if(!current.target){
    const r=await startPublication(api,current.destination.publicationId,current.input!,current.prepared,current.confirmation,signal,onWaiting);
    const target:TransferTarget={accountId:owner,publicationId:r.publicationId,sessionId:r.transferId,
     operation:current.destination.publicationId===null?'publish':'publish_update',runtime:r.runtime};
    current=await change(current,{target});
   }
   const receipt=await continuePublication(api,current.target!,current.prepared,current.confirmation,progress,signal);
   if(!sameRuntime(receipt.runtime,current.target!.runtime))conflict();
   return change(current,{outcome:receipt});
  } catch(error) {
   if(error instanceof PublicationEnded&&current.target){
    await recoverPreparation(current);
    throw error;
   }
   if(!(error instanceof MarketplaceApiError) || error.status!==409 || error.code!=='game_title_taken')throw error;
   // The account lock is already held locally. Fence any delayed begin or
   // reconcile the exact transfer before making the tested draft editable.
   const saved=await settleTransfer(current,true,signal);
   if(saved?.outcome)return saved;
   throw error;
  }
 }
 async function discard(draft:PublicationDraft):Promise<void>{
  // Do not discard an uncertain/live intent. Resume it first or use the explicit
  // server cancellation workflow.
  if(draft.input&&!draft.outcome)throw new Error('Resume the existing publication before discarding this draft.');
  await access(draft.projectId,'readwrite',(current,put)=>{
   if(!current||current.generation!==draft.generation||current.revision!==draft.revision)conflict();
   put(null);
  });
 }
 /** A missing begin receipt is reconciled without replaying begin or
  * creating a reservation. Only an authoritative fence or a terminal
  * transfer receipt permits clearing the local journal. */
 async function cancel(draft:PublicationDraft,signal?:AbortSignal):Promise<PublicationDraft|null>{
  return exclusive(draft,current=>settleTransfer(current,false,signal));
 }
 async function settleTransfer(current:PublicationDraft,keepPreparation:boolean,signal?:AbortSignal):Promise<PublicationDraft|null>{
   if(!current.input||current.outcome)throw new Error('No pending publication transfer.');
   const api=createMarketplaceApi(owner);
   const clear=()=>access(current.projectId,'readwrite',(saved,put)=>{
    if(!saved||saved.generation!==current.generation||saved.revision!==current.revision)conflict();
    if(keepPreparation){
     const editable:PublicationDraft={...saved,revision:saved.revision+1,requestKey:crypto.randomUUID(),
      rejectedDetails:saved.input!.metadata,input:null,target:null};
     put(editable);
     return editable;
    }
    put(null);return null;
   });
   if(!current.target){
    const result=await api.abandonRequest(current.requestKey,signal);
    if(result.kind==='abandoned')return clear();
    const r=result.transfer;
    const operation=current.destination.publicationId===null?'publish':'publish_update';
    const expected={revision:current.destination.expectedBaseRevision+1,sha256:current.prepared.sha256,byteLength:current.prepared.byteLength,format:await preparedRuntimeFormat(current.prepared.bytes)};
    if(r.operation!==operation||!sameRuntime(r.runtime,expected)||
       (current.destination.publicationId!==null&&r.publicationId!==current.destination.publicationId))conflict();
    current=await change(current,{target:{accountId:owner,publicationId:r.publicationId,sessionId:r.transferId,operation,runtime:r.runtime}});
   }
   const target=current.target!;
   const verify=async()=>{
    const s=await api.transfer(target.sessionId,signal);
    if(s.transferId!==target.sessionId||s.publicationId!==target.publicationId||s.operation!==target.operation||
       !sameRuntime(s.runtime,target.runtime))conflict();
    return s;
   };
   let status=await verify();
   if(status.status==='complete'||status.status==='cleanup'){
    assertCommittedPublicationReceipt(status,target);
    return change(current,{outcome:status});
   }
   if(status.status!=='failed'&&status.status!=='canceled'){
    // Even expired staging/verifying requests may be canceled by the server.
    // If completion won the race, reconcile its receipt instead of guessing.
    try{await api.cancelTransfer(target.sessionId,signal);}
    catch(error){
     status=await verify();
     if(!['complete','cleanup','failed','canceled'].includes(status.status))throw error;
    }
    status=await verify();
   }
   if(status.status==='complete'||status.status==='cleanup'){
    assertCommittedPublicationReceipt(status,target);
    return change(current,{outcome:status});
   }
   if(status.status!=='failed'&&status.status!=='canceled')throw new Error('Cancellation is not yet confirmed. Retain the saved request.');
   return clear();
 }
 return {read,retireCompleted,create,confirm,submit,discard,cancel};
}
export type PublicationDraftStore=Awaited<ReturnType<typeof openPublicationDrafts>>;
