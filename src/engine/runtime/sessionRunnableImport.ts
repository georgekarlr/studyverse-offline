import {MAX_RUNNABLE_APP_BYTES} from '../runnableAppBuilder';
import {MAX_SESSION_DOCUMENT_BYTES,SESSION_DOCUMENT_PREFIX} from './sessionSandboxDocument';
import {isSessionFrameworkSupported} from './sessionFrameworkPolicy';
import {validateSessionSupportedTypes} from './sessionAuthoring';
import {detectCrossCategoryRunnableMismatch} from './runnableCrossCategoryGuard';
import {parseSessionRequirements} from './sessionCompatibility';
import {SESSION_RUNNABLE_FORMAT,SESSION_RUNNABLE_VERSION,SESSION_RUNNABLE_V2_VERSION,SESSION_MANIFEST_TAG,SESSION_CONFIG_TAG,instantiateSessionGuest,type SessionRunnableManifest} from './sessionRunnableContract';

export interface ParsedSessionRunnable{
  readonly manifest:Readonly<SessionRunnableManifest>;
  readonly guestDocument:string;
}
function record(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==='object'&&!Array.isArray(value);
}
function exact(value:unknown,keys:readonly string[]):value is Record<string,unknown>{
  return record(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
}
function readBlock(raw:string,tag:string):unknown{
  const start=raw.indexOf(tag);
  if(start<0||raw.indexOf(tag,start+tag.length)!==-1)throw Error('Missing or duplicate session runnable metadata block.');
  const end=raw.indexOf('</script>',start+tag.length);
  if(end<0)throw Error('Incomplete session runnable metadata block.');
  try{return JSON.parse(raw.slice(start+tag.length,end));}catch{throw Error('Invalid session runnable JSON.');}
}
function parseManifest(value:unknown):SessionRunnableManifest{
  const baseKeys=['format','version','game_type','name','bundle_name','description','framework','supported_types','built_at'];
  const v2Keys=['format','version','game_type','name','bundle_name','description','framework','supported_types','session_requirements','built_at'];
  const isV1=record(value)&&value.version===SESSION_RUNNABLE_VERSION&&exact(value,baseKeys);
  const isV2=record(value)&&value.version===SESSION_RUNNABLE_V2_VERSION&&exact(value,v2Keys);
  if((!isV1&&!isV2)||
    value.format!==SESSION_RUNNABLE_FORMAT||value.game_type!=='study_session'||
    typeof value.name!=='string'||!value.name.trim()||value.name.length>256||
    !(value.bundle_name===null||typeof value.bundle_name==='string'&&value.bundle_name.length<=256)||
    typeof value.description!=='string'||value.description.length>16384||
    !isSessionFrameworkSupported(value.framework)||typeof value.built_at!=='string'||!Number.isFinite(Date.parse(value.built_at)))throw Error('Invalid or unsupported session runnable manifest.');
  const manifest:SessionRunnableManifest={format:SESSION_RUNNABLE_FORMAT,version:isV2?SESSION_RUNNABLE_V2_VERSION:SESSION_RUNNABLE_VERSION,game_type:'study_session',name:value.name,bundle_name:value.bundle_name,description:value.description,framework:value.framework,supported_types:validateSessionSupportedTypes(value.supported_types),built_at:value.built_at};
  if(isV2){
    const req=parseSessionRequirements(value.session_requirements);
    if(!req)throw Error('Version 2 session runnable manifest must include valid session_requirements.');
    manifest.session_requirements=req;
  }
  return manifest;
}
/** Parse as text only. The outer HTML, executable host, and sample queue are
 * never returned or mounted by the in-app runtime. The guest is untrusted;
 * the caller must use the opaque sandbox and a fresh trusted controller. */
export function parseSessionRunnableApp(raw:string):ParsedSessionRunnable{
  if(typeof raw!=='string'||!raw.trim()||raw.length>MAX_RUNNABLE_APP_BYTES||new TextEncoder().encode(raw).byteLength>MAX_RUNNABLE_APP_BYTES)throw Error('Session runnable is empty or exceeds the 10 MiB limit.');
  const crossCategoryError=detectCrossCategoryRunnableMismatch(raw,'study_session');
  if(crossCategoryError)throw Error(crossCategoryError);
  const manifest=parseManifest(readBlock(raw,SESSION_MANIFEST_TAG));
  const config=readBlock(raw,SESSION_CONFIG_TAG);
  if(!exact(config,['manifest','guestDocument','queue'])||JSON.stringify(parseManifest(config.manifest))!==JSON.stringify(manifest)||!Array.isArray(config.queue))throw Error('Session runnable manifest and configuration do not match.');
  const guest=config.guestDocument;
  if(typeof guest!=='string'||guest.length>MAX_SESSION_DOCUMENT_BYTES||new TextEncoder().encode(guest).byteLength>MAX_SESSION_DOCUMENT_BYTES||
    !guest.startsWith(SESSION_DOCUMENT_PREFIX)||!guest.endsWith('</script></body></html>'))throw Error('Invalid or oversized isolated session guest document.');
  // Check the token slot now; every launch replaces it with a fresh token.
  instantiateSessionGuest(guest,'session-import-validation');
  const frozenRequirements=manifest.session_requirements?Object.freeze({...manifest.session_requirements,allowedEncounterModes:Object.freeze([...manifest.session_requirements.allowedEncounterModes]) as SessionRunnableManifest['session_requirements'] extends infer R?R extends {allowedEncounterModes:infer A}?A:never:never}):undefined;
  return Object.freeze({manifest:Object.freeze({...manifest,supported_types:Object.freeze([...manifest.supported_types]) as unknown as SessionRunnableManifest['supported_types'],...(frozenRequirements?{session_requirements:frozenRequirements}:{})}),guestDocument:guest});
}


/** Size and fatal UTF-8 checks occur before the caller may persist anything. */
export async function readSessionRunnableFile(file:Pick<File,'size'|'arrayBuffer'>):Promise<string>{
  if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>MAX_RUNNABLE_APP_BYTES)throw Error('Session runnable must be nonempty UTF-8 HTML no larger than 10 MiB.');
  const bytes=await file.arrayBuffer();
  if(bytes.byteLength!==file.size)throw Error('File changed during read.');
  let raw:string;
  try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('Session runnable is not valid UTF-8.');}
  parseSessionRunnableApp(raw);
  return raw;
}
