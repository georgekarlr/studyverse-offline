import {fitsRunnableAppBudget, MAX_RUNNABLE_APP_BYTES} from '../runnableAppBuilder';
import {isStandaloneGuestDocument} from './universal/sandboxBootstrap';
import {isSessionFrameworkSupported} from './sessionFrameworkPolicy';
import {validateSessionSupportedTypes} from './sessionAuthoring';
import {detectCrossCategoryRunnableMismatch} from './runnableCrossCategoryGuard';
import {parseSessionRequirements} from './sessionCompatibility';
import {validateAssetPath} from './assetPreflight';
import {decodeAssetBackupEntries,type AssetBackupEntry} from './assetBackupEntries';
import {inspectSessionAssetBytes,SESSION_ASSET_LIMITS} from './sessionAssetInspection.js';
import {inspectStaticPng,decodeStaticPng} from './staticPngDecode.js';
import {decodeSessionGlb} from './sessionGlbDecode.js';
import {
  SESSION_RUNNABLE_FORMAT,
  SESSION_RUNNABLE_VERSION,
  SESSION_RUNNABLE_V2_VERSION,
  SESSION_RUNNABLE_V3_VERSION,
  SESSION_MANIFEST_TAG,
  SESSION_CONFIG_TAG,
  instantiateSessionGuest,
  type SessionRunnableManifest,
} from './sessionRunnableContract';

export interface ParsedSessionRunnable{
  readonly manifest:Readonly<SessionRunnableManifest>;
  readonly guestDocument:string;
  readonly assets?:readonly AssetBackupEntry[];
}
const ENTRY_KEYS=['path','mediaType','byteLength','sha256','dataBase64'] as const;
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
  const reqKeys=['format','version','game_type','name','bundle_name','description','framework','supported_types','session_requirements','built_at'];
  const isV1=record(value)&&value.version===SESSION_RUNNABLE_VERSION&&exact(value,baseKeys);
  const isV2=record(value)&&value.version===SESSION_RUNNABLE_V2_VERSION&&exact(value,reqKeys);
  const isV3=record(value)&&value.version===SESSION_RUNNABLE_V3_VERSION&&(exact(value,baseKeys)||exact(value,reqKeys));
  if((!isV1&&!isV2&&!isV3)||
    value.format!==SESSION_RUNNABLE_FORMAT||value.game_type!=='study_session'||
    typeof value.name!=='string'||!value.name.trim()||value.name.length>256||
    !(value.bundle_name===null||typeof value.bundle_name==='string'&&value.bundle_name.length<=256)||
    typeof value.description!=='string'||value.description.length>16384||
    !isSessionFrameworkSupported(value.framework)||(isV3&&value.framework!=='vanilla')||
    typeof value.built_at!=='string'||!Number.isFinite(Date.parse(value.built_at)))throw Error('Invalid or unsupported session runnable manifest.');
  const manifest:SessionRunnableManifest={
    format:SESSION_RUNNABLE_FORMAT,
    version:isV3?SESSION_RUNNABLE_V3_VERSION:isV2?SESSION_RUNNABLE_V2_VERSION:SESSION_RUNNABLE_VERSION,
    game_type:'study_session',
    name:value.name,
    bundle_name:value.bundle_name,
    description:value.description,
    framework:value.framework,
    supported_types:validateSessionSupportedTypes(value.supported_types),
    built_at:value.built_at,
  };
  if(isV2||(isV3&&Object.hasOwn(value,'session_requirements'))){
    const req=parseSessionRequirements(value.session_requirements);
    if(!req)throw Error('Session runnable manifest has invalid session_requirements.');
    manifest.session_requirements=req;
  }
  return manifest;
}
function parseRunnableAssetsSync(raw:unknown):readonly AssetBackupEntry[]{
  const limits=SESSION_ASSET_LIMITS;
  if(!Array.isArray(raw)||!raw.length||raw.length>limits.assets.maxFiles)throw Error('Version 3 session runnable requires 1 to 4 valid binary assets.');
  const seen=new Set<string>();
  let totalBytes=0,encoded=0,pixels=0,scalars=0,triangles=0;
  const parsed:AssetBackupEntry[]=[];
  for(const item of raw){
    if(!exact(item,ENTRY_KEYS))throw Error('Invalid session runnable asset entry.');
    const path=typeof item.path==='string'?validateAssetPath(item.path):'';
    if(!path||path!==item.path)throw Error('Invalid session runnable asset path.');
    const key=path.toLowerCase();
    if(seen.has(key))throw Error('Duplicate session runnable asset path.');
    seen.add(key);
    const mediaType=item.mediaType;
    if(mediaType!=='image/png'&&mediaType!=='model/gltf-binary')throw Error('Only static PNG and self-contained GLB assets are supported in session runnables.');
    const byteLength=item.byteLength;
    if(typeof byteLength!=='number'||!Number.isSafeInteger(byteLength)||byteLength<=0||byteLength>limits.assets.maxFileBytes||byteLength>limits.assets.maxTotalBytes-totalBytes)throw Error('Session runnable asset byte budget exceeded.');
    totalBytes+=byteLength;
    const sha256=item.sha256;
    if(typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))throw Error('Invalid session runnable asset digest.');
    const dataBase64=item.dataBase64;
    const padding=(3-(byteLength%3))%3;
    if(typeof dataBase64!=='string'||dataBase64.length!==4*Math.ceil(byteLength/3)||encoded>limits.maxEncodedBytes-dataBase64.length||!/^[A-Za-z0-9+/]*={0,2}$/.test(dataBase64)||(dataBase64.length-dataBase64.replace(/=+$/,'').length)!==padding){
      throw Error('Invalid session runnable asset encoding.');
    }
    encoded+=dataBase64.length;
    let bytes:Uint8Array;
    try{bytes=Uint8Array.fromBase64(dataBase64, {lastChunkHandling: 'strict'});}catch{throw Error('Invalid session runnable asset base64.');}
    if(bytes.byteLength!==byteLength)throw Error('Session runnable asset byte length mismatch.');
    if(mediaType==='image/png'){
      const size=inspectStaticPng(bytes);
      if(size.width>limits.maxDimension||size.height>limits.maxDimension||size.width>Math.floor((limits.maxTotalPixels-pixels)/size.height))throw Error('PNG decoded pixel budget exceeded.');
      pixels+=size.width*size.height;
    }else{
      const model=decodeSessionGlb(bytes);
      scalars+=model.decodedScalars;triangles+=model.sceneTriangles;
      if(scalars>limits.maxModelScalars||triangles>limits.maxTriangles)throw Error('Aggregate model budget exceeded.');
    }
    parsed.push(Object.freeze({path,mediaType,byteLength,sha256,dataBase64}));
  }
  return Object.freeze(parsed);
}
export async function verifyParsedSessionRunnableAssets(assets:readonly AssetBackupEntry[],decoder:typeof decodeStaticPng=decodeStaticPng):Promise<void>{
  const prepared=await decodeAssetBackupEntries(assets,[],SESSION_ASSET_LIMITS.assets);
  await inspectSessionAssetBytes(prepared,decoder);
}
/** Parse as text only. The outer HTML, executable host, and sample queue are
 * never returned or mounted by the in-app runtime. The guest is untrusted;
 * the caller must use the opaque sandbox and a fresh trusted controller. */
export function parseSessionRunnableApp(raw:string):ParsedSessionRunnable{
  return parseSessionDocument(raw,parseRunnableAssetsSync);
}

// A local export already verified its immutable entries. Check the serialized
// result field by field. Imported documents always use the full parser above.
export function assertSessionRunnableExport(raw:string,verified?:readonly AssetBackupEntry[]):void{
  const parsed=parseSessionDocument(raw,items=>{
    if(!verified?.length || !Array.isArray(items) || items.length!==verified.length ||
       items.some((item,i)=>!exact(item,ENTRY_KEYS) || ENTRY_KEYS.some(key=>item[key]!==verified[i][key]))) {
      throw Error('Session assets changed during export.');
    }
    return verified;
  });
  if(verified?.length && !parsed.assets)throw Error('Session assets missing from export.');
}

function parseSessionDocument(raw:string,readAssets:typeof parseRunnableAssetsSync):ParsedSessionRunnable{
  if(typeof raw!=='string'||!raw.trim()||!fitsRunnableAppBudget(raw))throw Error('Session runnable is empty or exceeds the 14 MiB HTML limit.');
  const crossCategoryError=detectCrossCategoryRunnableMismatch(raw,'study_session');
  if(crossCategoryError)throw Error(crossCategoryError);
  const manifest=parseManifest(readBlock(raw,SESSION_MANIFEST_TAG));
  const config=readBlock(raw,SESSION_CONFIG_TAG);
  const isV3=manifest.version===SESSION_RUNNABLE_V3_VERSION;
  const expectedKeys=isV3?['manifest','guestDocument','queue','assets']:['manifest','guestDocument','queue'];
  if(!exact(config,expectedKeys)||JSON.stringify(parseManifest(config.manifest))!==JSON.stringify(manifest)||!Array.isArray(config.queue))throw Error('Session runnable manifest and configuration do not match.');
  const assets=isV3?readAssets(config.assets):undefined;
  const guest=config.guestDocument;
  if (!isStandaloneGuestDocument(guest))throw Error('Invalid or oversized isolated session guest document.');
  // Check the token slot now; every launch replaces it with a fresh token.
  instantiateSessionGuest(guest,'session-import-validation');
  const frozenRequirements=manifest.session_requirements?Object.freeze({...manifest.session_requirements,allowedEncounterModes:Object.freeze([...manifest.session_requirements.allowedEncounterModes]) as SessionRunnableManifest['session_requirements'] extends infer R?R extends {allowedEncounterModes:infer A}?A:never:never}):undefined;
  const frozenManifest=Object.freeze({...manifest,supported_types:Object.freeze([...manifest.supported_types]) as unknown as SessionRunnableManifest['supported_types'],...(frozenRequirements?{session_requirements:frozenRequirements}:{})});
  return Object.freeze(assets?{manifest:frozenManifest,guestDocument:guest,assets}:{manifest:frozenManifest,guestDocument:guest});
}


/** Size, UTF-8, digest, PNG decode and GLB decode checks occur before persisting. */
export async function readSessionRunnableFile(file:Pick<File,'size'|'arrayBuffer'>,decoder:typeof decodeStaticPng=decodeStaticPng):Promise<string>{
  if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>MAX_RUNNABLE_APP_BYTES)throw Error('Session runnable must be nonempty UTF-8 HTML no larger than 14 MiB.');
  const bytes=await file.arrayBuffer();
  if(bytes.byteLength!==file.size)throw Error('File changed during read.');
  let raw:string;
  try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('Session runnable is not valid UTF-8.');}
  const parsed=parseSessionRunnableApp(raw);
  if(parsed.assets?.length)await verifyParsedSessionRunnableAssets(parsed.assets,decoder);
  return raw;
}
