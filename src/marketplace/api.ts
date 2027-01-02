import {MarketplaceApiError,readPublicationBlocker} from './marketplaceError';
export {MarketplaceApiError} from './marketplaceError';
import {releaseTarget,type GameTargetPlatform} from './gamePlatform';
import { readProfile, type SellerInput } from './sellerProfile';
import { liveToken } from '../services/billingService';
import { isGameIntegrationType, type GameIntegrationType } from '../engine/gameIntegrationTypes';
import { isActiveStudyItemType, type StudyItemType } from '../types/study';
import { type LibraryChange, type OwnedGame, type PublicationMetadata, type RuntimeFingerprint } from './domain';
import type { TransferOperation, TransferStatus } from './transferState';

const BASE=(import.meta.env.VITE_STUDYVERSE_API_URL||'https://studyapi.ceintelly.com').replace(/\/$/,'')+'/v1/game-marketplace';
export const MARKETPLACE_CHUNK_BYTES=8*1024*1024;
import {isSupportedRuntime,isRuntimeWithinFormatLimit} from './runtimeLimits';
export {MARKETPLACE_MAX_HTML_BYTES} from './runtimeLimits';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPERATIONS:readonly TransferOperation[]=['publish','publish_update','install','update'];
const STATUSES:readonly TransferStatus[]=['staging','paused','verifying','committing','cleanup','complete','failed','canceled'];

export interface PublicationSummary {
 readonly targetPlatform?:GameTargetPlatform;
 readonly publicationId:string;
 readonly creatorAccountId:string;
 readonly category:GameIntegrationType;
 readonly framework:'vanilla';
 readonly supportedTypes:readonly StudyItemType[];
 readonly metadata:PublicationMetadata;
 readonly metadataGeneration:number;
 readonly status:'draft'|'published'|'suspended'|'deleted';
 readonly runtime:RuntimeFingerprint|null;
}
export interface PublicationInput {
 readonly expectedBaseRevision:number;
 readonly expectedMetadataGeneration:number|null;
 readonly requestKey:string;
 readonly metadata:Omit<PublicationMetadata,'youtubeVideoId'>&{readonly youtubeUrl:string};
 readonly descriptor:{readonly targetPlatform?:GameTargetPlatform;readonly category:GameIntegrationType;readonly framework:'vanilla';readonly supportedTypes:readonly StudyItemType[]};
 readonly runtime:RuntimeFingerprint;
}
export interface TransferReceipt {
 readonly transferId:string;
 readonly publicationId:string;
 readonly runtime:RuntimeFingerprint;
 readonly status:TransferStatus;
}
export interface TransferStatusReceipt extends TransferReceipt {
 readonly operation:TransferOperation;
 readonly acknowledgedBytes:number;
 readonly expiresAt:string;
}
export interface MarketplacePage<T>{readonly items:readonly T[];readonly nextCursor:string|null;}

function invalid():never{throw new Error('Invalid marketplace response. Refresh and try again.');}
function record(v:unknown):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v))invalid();
 return v as Record<string,unknown>;
}
function id(v:unknown):string{if(typeof v!=='string'||!UUID.test(v))invalid();return v;}
function text(v:unknown):string{if(typeof v!=='string')invalid();return v;}
function count(v:unknown,min=0):number{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min)invalid();return v;}
function runtime(v:unknown):RuntimeFingerprint{
 const r=record(v),format=r.format===undefined?'html-v1':r.format;
 if(format!=='html-v1'&&format!=='binary-v1')invalid();
 const out:RuntimeFingerprint={revision:count(r.revision,1),sha256:text(r.sha256),byteLength:count(r.byteLength,1),format};
 if(!isRuntimeWithinFormatLimit(out))invalid();
 return out;
}
function metadata(v:unknown):PublicationMetadata{
 const m=record(v),p=record(m.pricing);
 if(m.visibility!=='private'&&m.visibility!=='public')invalid();
 if(!Array.isArray(m.tags)||m.tags.some(t=>typeof t!=='string'))invalid();
 let pricing:PublicationMetadata['pricing'];
 if(p.kind==='free')pricing={kind:'free'};
 else if(p.kind==='paid'&&p.currency==='PHP')pricing={kind:'paid',amountMinor:count(p.amountMinor,1),currency:'PHP'};
 else return invalid();
 const youtubeVideoId=text(m.youtubeVideoId);
 if(!/^[A-Za-z0-9_-]{11}$/.test(youtubeVideoId))invalid();
 return {title:text(m.title),description:text(m.description),tags:[...m.tags],youtubeVideoId,
  visibility:m.visibility,pricing,versionLabel:text(m.versionLabel),releaseNotes:text(m.releaseNotes)};
}
function common(v:unknown){
 const r=record(v);
 if(!isGameIntegrationType(r.category)||r.framework!=='vanilla'||!Array.isArray(r.supportedTypes)
  ||!r.supportedTypes.every(isActiveStudyItemType))invalid();
 const fingerprint=r.runtime===null?null:runtime(r.runtime);
 const targetPlatform=releaseTarget(fingerprint,r.targetPlatform);
 return {publicationId:id(r.publicationId),creatorAccountId:id(r.creatorAccountId),category:r.category,targetPlatform,
  framework:'vanilla' as const,supportedTypes:[...r.supportedTypes] as StudyItemType[],
  metadata:metadata(r.metadata),runtime:fingerprint};
}
function publication(v:unknown,owner:string):PublicationSummary{
 const r=record(v),c=common(r);
 if(c.creatorAccountId!==owner||!(r.status==='draft'||r.status==='published'||r.status==='suspended'||r.status==='deleted'))invalid();
 return {...c,status:r.status,metadataGeneration:count(r.metadataGeneration,1)};
}
function owned(v:unknown,owner:string):OwnedGame{
 const r=record(v),c=common(r);
 if(r.accountId!==owner||!(r.entitlement==='active'||r.entitlement==='restricted'||r.entitlement==='revoked')
  ||!(r.availability==='available'||r.availability==='deleted'||r.availability==='suspended'))invalid();
 const accessKind=r.accessKind;
 if(accessKind!==undefined&&accessKind!=='creator'&&accessKind!=='free'&&accessKind!=='paid')invalid();
 if(accessKind!==undefined&&((accessKind==='creator')!==(owner===c.creatorAccountId)))invalid();
 if(r.removed!==undefined&&typeof r.removed!=='boolean')invalid();
 const u=r.upgrade==null?null:record(r.upgrade);
 const upgrade=u?{revision:count(u.revision,1),byteLength:count(u.byteLength,1),generation:count(u.generation,1),label:text(u.label)}:null;
 if(upgrade&&(accessKind!=='paid'||!c.runtime||upgrade.revision<=c.runtime.revision))invalid();
 return {...c,accountId:owner,entitlement:r.entitlement,availability:r.availability,accessKind,removed:r.removed===true,upgrade};
}
function page<T>(v:unknown,decode:(x:unknown)=>T):MarketplacePage<T>{
 const r=record(v);
 if(!Array.isArray(r.items)||r.items.length>100)invalid();
 return {items:r.items.map(decode),nextCursor:r.nextCursor===null?null:id(r.nextCursor)};
}
function receipt(v:unknown):TransferReceipt{
 const r=record(v),status=text(r.status) as TransferStatus;
 if(!STATUSES.includes(status))invalid();
 return {transferId:id(r.transferId),publicationId:id(r.publicationId),runtime:runtime(r.runtime),status};
}
function transferStatus(v:unknown):TransferStatusReceipt{
 const r=record(v),base=receipt(r),operation=text(r.operation) as TransferOperation,acknowledgedBytes=count(r.acknowledgedBytes);
 if(!OPERATIONS.includes(operation)||acknowledgedBytes>base.runtime.byteLength)invalid();
 const expiresAt=text(r.expiresAt);
 if(!Number.isFinite(Date.parse(expiresAt)))invalid();
 return {...base,operation,acknowledgedBytes,expiresAt};
}

function checkAbort(signal?:AbortSignal):void{if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');}

/** Account-bound client. Obtain a fresh existing session token per operation.
 * No credentials, provider keys or runnable URLs are stored by this module.
 */
export function createMarketplaceApi(owner:string){
 id(owner);
 async function request(path:string,method:string,body?:BodyInit,contentType?:string,signal?:AbortSignal):Promise<Response>{
  checkAbort(signal);
  const token=await liveToken(owner);checkAbort(signal);
  const headers=new Headers({Authorization:'Bearer '+token});
  if(contentType)headers.set('Content-Type',contentType);
  const timeout=AbortSignal.timeout(path.endsWith('/complete') ? 510000 : 120000);
  const combined=signal?AbortSignal.any([signal,timeout]):timeout;
  const res=await fetch(BASE+path,{method,headers,body,cache:'no-store',signal:combined});
  if(!res.ok){
   const v=await res.json().catch(()=>null);
   if(res.status===503&&v?.error?.code==='offline_game_unavailable'){
    throw new MarketplaceApiError(res.status,v.error.code,
     'Online marketplace services are unavailable. You can still prepare and test games locally. Try again later.');
   }
   const code=typeof v?.error?.code==='string'?v.error.code:'marketplace_request_failed';
   const blocker=res.status===409&&(code==='offline_game_transfer_limit'||code==='offline_game_staging_quota_exceeded')
    ?readPublicationBlocker(v?.error?.blocker):null;
   // A private game title is owner data, including on a refused submission.
   if(blocker){await liveToken(owner);checkAbort(signal);}
   throw new MarketplaceApiError(res.status,code,
    typeof v?.error?.message==='string'?v.error.message:'StudyVerse marketplace request failed.',blocker);
  }
  // Detect an account switch while the request was in flight before exposing the response.
  try{await liveToken(owner);checkAbort(signal);}catch(e){await res.body?.cancel().catch(()=>undefined);throw e;}
  return res;
 }
 async function jsonRequest(path:string,method='GET',value?:unknown,signal?:AbortSignal):Promise<unknown>{
  const res=await request(path,method,value===undefined?undefined:JSON.stringify(value),value===undefined?undefined:'application/json',signal);
  return res.json();
 }
 const transferPath=(session:string)=>'/transfers/'+id(session);
 function paging(cursor:string|null){return '?limit=100'+(cursor?'&cursor='+encodeURIComponent(id(cursor)):'');}
 return {
  owner,
  async sellerProfile(signal?:AbortSignal){
   const result=record(await jsonRequest('/seller','GET',undefined,signal));
   return result.profile===null ? null : readProfile(result.profile);
  },
  async saveSellerProfile(input:SellerInput,signal?:AbortSignal){
   const result=record(await jsonRequest('/seller','POST',input,signal));
   return readProfile(result.profile);
  },
  async checkPublicationAccess(signal?:AbortSignal){
   // Only on an explicit first submission. Read one page entry without
   // replacing the user's cached list or creating a transfer.
   page(await jsonRequest('/publications?limit=1','GET',undefined,signal),v=>publication(v,owner));
  },
  async publications(cursor:string|null=null,signal?:AbortSignal){return page(await jsonRequest('/publications'+paging(cursor),'GET',undefined,signal),v=>publication(v,owner));},
  async owned(cursor:string|null=null,signal?:AbortSignal){return page(await jsonRequest('/owned'+paging(cursor),'GET',undefined,signal),v=>owned(v,owner));},
  async beginPublication(publicationId:string|null,input:PublicationInput,signal?:AbortSignal){
   return receipt(await jsonRequest(publicationId===null?'/publications':'/publications/'+id(publicationId)+'/update','POST',input,signal));
  },
  async editMetadata(publicationId:string,generation:number,value:PublicationInput['metadata'],signal?:AbortSignal){
   const r=record(await jsonRequest('/publications/'+id(publicationId),'PATCH',{expectedMetadataGeneration:generation,metadata:value},signal));
   return count(r.metadataGeneration,1);
  },
  async deletePublication(publicationId:string,signal?:AbortSignal){
   const r=record(await jsonRequest('/publications/'+id(publicationId),'DELETE',undefined,signal));if(r.deleted!==true)invalid();
  },
  async changeLibrary(game:OwnedGame,action:LibraryChange,signal?:AbortSignal){
   if(game.accountId!==owner||game.creatorAccountId===owner)invalid();
   const result=record(await jsonRequest('/owned/'+id(game.publicationId)+'/library','POST',{
    action,revision:game.runtime?.revision??0,generation:game.upgrade?.generation??0,confirm:true
   },signal));
   if(result.changed!==true)invalid();
  },
  async beginDownload(publicationId:string,expectedRevision:number,installedRevision:number,requestKey:string,signal?:AbortSignal){
   return receipt(await jsonRequest('/owned/'+id(publicationId)+'/install','POST',{expectedRevision,installedRevision,requestKey},signal));
  },
  /** Explicit cancellation reconciliation: absence is authoritative only
   * after the server has durably fenced the original begin request. */
  async abandonRequest(requestKey:string,signal?:AbortSignal):Promise<{kind:'abandoned'}|{kind:'transfer';transfer:TransferStatusReceipt}>{
   if(!/^[A-Za-z0-9_-]{16,128}$/.test(requestKey))throw new Error('Invalid request identity.');
   const r=record(await jsonRequest('/requests/abandon','POST',{requestKey},signal));
   if(r.kind==='abandoned')return {kind:'abandoned'};
   if(r.kind==='transfer')return {kind:'transfer',transfer:transferStatus(r.transfer)};
   return invalid();
  },
  async transfer(session:string,signal?:AbortSignal){return transferStatus(await jsonRequest(transferPath(session),'GET',undefined,signal));},
  async uploadPart(session:string,part:number,blob:Blob,signal?:AbortSignal){
   if(!Number.isInteger(part)||part<1||part>10000||blob.size<1||blob.size>MARKETPLACE_CHUNK_BYTES)throw new Error('Invalid transfer part.');
   const res=await request(transferPath(session)+'/parts/'+part,'PUT',blob,'application/octet-stream',signal);
   const raw=record(await res.json());return {...receipt(raw),acknowledgedBytes:count(raw.acknowledgedBytes)};
  },
  async completePublication(session:string,signal?:AbortSignal){return receipt(await jsonRequest(transferPath(session)+'/complete','POST',{},signal));},
  async downloadRange(session:string,target:RuntimeFingerprint,start:number,end:number,signal?:AbortSignal):Promise<Blob>{
   if(!isSupportedRuntime(target)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>=target.byteLength||end-start+1>MARKETPLACE_CHUNK_BYTES)throw new Error('Invalid transfer range.');
   const res=await request(transferPath(session)+'/content?start='+start+'&end='+end,'GET',undefined,undefined,signal);
   const expected=end-start+1;
   if(res.status!==206||res.headers.get('Content-Range')!=='bytes '+start+'-'+end+'/'+target.byteLength
    ||res.headers.get('Content-Length')!==String(expected)){await res.body?.cancel().catch(()=>undefined);return invalid();}
   const reader=res.body?.getReader();if(!reader)return invalid();
   const chunks:Uint8Array<ArrayBuffer>[]=[];let size=0;
   try{
    while(true){const {done,value}=await reader.read();if(done)break;
     if(!value||size+value.byteLength>expected)invalid();
     size+=value.byteLength;chunks.push(Uint8Array.from(value));}
   }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
   if(size!==expected)invalid();
   await liveToken(owner);checkAbort(signal);
   return new Blob(chunks,{type:'application/octet-stream'});
  },
  async acknowledgeDownload(session:string,target:RuntimeFingerprint,signal?:AbortSignal){
   return transferStatus(await jsonRequest(transferPath(session)+'/complete','POST',{sha256:target.sha256,byteLength:target.byteLength},signal));
  },
  async cancelTransfer(session:string,signal?:AbortSignal){
   const r=record(await jsonRequest(transferPath(session),'DELETE',undefined,signal));if(r.canceled!==true)invalid();
  },
 };
}
export type MarketplaceApi=ReturnType<typeof createMarketplaceApi>;
