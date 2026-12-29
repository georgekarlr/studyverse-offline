import {inspectStaticPng as pngSize,decodeStaticPng as decodeImage} from './staticPngDecode.js';
import type { GameModuleRecord } from '../../types/study';
import { normalizeProjectFiles } from '../multiFileBundler';
import { encodeAssetBackupEntries,type AssetBackupEntry } from './assetBackupEntries';
import { assertAssetBudget, type AssetBudget, type PreparedCandidateAsset } from './assetPreflight';
import type { AssetDescriptorEntry } from './assets/scopedAssetBroker';

// Standard inline PNGs retain the source and practice checks. Delivery
// uses the same asset runtime as quota-backed projects and sessions.
export interface NativeWebGlPreviewLimits {
  readonly assets: AssetBudget;
  readonly maxDimension: number;
  readonly maxTotalPixels: number;
}
export interface NativeWebGlPreviewAssets {
  readonly moduleId: string;
  readonly sourceIdentity: string;
  readonly inventory?: readonly {mediaType:string;byteLength:number}[];
  readonly entries: readonly AssetBackupEntry[];
  readonly manifest: readonly AssetDescriptorEntry[];
}
const verified = new WeakSet<NativeWebGlPreviewAssets>();
const practiceVerified = new WeakSet<NativeWebGlPreviewAssets>();

function sourceProject(module:GameModuleRecord) {
  if(module.game_type!=='standard_study'||module.is_builtin||module.id==='standard'||
    module.framework!=='vanilla'||module.is_compiled_app||module.compiled_html!==undefined||
    module.portable_package!==undefined) throw new Error('Standard texture preview requires an editable Vanilla Standard project.');
  const project=normalizeProjectFiles(module.framework,module.files,module.entry_file,module.source_code);
  if(!/\.js$/i.test(project.entryFile)) throw new Error('Standard texture preview requires a JavaScript entry file.');
  return project;
}
function identity(module:GameModuleRecord,project:ReturnType<typeof sourceProject>):string {
  return JSON.stringify([module.id, module.game_type, module.framework,project.entryFile,project.files,module.supported_types]);
}
function checkLimits(limits:NativeWebGlPreviewLimits) {
  assertAssetBudget(limits.assets);
  if(![limits.maxDimension,limits.maxTotalPixels].every(n=>Number.isSafeInteger(n)&&n>0)) throw new Error('Invalid Standard texture limits.');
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
  const manifest=await validateNativePngEntries(entries,policy,decoder);
  const inventory=Object.freeze(entries.map(({mediaType,byteLength})=>Object.freeze({mediaType,byteLength})));
  const bundle=Object.freeze({moduleId,sourceIdentity,inventory,entries:Object.freeze(entries.map(entry=>Object.freeze(entry))),manifest});
  verified.add(bundle);
  return bundle;
}

/** Call only with entries already checked by the bounded asset codec. */
export async function validateNativePngEntries(entries:readonly AssetBackupEntry[],policy:NativeWebGlPreviewLimits,decoder:typeof decodeImage=decodeImage):Promise<readonly AssetDescriptorEntry[]> {
  checkLimits(policy);
  let pixels=0;
  // Validate all dimensions before invoking any decoder. Recompute from the
  // exact validated base64 snapshot, not mutable caller-owned byte buffers.
  const candidates=entries.map(entry=>{
    if(entry.mediaType!=='image/png') throw new Error('Only static PNG textures are supported by this preview.');
    const bytes=Uint8Array.fromBase64(entry.dataBase64, {lastChunkHandling: 'strict'});
    const {width,height}=pngSize(bytes);
    if(width>policy.maxDimension||height>policy.maxDimension||width>Math.floor((policy.maxTotalPixels-pixels)/height)) throw new Error('PNG decoded pixel budget exceeded.');
    pixels+=width*height;
    return {entry,bytes,width,height};
  });
  for(const candidate of candidates) {
    const decoded=await decoder(candidate.bytes);
    if(decoded.width!==candidate.width||decoded.height!==candidate.height) throw new Error('PNG decoded dimensions do not match the header.');
  }
  return Object.freeze(candidates.map(({entry,width,height})=>Object.freeze({
    path:entry.path,mimeType:entry.mediaType,byteLength:entry.byteLength,width,height
  })));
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

export function assertStandardTextureSource(module:GameModuleRecord,bundle:NativeWebGlPreviewAssets,purpose:'preview'|'practice'):void {
  if(purpose==='practice'&&(!module.installed||!practiceVerified.has(bundle)))throw Error('Practice requires a verified saved texture bundle.');
  const project=sourceProject(module);
  if(!verified.has(bundle)||bundle.moduleId!==module.id||bundle.sourceIdentity!==identity(module,project)) throw new Error('The prepared textures belong to a different project revision. Prepare the preview again.');
}
