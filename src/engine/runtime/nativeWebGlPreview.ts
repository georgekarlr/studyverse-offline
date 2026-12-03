import type { GameModuleRecord } from '../../types/study';
import { normalizeProjectFiles } from '../multiFileBundler';
import { encodeAssetBackupEntries,type AssetBackupEntry } from './assetBackupEntries';
import { assertAssetBudget, type AssetBudget, type PreparedCandidateAsset } from './assetPreflight';

// Native WebGL texture delivery. Initial texture support is PNG
// only; no GLB loader, remote URLs, external engines or storage bridge.
export interface NativeWebGlPreviewLimits {
  readonly assets: AssetBudget;
  readonly maxDimension: number;
  readonly maxTotalPixels: number;
  readonly maxDocumentBytes: number;
}
export interface NativeWebGlPreviewAssets {
  readonly moduleId: string;
  readonly sourceIdentity: string;
  readonly imageUrls: readonly (readonly [string,string])[];
  readonly maxDocumentBytes: number;
}
const verified = new WeakSet<NativeWebGlPreviewAssets>();
const practiceVerified = new WeakSet<NativeWebGlPreviewAssets>();

function sourceProject(module:GameModuleRecord) {
  if(module.game_type!=='standard_study'||module.is_builtin||module.id==='standard'||
    module.framework!=='vanilla'||module.is_compiled_app||module.compiled_html!==undefined||
    module.portable_package!==undefined) throw new Error('Native WebGL preview requires an editable Vanilla Standard project.');
  const project=normalizeProjectFiles(module.framework,module.files,module.entry_file,module.source_code);
  if(!/\.js$/i.test(project.entryFile)) throw new Error('Native WebGL preview requires a JavaScript entry file.');
  return project;
}
function identity(module:GameModuleRecord,project:ReturnType<typeof sourceProject>):string {
  return JSON.stringify([module.id, module.game_type, module.framework,project.entryFile,project.files,module.supported_types]);
}
function checkLimits(limits:NativeWebGlPreviewLimits) {
  assertAssetBudget(limits.assets);
  if(![limits.maxDimension,limits.maxTotalPixels,limits.maxDocumentBytes].every(n=>Number.isSafeInteger(n)&&n>0)) throw new Error('Invalid WebGL preview limits.');
}
function pngSize(bytes:Uint8Array):{width:number;height:number} {
  if(bytes.byteLength<33) throw new Error('Invalid PNG texture header.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const width=view.getUint32(16),height=view.getUint32(20);
  // Bound dimensions before invoking the image decoder. Also reject animated
  // PNGs and truncated chunks; this first path only supports static textures.
  let offset=8,ended=false;
  while(offset+12<=bytes.length){
    const size=view.getUint32(offset);
    if(size>bytes.length-offset-12) throw new Error('Truncated PNG texture.');
    const kind=view.getUint32(offset+4);
    if(kind===0x6163544c||kind===0x6663544c||kind===0x66644154) throw new Error('Animated PNG textures are not supported.');
    offset+=size+12;
    if(kind===0x49454e44){ended=size===0&&offset===bytes.length;break;}
  }
  if(!ended||!width||!height) throw new Error('Invalid PNG texture dimensions or end marker.');
  return {width,height};
}
async function decodeImage(bytes:Uint8Array):Promise<{width:number;height:number}> {
  if(typeof createImageBitmap!=='function') throw new Error('This browser cannot validate PNG textures.');
  const bitmap=await createImageBitmap(new Blob([Uint8Array.from(bytes)],{type:'image/png'}));
  try{return {width:bitmap.width,height:bitmap.height};}finally{bitmap.close();}
}

/**
 * Snapshot the exact selected source tree and assets before awaiting hashes.
 * Validate integrity, static PNG bounds and actual browser decoding. All
 * output is immutable, scoped to that project and usable only for preview.
 * No quota is implied: callers must supply explicit measured/test limits.
 */
export async function prepareNativeWebGlPreviewAssets(
  module:GameModuleRecord,assets:readonly PreparedCandidateAsset[],limits:NativeWebGlPreviewLimits,
  decoder:typeof decodeImage=decodeImage
):Promise<NativeWebGlPreviewAssets> {
  checkLimits(limits);
  const project=sourceProject(module),sourceIdentity=identity(module,project),moduleId=module.id;
  const policy={...limits,assets:{...limits.assets}};
  const entries=await encodeAssetBackupEntries(assets,project.files.map(file=>file.path),policy.assets);
  const imageUrls=await validateNativePngEntries(entries,policy,decoder);
  const bundle=Object.freeze({moduleId,sourceIdentity,imageUrls:Object.freeze(imageUrls),maxDocumentBytes:policy.maxDocumentBytes});
  verified.add(bundle);
  return bundle;
}

/** Call only with entries already checked by the bounded asset codec. */
export async function validateNativePngEntries(entries:readonly AssetBackupEntry[],policy:NativeWebGlPreviewLimits,decoder:typeof decodeImage=decodeImage):Promise<Array<readonly [string,string]>> {
  checkLimits(policy);
  let pixels=0;
  const imageUrls:Array<readonly [string,string]>=[];
  // Validate all dimensions before invoking any decoder. Recompute from the
  // exact validated base64 snapshot, not mutable caller-owned byte buffers.
  const candidates=entries.map(entry=>{
    if(entry.mediaType!=='image/png') throw new Error('Only static PNG textures are supported by this preview.');
    const bytes=Uint8Array.from(atob(entry.dataBase64),char=>char.charCodeAt(0));
    const {width,height}=pngSize(bytes);
    if(width>policy.maxDimension||height>policy.maxDimension||width>Math.floor((policy.maxTotalPixels-pixels)/height)) throw new Error('PNG decoded pixel budget exceeded.');
    pixels+=width*height;
    return {entry,bytes,width,height};
  });
  for(const candidate of candidates) {
    const decoded=await decoder(candidate.bytes);
    if(decoded.width!==candidate.width||decoded.height!==candidate.height) throw new Error('PNG decoded dimensions do not match the header.');
    imageUrls.push(Object.freeze([candidate.entry.path,'data:image/png;base64,'+candidate.entry.dataBase64] as const));
  }
  return imageUrls;
}

/** Host-only preparation of a saved, installed project. */
export async function prepareSavedNativeWebGlAssets(
  module:GameModuleRecord,assets:readonly PreparedCandidateAsset[],limits:NativeWebGlPreviewLimits,
  decoder:typeof decodeImage=decodeImage
):Promise<NativeWebGlPreviewAssets> {
  if(!module.installed||!assets.length)throw Error('Practice requires an installed saved texture project.');
  const bundle=await prepareNativeWebGlPreviewAssets(module,assets,limits,decoder);
  practiceVerified.add(bundle);
  return bundle;
}

export function nativeWebGlAssetScript(module:GameModuleRecord,bundle:NativeWebGlPreviewAssets,purpose:'preview'|'practice'='preview'):string {
  if(purpose==='practice'&&(!module.installed||!practiceVerified.has(bundle)))throw Error('Practice requires a verified saved texture bundle.');
  const project=sourceProject(module);
  if(!verified.has(bundle)||bundle.moduleId!==module.id||bundle.sourceIdentity!==identity(module,project)) throw new Error('The prepared textures belong to a different project revision. Prepare the preview again.');
  // Array entries avoid prototype-key interpretation. Escape all '<' so
  // developer paths containing markup cannot terminate the script element.
  const payload=JSON.stringify(bundle.imageUrls).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  return '<script>(function(){var images=new Map('+payload+');Object.defineProperty(window,"StudyVerseAssets",{configurable:false,writable:false,value:Object.freeze({getImageUrl:function(path){if(typeof path!=="string"||!images.has(path))throw new Error("Unknown local texture.");return images.get(path);}})});})();</script>';
}

export function assertPreviewDocumentSize(html:string,bundle:NativeWebGlPreviewAssets):void {
  if(html.length>bundle.maxDocumentBytes||new TextEncoder().encode(html).byteLength>bundle.maxDocumentBytes) throw new Error('Native WebGL preview document exceeds its UTF-8 byte budget.');
}
