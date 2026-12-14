import type {StudyRepository} from '../persistence/repository';
import {assertQuotaForStagedBytes,normalizeStorageError} from '../persistence/projectContent/quotaManager';
import {openMarketplaceLibrary} from './managedBytes';
import {createMarketplaceApi,type PublicationInput,type TransferReceipt} from './api';
import {sameRuntime} from './domain';
import {normalizePublicationDetails} from './publicationDetails';
import {assertPublicationSourceCurrent,type PublicationPreparation} from './publicationPreparation';
import {assertSubmissionRuntime,recordLiveTestConfirmation,type LiveTestConfirmation} from './preparedRuntime';
import {startPublication,continuePublication,type TransferProgress} from './transferDriver';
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
 readonly target:TransferTarget|null;
 readonly outcome:TransferReceipt|null;
}
const STORE='database';
const key=(owner:string,id:string)=>'marketplace:account:'+owner+':publication:'+encodeURIComponent(id);
type Mutation<T>=(current:PublicationDraft|null,put:(value:PublicationDraft|null)=>void)=>T;
function conflict():never{throw new Error('The publication draft changed in another window. Reopen it.');}

/** Account-local durable snapshot: request key, tested bytes, frozen metadata,
 * transfer target and final receipt. Never part of ordinary library backups.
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
 const read=(id:string)=>access(id,'readonly',current=>current);
 async function change(draft:PublicationDraft,patch:Partial<Pick<PublicationDraft,'confirmation'|'input'|'target'|'outcome'>>):Promise<PublicationDraft>{
  return access(draft.projectId,'readwrite',(current,put)=>{
   if(!current||current.generation!==draft.generation||current.revision!==draft.revision)conflict();
   const next={...current,...patch,revision:current.revision+1};
   put(next);return next;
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
 async function submit(draft:PublicationDraft,metadata:PublicationInput['metadata'],progress:TransferProgress,signal?:AbortSignal):Promise<PublicationDraft>{
  if(draft.outcome)return draft;
  await assertSubmissionRuntime(draft.prepared,draft.confirmation);
  let current=draft;
  if(!current.input){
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
 async function discard(draft:PublicationDraft):Promise<void>{
  // Do not discard an uncertain/live intent. Resume it first or use the explicit
  // server cancellation workflow (to be connected in publication management).
  if(draft.input&&!draft.outcome)throw new Error('Resume the existing publication before discarding this draft.');
  await access(draft.projectId,'readwrite',(current,put)=>{
   if(!current||current.generation!==draft.generation||current.revision!==draft.revision)conflict();
   put(null);
  });
 }
 /** Cancel only a known server session. A lost begin receipt must be reconciled
  * by replaying its frozen request; never guess or discard an uncertain intent.
  */
 async function cancel(draft:PublicationDraft):Promise<PublicationDraft|null>{
  if(!draft.target||draft.outcome)throw new Error('Resume the submission first to reconcile its transfer.');
  const api=createMarketplaceApi(owner);
  const status=await api.transfer(draft.target.sessionId);
  if(status.transferId!==draft.target.sessionId||status.publicationId!==draft.target.publicationId||
     status.operation!==draft.target.operation||!sameRuntime(status.runtime,draft.target.runtime))conflict();
  if(status.status==='complete'||status.status==='cleanup')return change(draft,{outcome:status});
  if(status.status!=='failed'&&status.status!=='canceled')await api.cancelTransfer(draft.target.sessionId);
  // The server has confirmed terminal cancellation or failure. A newer local
  // journal must be reconciled separately rather than overwritten.
  return access(draft.projectId,'readwrite',(current,put)=>{
   if(!current||current.generation!==draft.generation||current.revision!==draft.revision)conflict();
   put(null);return null;
  });
 }
 return {read,create,confirm,submit,discard,cancel};
}
export type PublicationDraftStore=Awaited<ReturnType<typeof openPublicationDrafts>>;
