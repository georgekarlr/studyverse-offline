import {releaseTarget} from './gamePlatform';
import {isSupportedRuntime,isRuntimeWithinFormatLimit,preparedRuntimeFormat} from './runtimeLimits';
import { MARKETPLACE_CHUNK_BYTES, MarketplaceApiError, type MarketplaceApi, type PublicationInput, type TransferReceipt, type TransferStatusReceipt } from './api';
import { sameRuntime, type RuntimeFingerprint } from './domain';
import { assertSubmissionRuntime, matchesLiveTest, sha256Blob, type PreparedRuntime, type LiveTestConfirmation } from './preparedRuntime';
import type { TransferTarget } from './transferState';

export type TransferProgress=(completedBytes:number,totalBytes:number)=>void;

function assertReceipt(receipt:TransferReceipt,target:TransferTarget):void{
 if(receipt.transferId!==target.sessionId||receipt.publicationId!==target.publicationId||!sameRuntime(receipt.runtime,target.runtime))
  throw new Error('The marketplace transfer target changed.');
}
function assertOwner(api:MarketplaceApi,target:TransferTarget):void{
 if(api.owner!==target.accountId)throw new Error('This transfer belongs to another account.');
}
function abort(signal?:AbortSignal){if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');}
async function uploadRuntime(prepared:PreparedRuntime,revision:number,activationRequired=true):Promise<RuntimeFingerprint>{
 const format=await preparedRuntimeFormat(prepared.bytes);
 const runtime:RuntimeFingerprint={revision,sha256:prepared.sha256,byteLength:prepared.byteLength,format};
 if(!(activationRequired?isSupportedRuntime(runtime):isRuntimeWithinFormatLimit(runtime)))throw new Error('The runnable format or size is not currently supported.');
 return runtime;
}

// Only a refused admission can be retried here. Reuse the same account,
// intent and package, without re-uploading parts or rechecking a large binary.
function waitForSlot(ms:number,signal?:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  abort(signal);
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);
  function stop(){clearTimeout(timer);reject(signal?.reason??new DOMException('Aborted','AbortError'));}
  signal?.addEventListener('abort',stop,{once:true});
 });
}
async function beginWhenAvailable(api:MarketplaceApi,id:string|null,input:PublicationInput,signal?:AbortSignal,onWaiting?:(waiting:boolean)=>void){
 // Replaced versions have a two-minute grace period and a ten-minute sweep.
 const deadline=Date.now()+13*60_000;
 try{
  for(;;){
   abort(signal);
   try{return await api.beginPublication(id,input,signal);}
   catch(error){
    if(!onWaiting||!(error instanceof MarketplaceApiError)||error.status!==409||error.code!=='offline_game_transfer_limit')throw error;
    if(Date.now()>=deadline)throw new Error('Another upload is still pending. Finish or cancel it in the original project, then resume here.');
    onWaiting(true);
    await waitForSlot(45_000,signal);
   }
  }
 }finally{onWaiting?.(false);}
}

/** Caller must persist the request key and exact prepared bytes before starting
 * so a lost response or reopened application can resume the same publication.
 */
export async function startPublication(api:MarketplaceApi,publicationId:string|null,
 input:Omit<PublicationInput,'runtime'>,prepared:PreparedRuntime,confirmation:LiveTestConfirmation|null,signal?:AbortSignal,onWaiting?:(waiting:boolean)=>void){
 await assertSubmissionRuntime(prepared,confirmation);abort(signal);
 if(input.descriptor.category!==prepared.category)throw new Error('The runnable category changed.');
 const expected=await uploadRuntime(prepared,input.expectedBaseRevision+1);
 // Keep a legacy journal byte-for-byte stable on retry. The Worker accepts
 // omission only for the original web formats.
 releaseTarget(expected,input.descriptor.targetPlatform);
 if(expected.format==='binary-v1'){
  const {inspectPreparedArtifact}=await import('./runtimeValidation');
  await inspectPreparedArtifact(prepared.bytes,input.descriptor,prepared.sha256,signal);
 }
 abort(signal);
 const r=await beginWhenAvailable(api,publicationId,{...input,runtime:expected},signal,onWaiting);
 if(!sameRuntime(r.runtime,expected)||(publicationId!==null&&r.publicationId!==publicationId))throw new Error('Invalid publication transfer.');
 return r;
}

/** A committed publication receipt is metadata, not permission to upload. */
export function assertCommittedPublicationReceipt(status:TransferStatusReceipt,target:TransferTarget):void{
 assertReceipt(status,target);
 if(!['publish','publish_update'].includes(target.operation)||status.operation!==target.operation||
    !['complete','cleanup'].includes(status.status)||status.acknowledgedBytes!==target.runtime.byteLength)
  throw new Error('The publication completion receipt is inconsistent.');
}

/** Resume from server-acknowledged bytes using the same immutable, tested blob.
 * Pause = abort current request and retain the journal. No automatic update.
 */
export async function continuePublication(api:MarketplaceApi,target:TransferTarget,prepared:PreparedRuntime,
 confirmation:LiveTestConfirmation|null,onProgress:TransferProgress,signal?:AbortSignal):Promise<TransferReceipt>{
 assertOwner(api,target);
 if(!['publish','publish_update'].includes(target.operation)||!matchesLiveTest(prepared,confirmation)||
    !sameRuntime(await uploadRuntime(prepared,target.runtime.revision,false),target.runtime))
  throw new Error('Choose the exact runnable used for this submission.');
 const s=await api.transfer(target.sessionId,signal);assertReceipt(s,target);
 if(s.operation!==target.operation)throw new Error('Invalid publication transfer.');
 if(s.status==='complete'||s.status==='cleanup'){
  assertCommittedPublicationReceipt(s,target);onProgress(target.runtime.byteLength,target.runtime.byteLength);return s;
 }
 if(s.status!=='staging'&&s.status!=='verifying')throw new Error('This publication cannot be resumed.');
 if(!isSupportedRuntime(target.runtime))throw new Error('This runtime format is temporarily unavailable. Cancel the pending request or wait for support to return.');
 await assertSubmissionRuntime(prepared,confirmation);abort(signal);
 if(target.runtime.format==='binary-v1'){
  const {openPreparedRunnablePackage}=await import('./runnablePackage');
  const checked=await openPreparedRunnablePackage(prepared.bytes,prepared.sha256,signal);
  if(checked.metadata.category!==prepared.category)throw new Error('The runnable category changed.');
 }
 abort(signal);
 let offset=s.acknowledgedBytes;
 const total=target.runtime.byteLength;
 if(offset!==total&&offset%MARKETPLACE_CHUNK_BYTES!==0)throw new Error('Invalid acknowledged upload position.');
 onProgress(offset,total);
 while(offset<total){
  abort(signal);
  if(s.status==='verifying')throw new Error('The upload is incomplete.');
  const end=Math.min(total,offset+MARKETPLACE_CHUNK_BYTES);
  const result=await api.uploadPart(target.sessionId,Math.floor(offset/MARKETPLACE_CHUNK_BYTES)+1,prepared.bytes.slice(offset,end),signal);
  assertReceipt(result,target);
  if(result.acknowledgedBytes<end||result.acknowledgedBytes>total||(result.acknowledgedBytes!==total&&result.acknowledgedBytes%MARKETPLACE_CHUNK_BYTES!==0))
   throw new Error('Invalid acknowledged upload position.');
  offset=result.acknowledgedBytes;onProgress(offset,total);
 }
 return finishPublication(api,target,signal);
}

/** A failed completion response can arrive after the transaction committed.
 * Reconcile with one read. Only an explicit resume may retry the write. */
async function finishPublication(api:MarketplaceApi,target:TransferTarget,signal?:AbortSignal):Promise<TransferStatusReceipt>{
 abort(signal);
 try{
  const result=await api.completePublication(target.sessionId,signal);
  assertReceipt(result,target);
  if(result.status!=='complete'&&result.status!=='cleanup')throw new Error('The publication was not committed.');
 }catch(error){
  const serverFailure=error instanceof MarketplaceApiError&&error.status>=500&&error.status<600;
  const lostResponse=error instanceof TypeError||(error instanceof DOMException&&error.name==='TimeoutError');
  if(!serverFailure&&!lostResponse)throw error;
 }
 abort(signal);
 let receipt:TransferStatusReceipt;
 try{
  receipt=await api.transfer(target.sessionId,signal);
 }catch(error){
  abort(signal);
  if(error instanceof MarketplaceApiError&&error.status<500)throw error;
  throw new Error('Publication could not be confirmed. Keep this submission and choose Resume Submission when connected to check again.');
 }
 abort(signal);
 assertReceipt(receipt,target);
 if(receipt.operation!==target.operation)throw new Error('Invalid publication transfer.');
 if(receipt.status==='failed'||receipt.status==='canceled')throw new Error('This submission ended without publication. Choose Cancel Submission to release this attempt before starting again.');
 if(receipt.status==='verifying'||receipt.status==='staging'){
  if(Date.parse(receipt.expiresAt)<=Date.now())throw new Error('The upload window has ended. Choose Cancel Submission to release this attempt before starting again.');
  if(receipt.acknowledgedBytes===target.runtime.byteLength)
   throw new Error('The full game was uploaded. Publishing is still pending. Choose Resume Submission to finish without uploading the game again.');
 }
 if(receipt.status==='committing')throw new Error('Publication is still processing. Wait a moment, then choose Resume Submission to check again.');
 assertCommittedPublicationReceipt(receipt,target);
 return receipt;
}

/** Account-scoped durable staging port, to be implemented using existing local
 * persistence. append must be atomic with the expected offset and target;
 * getBlob must return exactly the durable acknowledged prefix. Never store
 * marketplace bytes in editable or exportable project records.
 */
export interface DownloadStage {
 getOffset(target:TransferTarget):Promise<number>;
 append(target:TransferTarget,expectedOffset:number,chunk:Blob):Promise<void>;
 getBlob(target:TransferTarget):Promise<Blob>;
}
export type ValidateDownloadedRuntime=(bytes:Blob,target:TransferTarget)=>Promise<void>;

// Retry only idempotent reads. Keep the durable cursor unchanged until append succeeds.
async function readDownloadRange(api:MarketplaceApi,target:TransferTarget,start:number,end:number,signal?:AbortSignal){
 for(let attempt=0;;attempt++){
  abort(signal);
  try{return await api.downloadRange(target.sessionId,target.runtime,start,end,signal);}
  catch(error){
   abort(signal);
   const retry=error instanceof TypeError || (error instanceof DOMException&&error.name==='TimeoutError') ||
    (error instanceof MarketplaceApiError && [502,503,504].includes(error.status));
   if(!retry||attempt>=2)throw error;
   await new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve();},750*2**attempt);
    function cancel(){clearTimeout(timer);reject(signal?.reason??new DOMException('Aborted','AbortError'));}
    signal?.addEventListener('abort',cancel,{once:true});
   });
  }
 }
}

/** Returns verified staged data only. Does not replace installations, delete
 * saves, expose a file export, or claim an installation is committed.
 */
export async function continueManagedDownload(api:MarketplaceApi,target:TransferTarget,stage:DownloadStage,
 validate:ValidateDownloadedRuntime,onProgress:TransferProgress,signal?:AbortSignal):Promise<{bytes:Blob;acknowledgment:TransferStatusReceipt}>{
 assertOwner(api,target);
 if(!['install','update'].includes(target.operation)||!isSupportedRuntime(target.runtime))throw new Error('Invalid installation transfer.');
 const status=await api.transfer(target.sessionId,signal);assertReceipt(status,target);
 if(status.operation!==target.operation||!['staging','paused','complete'].includes(status.status))throw new Error('This installation cannot be resumed.');
 const total=target.runtime.byteLength;
 let offset=await stage.getOffset(target);
 if(!Number.isSafeInteger(offset)||offset<0||offset>total||(offset!==total&&offset%MARKETPLACE_CHUNK_BYTES!==0))throw new Error('Invalid local transfer position.');
 if(status.status==='complete'&&offset!==total)throw new Error('Start a new transfer to restore the incomplete local application.');
 onProgress(offset,total);
 while(offset<total){
  abort(signal);
  const end=Math.min(total,offset+MARKETPLACE_CHUNK_BYTES);
  const chunk=await readDownloadRange(api,target,offset,end-1,signal);
  abort(signal);
  await stage.append(target,offset,chunk);
  offset=end;onProgress(offset,total);
 }
 const bytes=await stage.getBlob(target);
 if(bytes.size!==total||await sha256Blob(bytes,signal)!==target.runtime.sha256)throw new Error('Runtime integrity verification failed.');
 await validate(bytes,target);abort(signal);
 // A lost acknowledgment response or interrupted local commit may leave a
 // completed remote receipt. Revalidate local bytes above; do not replay the
 // completion mutation when the exact authoritative receipt already exists.
 const acknowledged=status.status==='complete'?status:await api.acknowledgeDownload(target.sessionId,target.runtime,signal);
 assertReceipt(acknowledged,target);
 if(acknowledged.status!=='complete'||acknowledged.operation!==target.operation||acknowledged.acknowledgedBytes!==total)
  throw new Error('The download was not acknowledged.');
 return {bytes,acknowledgment:acknowledged};
}
