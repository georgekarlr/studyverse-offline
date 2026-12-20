import {sha256} from '@noble/hashes/sha256';
import {sha256Blob} from './preparedRuntime';
import {isActiveStudyItemType,type StudyItemType,type SessionRequirements} from '../types/study';
import {canonicalizeAssetPath,getUniversalAssetFormatSpec,validateUniversalAssetAsync,UNIVERSAL_ASSET_MAX_TEXT_BYTES,UNIVERSAL_ASSET_MAX_SVG_BYTES} from '../engine/runtime/assets/assetFormatRegistry';
import type {AssetByteSource,AssetDescriptorEntry} from '../engine/runtime/assets/scopedAssetBroker';
import {requiresPackagedWasm,hasUniversalGuestPolicy} from './binaryGuestCapabilities';
import {instantiateSessionGuest} from '../engine/runtime/sessionRunnableContract';
import {instantiateAdventureGuest} from '../engine/runtime/adventureRunnableContract';
import {instantiateIndependentGuest} from '../engine/runtime/independentRunnableContract';
import {validateStandardGuest} from './standardPackageGuest';
import {parseSessionRequirements} from '../engine/runtime/sessionCompatibility';
import {BINARY_WIRE_LIMITS,createBinaryWorkBudget,parseBudgetedJson,prechargePackage,createLocalPackageInspector} from './binaryPackagePolicy';

export const RUNNABLE_PACKAGE_MAGIC='SVRUN001';
import {RUNNABLE_PACKAGE_MAX_BYTES} from './runtimeLimits';
export {RUNNABLE_PACKAGE_MAX_BYTES} from './runtimeLimits';
const {header:MAX_HEADER,guest:MAX_GUEST,count:MAX_ASSETS,asset:MAX_ASSET_BYTES,totalAssets:MAX_TOTAL_ASSETS,slice:MAX_READ_RANGE}=BINARY_WIRE_LIMITS;
// Marketplace wire limits are stricter than the ordinary local OBJ budget.
// Keep these checks scoped to distributable binary-v1 artifacts.
const SOURCE_MAP_DIRECTIVE=/(?:\/\/[#@]|\/\*[#@]|<!--[#@])\s*sourceMappingURL\s*=/i;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
type Category='standard_study'|'study_session'|'study_adventure'|'independent';
export interface PackageMetadata {
 readonly category:Category;readonly framework:'vanilla';readonly supportedTypes:readonly StudyItemType[];
 readonly name:string;readonly bundleName:string|null;readonly description:string;readonly stateVersion:number;
 readonly sessionRequirements?:SessionRequirements;
}
export interface PackageAsset extends AssetDescriptorEntry {readonly digest:string;readonly byteLength:number}
interface PackageHeader {readonly format:'studyverse-runnable-package';readonly version:1;readonly metadata:PackageMetadata;
 readonly guest:{readonly byteLength:number;readonly sha256:string};readonly assets:readonly PackageAsset[]}
function fail():never{throw new Error('Invalid or unsupported runnable asset package.');}
function object(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))return fail();
 return value as Record<string,unknown>;
}
function keys(value:Record<string,unknown>,required:readonly string[],optional:readonly string[]=[]){
 if(required.some(k=>!Object.prototype.hasOwnProperty.call(value,k))||Object.keys(value).some(k=>!required.includes(k)&&!optional.includes(k)))fail();
}
function size(value:unknown,max:number):number{
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1||value>max)return fail();return value;
}
function boundedString(value:unknown,max:number,empty=false):string{
 if(typeof value!=='string'||(!empty&&!value.trim())||value.length>max||value.includes('\u0000'))return fail();return value;
}
function hex(value:unknown):string{
 if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))return fail();return value;
}
function metadata(value:unknown):PackageMetadata{
 const m=object(value);keys(m,['category','framework','supportedTypes','name','bundleName','description','stateVersion'],['sessionRequirements']);
 if(m.category!=='standard_study'&&m.category!=='study_session'&&m.category!=='study_adventure'&&m.category!=='independent')return fail();
 if(m.framework!=='vanilla'||!Array.isArray(m.supportedTypes)||!m.supportedTypes.every(isActiveStudyItemType)||new Set(m.supportedTypes).size!==m.supportedTypes.length)return fail();
 if(m.category==='independent'?m.supportedTypes.length!==0:m.category==='standard_study'?m.supportedTypes.length!==1:m.supportedTypes.length<1)return fail();
 if(m.sessionRequirements!==undefined&&(m.category!=='study_session'||m.sessionRequirements===null))return fail();
 return {category:m.category,framework:'vanilla',supportedTypes:[...m.supportedTypes] as StudyItemType[],
  name:boundedString(m.name,120),bundleName:m.bundleName===null?null:boundedString(m.bundleName,120,true),
  description:boundedString(m.description,12000,true),stateVersion:size(m.stateVersion,1000000000),
  ...(m.sessionRequirements===undefined?{}:{sessionRequirements:parseSessionRequirements(m.sessionRequirements)})};
}
function asset(value:unknown):PackageAsset{
 const a=object(value);keys(a,['path','mimeType','byteLength','digest'],['width','height']);
 const path=boundedString(a.path,240);
 if(canonicalizeAssetPath(path)!==path||/(?:^|\/)(?:package\.json|tsconfig\.json|\.git[^\/]*|\.env[^\/]*)(?:\/|$)/i.test(path))return fail();
 const spec=getUniversalAssetFormatSpec(path);
 if(a.mimeType!==spec.mimeType||typeof a.digest!=='string'||!/^sha256:[a-f0-9]{64}$/.test(a.digest))return fail();
 const byteLimit=spec.extension==='svg'?UNIVERSAL_ASSET_MAX_SVG_BYTES:spec.isText?UNIVERSAL_ASSET_MAX_TEXT_BYTES:MAX_ASSET_BYTES;
 return {path,mimeType:spec.mimeType,byteLength:size(a.byteLength,byteLimit),digest:a.digest,
  ...(a.width===undefined?{}:{width:size(a.width,BINARY_WIRE_LIMITS.imageAxis)}),...(a.height===undefined?{}:{height:size(a.height,BINARY_WIRE_LIMITS.imageAxis)})};
}
function header(value:unknown):PackageHeader{
 const h=object(value);keys(h,['format','version','metadata','guest','assets']);
 if(h.format!=='studyverse-runnable-package'||h.version!==1||!Array.isArray(h.assets)||h.assets.length>MAX_ASSETS)return fail();
 const m=metadata(h.metadata),g=object(h.guest);keys(g,['byteLength','sha256']);
 const assets=h.assets.map(asset);
 if(new Set(assets.map(a=>a.path.toLowerCase())).size!==assets.length||assets.reduce((n,a)=>n+a.byteLength,0)>MAX_TOTAL_ASSETS)return fail();
 return {format:'studyverse-runnable-package',version:1,metadata:m,guest:{byteLength:size(g.byteLength,MAX_GUEST),sha256:hex(g.sha256)},assets};
}
function validateWireText(text:string):void{
 if(text.includes('\u0000')||SOURCE_MAP_DIRECTIVE.test(text))fail();
}
function validateGuest(guest:string,category:Category,requiresWasm:boolean):void{
 validateWireText(guest);
 if(category==='standard_study'){validateStandardGuest(guest,requiresWasm);return;}
 if(!hasUniversalGuestPolicy(guest,requiresWasm)||!guest.endsWith('</script></body></html>'))fail();
 // Existing token substitution contracts require a unique, category-specific slot.
 const instantiate=category==='study_session'?instantiateSessionGuest:category==='study_adventure'?instantiateAdventureGuest:instantiateIndependentGuest;
 instantiate(guest,'validation-token');
}
function abort(signal?:AbortSignal){if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');}
export interface OpenedRunnablePackage {
 readonly metadata:PackageMetadata;readonly guestDocument:string;readonly assetSource:AssetByteSource;
}
// Decode and validate one asset at a time. Hash the exact bytes being
// inspected. Yield between large batches so cancellation and painting can run.
function digestHex(bytes:Uint8Array):string{
 return Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
}
async function assetDigest(bytes:Uint8Array,signal?:AbortSignal):Promise<string>{
 abort(signal);
 if(bytes.byteLength<=8*MAX_READ_RANGE && bytes.buffer instanceof ArrayBuffer && globalThis.crypto?.subtle){
  const digest=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength));
  abort(signal);
  return digestHex(new Uint8Array(digest));
 }
 const hash=sha256.create();
 for(let i=0;i<bytes.length;i+=MAX_READ_RANGE){
  if(i&&i%(4*MAX_READ_RANGE)===0)await new Promise<void>(resolve=>setTimeout(resolve,0));
  abort(signal);
  hash.update(bytes.subarray(i,i+MAX_READ_RANGE));
 }
 return digestHex(hash.digest());
}
/** Not a ZIP/project archive. Exact layout: 8-byte magic, uint32 LE header
 * length, UTF-8 manifest, compiled guest, then contiguous raw asset bytes.
 * No extraction, compressed entries, arbitrary trailing data or source records.
 * Full integrity/asset validation happens before a source is returned.
 */
interface VerifiedPackage {metadata:PackageMetadata;guestDocument:string;ranges:Map<string,{descriptor:PackageAsset;start:number}>}
async function inspectPackage(bytes:Blob,signal?:AbortSignal):Promise<VerifiedPackage>{
 abort(signal);
 if(bytes.size<13||bytes.size>RUNNABLE_PACKAGE_MAX_BYTES)return fail();
 const fixed=await bytes.slice(0,12).arrayBuffer();
 if(decoder.decode(fixed.slice(0,8))!==RUNNABLE_PACKAGE_MAGIC)return fail();
 const length=size(new DataView(fixed).getUint32(8,true),MAX_HEADER);
 if(12+length>=bytes.size)return fail();
 const budget=createBinaryWorkBudget();
 const h=header(parseBudgetedJson(decoder.decode(await bytes.slice(12,12+length).arrayBuffer()),budget));
 prechargePackage(h.guest.byteLength,h.assets,budget);
 if(requiresPackagedWasm(h.assets) && (typeof WebAssembly!=='object'||typeof WebAssembly.compile!=='function'))
  throw Error('This game requires WebAssembly. Use a compatible browser before installing.');
 const policy=createLocalPackageInspector(h.assets,h.metadata.category==='study_session',budget);
 const guestStart=12+length,guestEnd=guestStart+h.guest.byteLength;
 if(guestEnd+h.assets.reduce((n,a)=>n+a.byteLength,0)!==bytes.size)return fail();
 const guestBytes=bytes.slice(guestStart,guestEnd);
 const guestRaw=new Uint8Array(await guestBytes.arrayBuffer());
 if(await assetDigest(guestRaw,signal)!==h.guest.sha256)return fail();
 const guestDocument=decoder.decode(guestRaw);
 validateGuest(guestDocument,h.metadata.category,requiresPackagedWasm(h.assets));
 let offset=guestEnd;
 const ranges=new Map<string,{descriptor:PackageAsset;start:number}>();
 const refs=new Set<string>();
 for(const d of h.assets){
  abort(signal);
  const part=bytes.slice(offset,offset+d.byteLength);
  // Raw binary buffers have no decoder or reference graph. Media here has
  // prefix-only signature checks. Hash every byte, including the unread tail.
  const spec=getUniversalAssetFormatSpec(d.path);
  if(part.size>8*MAX_READ_RANGE && (spec.extension==='bin'||spec.category==='audio')){
   if(await sha256Blob(part,signal)!==d.digest.slice(7))return fail();
   const prefix=new Uint8Array(await part.slice(0,MAX_READ_RANGE).arrayBuffer());
   await policy.inspectPrefix(d,prefix,signal);
   const checked=await validateUniversalAssetAsync(d.path,prefix);
   if(checked.mimeType!==d.mimeType||checked.referencedPaths.length)return fail();
   ranges.set(d.path,{descriptor:Object.freeze(d),start:offset});offset+=d.byteLength;
   continue;
  }
  const raw=new Uint8Array(await part.arrayBuffer());
  if(await assetDigest(raw,signal)!==d.digest.slice(7))return fail();
  await policy.inspect(d,raw,signal);
  // Supply the already verified digest so the existing decoder can use its
  // bounded validation cache. The decoder independently checks digest identity.
  const checked=await validateUniversalAssetAsync(d.path,raw,{strictSessionGlb:h.metadata.category==='study_session',sha256:d.digest.slice(7)});
  if(checked.mimeType!==d.mimeType||checked.byteLength!==d.byteLength||checked.width!==d.width||checked.height!==d.height||
     (checked.bytes!==raw && await assetDigest(checked.bytes,signal)!==d.digest.slice(7)))return fail();
  for(const ref of checked.referencedPaths)refs.add(ref);
  ranges.set(d.path,{descriptor:Object.freeze(d),start:offset});offset+=d.byteLength;
 }
 policy.finish();
 if([...refs].some(ref=>!ranges.has(ref)))return fail();
 abort(signal);
 return {metadata:h.metadata,guestDocument,ranges};
}
function bindVerifiedPackage(bytes:Blob,revision:string,verified:VerifiedPackage,signal?:AbortSignal):OpenedRunnablePackage{
 abort(signal);
 const {ranges,guestDocument}=verified;
 const descriptors=Object.freeze([...ranges.values()].map(r=>r.descriptor));
 function lookup(path:string){const entry=ranges.get(path);if(!entry)throw new Error('Asset unavailable in installed runtime.');return entry;}
 const assetSource:AssetByteSource=Object.freeze({
  revision,supportsRanges:true,list:()=>descriptors,getDescriptor:(path:string)=>ranges.get(path)?.descriptor??null,
  async readBytes(path:string,readSignal?:AbortSignal){
   abort(readSignal);const r=lookup(path);const result=new Uint8Array(await bytes.slice(r.start,r.start+r.descriptor.byteLength).arrayBuffer());abort(readSignal);return result;
  },
  async readRange(path:string,start:number,count:number,readSignal?:AbortSignal){
   abort(readSignal);const r=lookup(path);size(count,MAX_READ_RANGE);
   if(!Number.isSafeInteger(start)||start<0||start>r.descriptor.byteLength-count)return fail();
   const result=new Uint8Array(await bytes.slice(r.start+start,r.start+start+count).arrayBuffer());abort(readSignal);return result;
  }
 });
 abort(signal);
 // Do not expose the private cached metadata or mutable range map.
 return {metadata:structuredClone(verified.metadata),guestDocument,assetSource};
}
/** Installed/downloaded runtimes always receive fresh package inspection. */
export async function openRunnablePackage(bytes:Blob,revision:string,signal?:AbortSignal):Promise<OpenedRunnablePackage>{
 return bindVerifiedPackage(bytes,revision,await inspectPackage(bytes,signal),signal);
}
// Keep at most one successful preparation snapshot, weakly keyed by the
// exact native immutable Blob. Never cache a digest claim, failure, promise,
// account/entitlement decision or externally returned asset source.
let preparedCache=new WeakMap<Blob,VerifiedPackage>();
export async function openPreparedRunnablePackage(bytes:Blob,revision:string,signal?:AbortSignal):Promise<OpenedRunnablePackage>{
 abort(signal);
 if(Object.getPrototypeOf(bytes)!==Blob.prototype||Object.getOwnPropertyNames(bytes).length!==0)
  return openRunnablePackage(bytes,revision,signal);
 let verified=preparedCache.get(bytes);
 if(!verified){
  verified=await inspectPackage(bytes,signal);
  abort(signal);
  preparedCache=new WeakMap([[bytes,verified]]);
 }
 return bindVerifiedPackage(bytes,revision,verified,signal);
}
/** Build from compiler output plus revision-pinned assets, never from
 * arbitrary user-provided project ZIPs. Asset reads are sequential. */
export async function buildRunnablePackage(input:PackageMetadata,guestDocument:string,source:AssetByteSource,signal?:AbortSignal):Promise<Blob>{
 const m=metadata(input);
 const guest=new Blob([guestDocument]);size(guest.size,MAX_GUEST);
 const descriptors=source.list().map(d=>asset({path:d.path,mimeType:d.mimeType,byteLength:d.byteLength,digest:d.digest,
  ...(d.width===undefined?{}:{width:d.width}),...(d.height===undefined?{}:{height:d.height})}));
 validateGuest(guestDocument,m.category,requiresPackagedWasm(descriptors));
 const h=header({format:'studyverse-runnable-package',version:1,metadata:m,guest:{byteLength:guest.size,sha256:await sha256Blob(guest)},assets:descriptors});
 const encoded=encoder.encode(JSON.stringify(h));size(encoded.byteLength,MAX_HEADER);
 // Early manifest-only rejection before reading/copying any asset payload.
 // The actual opened package uses a fresh ledger, not a double charge.
 const preflight=createBinaryWorkBudget();
 parseBudgetedJson(decoder.decode(encoded),preflight);
 prechargePackage(h.guest.byteLength,h.assets,preflight);
 const fixed=new Uint8Array(12);fixed.set(encoder.encode(RUNNABLE_PACKAGE_MAGIC));new DataView(fixed.buffer).setUint32(8,encoded.byteLength,true);
 const parts:BlobPart[]=[fixed,encoded,guest];
 for(const d of h.assets){
  abort(signal);
  // A pinned source may support ranged reads without loading an entire model.
  const pieces:Blob[]=[];
  const hash=sha256.create();
  const ranged=source.supportsRanges&&source.readRange;
  const full=ranged?undefined:await source.readBytes(d.path,signal);
  if(full&&full.byteLength!==d.byteLength)return fail();
  for(let start=0;start<d.byteLength;start+=MAX_READ_RANGE){
   if(start&&start%(4*MAX_READ_RANGE)===0)await new Promise<void>(resolve=>setTimeout(resolve,0));
   abort(signal);
   const count=Math.min(MAX_READ_RANGE,d.byteLength-start);
   const chunk=full?full.subarray(start,start+count):await source.readRange!(d.path,start,count,signal);
   abort(signal);
   if(chunk.byteLength!==count)return fail();
   // Snapshot before requesting the next range. A provider may reuse its buffer.
   const view=chunk.buffer instanceof ArrayBuffer
    ?new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength):Uint8Array.from(chunk);
   hash.update(view);
   pieces.push(new Blob([view]));
  }
  const blob=new Blob(pieces);
  if(blob.size!==d.byteLength||digestHex(hash.digest())!==d.digest.slice(7))return fail();
  parts.push(blob);
 }
 const result=new Blob(parts,{type:'application/octet-stream'});
 await openPreparedRunnablePackage(result,'preparation',signal);
 return result;
}
