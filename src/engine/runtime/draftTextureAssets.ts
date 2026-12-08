import { prepareCandidateAssetBytes, validateAssetPath, type PreparedCandidateAsset } from './assetPreflight';
import { prepareNativeWebGlPreviewAssets, type NativeWebGlPreviewLimits } from './nativeWebGlPreview';
import { encodeAssetBackupEntries } from './assetBackupEntries';
import { inspectSessionAssetEntries, SESSION_ASSET_LIMITS } from './sessionAssetInspection.js';
import { decodeStaticPng } from './staticPngDecode.js';
import { normalizeProjectFiles } from '../multiFileBundler';
import type { GameModuleRecord } from '../../types/study';

// Conservative, temporary preview caps, not a storage quota or device benchmark.
export const DRAFT_TEXTURE_LIMITS: NativeWebGlPreviewLimits=Object.freeze({
  assets:Object.freeze({maxFiles:4,maxFileBytes:256*1024,maxTotalBytes:512*1024}),
  maxDimension:1024,maxTotalPixels:2*1024*1024,maxDocumentBytes:2*1024*1024,
});
export const EMPTY_DRAFT_TEXTURES:readonly PreparedCandidateAsset[]=Object.freeze([]);
export function validateDraftTextureSelection(
  rawPath:string,size:number,existing:readonly PreparedCandidateAsset[],sourcePaths:readonly string[]
):string {
  const path=validateAssetPath(rawPath);
  if(!path.toLowerCase().endsWith('.png'))throw Error('Choose a project path ending in .png.');
  if(!Number.isSafeInteger(size)||size<=0||size>DRAFT_TEXTURE_LIMITS.assets.maxFileBytes)throw Error('Each preview texture must be at most 256 KiB.');
  const key=path.toLowerCase();
  if(sourcePaths.some(p=>validateAssetPath(p).toLowerCase()===key))throw Error('The texture conflicts with a source path.');
  if(existing.some(a=>a.descriptor.path.toLowerCase()===key&&a.descriptor.path!==path))throw Error('Use the exact existing texture path to replace it.');
  const remaining=existing.filter(a=>a.descriptor.path!==path);
  if(remaining.length>=DRAFT_TEXTURE_LIMITS.assets.maxFiles)throw Error('At most four preview textures are allowed.');
  if(remaining.reduce((n,a)=>n+a.descriptor.byteLength,0)+size>DRAFT_TEXTURE_LIMITS.assets.maxTotalBytes)throw Error('Preview textures must total at most 512 KiB.');
  return path;
}
export function validateSessionAssetSelection(
  rawPath:string,size:number,existing:readonly PreparedCandidateAsset[],sourcePaths:readonly string[]
):string {
  const path=validateAssetPath(rawPath);
  const lower=path.toLowerCase();
  if(!lower.endsWith('.png')&&!lower.endsWith('.glb'))throw Error('Choose a project path ending in .png or .glb.');
  if(!Number.isSafeInteger(size)||size<=0||size>SESSION_ASSET_LIMITS.assets.maxFileBytes)throw Error('Each Session asset must be at most 1 MiB.');
  if(sourcePaths.some(p=>validateAssetPath(p).toLowerCase()===lower))throw Error('The asset conflicts with a source path.');
  if(existing.some(a=>a.descriptor.path.toLowerCase()===lower&&a.descriptor.path!==path))throw Error('Use the exact existing asset path to replace it.');
  const remaining=existing.filter(a=>a.descriptor.path!==path);
  if(remaining.length>=SESSION_ASSET_LIMITS.assets.maxFiles)throw Error('At most four Session binary assets are allowed.');
  if(remaining.reduce((n,a)=>n+a.descriptor.byteLength,0)+size>SESSION_ASSET_LIMITS.assets.maxTotalBytes)throw Error('Session assets must total at most 1.5 MiB.');
  return path;
}
export async function readDraftTexture(
  module:GameModuleRecord,existing:readonly PreparedCandidateAsset[],rawPath:string,file:Pick<File,'size'|'arrayBuffer'>
):Promise<readonly PreparedCandidateAsset[]> {
  const project=normalizeProjectFiles(module.framework,module.files,module.entry_file,module.source_code);
  const paths=project.files.map(f=>f.path);
  const path=validateDraftTextureSelection(rawPath,file.size,existing,paths);
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(bytes.byteLength!==file.size)throw Error('Texture bytes changed while reading.');
  const next=await prepareCandidateAssetBytes([
    ...existing.filter(a=>a.descriptor.path!==path).map(a=>({path:a.descriptor.path,bytes:a.bytes})),
    {path,bytes},
  ],paths,DRAFT_TEXTURE_LIMITS.assets);
  // Actual image decode, dimensions and aggregate pixels before publishing.
  await prepareNativeWebGlPreviewAssets(module,next,DRAFT_TEXTURE_LIMITS);
  return next;
}
export async function readDraftCategoryAsset(
  module:GameModuleRecord,
  existing:readonly PreparedCandidateAsset[],
  rawPath:string,
  file:Pick<File,'size'|'arrayBuffer'>,
  decoder:typeof decodeStaticPng=decodeStaticPng
):Promise<readonly PreparedCandidateAsset[]> {
  if(module.game_type!=='study_session')return readDraftTexture(module,existing,rawPath,file);
  if(module.framework!=='vanilla')throw Error('Only editable Vanilla Session Games support binary assets.');
  const project=normalizeProjectFiles(module.framework,module.files,module.entry_file,module.source_code);
  const paths=project.files.map(f=>f.path);
  const path=validateSessionAssetSelection(rawPath,file.size,existing,paths);
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(bytes.byteLength!==file.size)throw Error('Asset bytes changed while reading.');
  const next=await prepareCandidateAssetBytes([
    ...existing.filter(a=>a.descriptor.path!==path).map(a=>({path:a.descriptor.path,bytes:a.bytes})),
    {path,bytes},
  ],paths,SESSION_ASSET_LIMITS.assets);
  const encoded=await encodeAssetBackupEntries(next,paths,SESSION_ASSET_LIMITS.assets);
  await inspectSessionAssetEntries(encoded,decoder);
  return next;
}

