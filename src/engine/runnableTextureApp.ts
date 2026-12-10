import { buildRunnableAppHtml,parseRunnableAppHtml,MAX_RUNNABLE_APP_BYTES,type BuildRunnableAppOptions } from './runnableAppBuilder';
import { normalizeProjectFiles } from './multiFileBundler';
import { encodeAssetBackupEntries,decodeAssetBackupEntries,type AssetBackupEntry } from './runtime/assetBackupEntries';
import type { PreparedCandidateAsset } from './runtime/assetPreflight';
import { validateNativePngEntries } from './runtime/nativeWebGlPreview';
import { DRAFT_TEXTURE_LIMITS } from './runtime/draftTextureAssets';
import { SANDBOX_CSP_POLICY } from './runtime/sandboxPolicy';

const START='<!--STUDYVERSE_PNG_ASSETS_START-->';
const END='<!--STUDYVERSE_PNG_ASSETS_END-->';
const HEAD='<!doctype html>\n<html lang="en">\n<head>\n';
const CSP='<meta http-equiv="Content-Security-Policy" content="'+SANDBOX_CSP_POLICY+'" />\n';
const PREFIX='<script>(function(){var entries=';
const SUFFIX=';var images=new Map(entries.map(function(e){return [e.path,"data:image/png;base64,"+e.dataBase64];}));Object.defineProperty(window,"StudyVerseAssets",{configurable:false,writable:false,value:Object.freeze({getImageUrl:function(path){if(typeof path!=="string"||!images.has(path))throw new Error("Unknown local texture.");return images.get(path);}})});})();</script>';
type Decoder=Parameters<typeof validateNativePngEntries>[2];
function block(entries:readonly AssetBackupEntry[]):string {
  return START+PREFIX+JSON.stringify(entries).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')+SUFFIX+END;
}
export function hasRunnableTextureBlock(html:string):boolean {
  return html.includes(START)||html.includes(END);
}
function assertSize(html:string):void {
  if(html.length>MAX_RUNNABLE_APP_BYTES||new TextEncoder().encode(html).byteLength>MAX_RUNNABLE_APP_BYTES)throw Error('Runnable application exceeds the 14 MiB UTF-8 limit. Export as a .studyverse-package.zip package for larger projects.');
}
/** Existing runnable HTML v1, not a new package format. */
export async function buildAssetRunnableAppHtml(opts:BuildRunnableAppOptions,assets:readonly PreparedCandidateAsset[],decoder?:Decoder):Promise<string> {
  // Snapshot source before asynchronous hashing/decoding.
  const source={...opts,files:opts.files?.map(f=>({...f})),sampleItem:undefined};
  if(source.framework!=='vanilla'||!assets.length)throw Error('Runnable textures require a Vanilla JavaScript project with PNG assets.');
  const project=normalizeProjectFiles(source.framework,source.files,source.entryFile,source.sourceCode);
  if(!/\.js$/i.test(project.entryFile))throw Error('Runnable textures require a JavaScript entry.');
  const entries=await encodeAssetBackupEntries(assets,project.files.map(f=>f.path),DRAFT_TEXTURE_LIMITS.assets);
  await validateNativePngEntries(entries,DRAFT_TEXTURE_LIMITS,decoder);
  const raw=buildRunnableAppHtml(source);
  if(!raw.startsWith(HEAD)||hasRunnableTextureBlock(raw))throw Error('Invalid or conflicting runnable asset block.');
  const html=HEAD+CSP+block(entries)+'\n'+raw.slice(HEAD.length);
  assertSize(html);
  // Match the preview/runtime document budget for newly distributed PNG games.
  if(new TextEncoder().encode(html).byteLength>DRAFT_TEXTURE_LIMITS.maxDocumentBytes)throw Error('PNG runnable document exceeds the 2 MiB texture runtime limit.');
  const parsed=parseRunnableAppHtml(html);
  if(!parsed.ok)throw Error(parsed.error);
  return html;
}
/** Validates generated asset data, not the trustworthiness of arbitrary guest code. */
export async function validateRunnableTextureApp(html:string,decoder?:Decoder):Promise<void> {
  if(!hasRunnableTextureBlock(html))return; // existing v1 HTML unchanged
  assertSize(html);
  if(new TextEncoder().encode(html).byteLength>DRAFT_TEXTURE_LIMITS.maxDocumentBytes)throw Error('PNG runnable document exceeds the 2 MiB texture runtime limit.');
  const parsed=parseRunnableAppHtml(html);
  if(!parsed.ok)throw Error(parsed.error);
  const prologue=HEAD+CSP+START+PREFIX;
  if(parsed.manifest.framework!=='vanilla'||!html.startsWith(prologue)||html.split(START).length!==2||html.split(END).length!==2)throw Error('Invalid runnable texture block.');
  const end=html.indexOf(SUFFIX+END,prologue.length);
  if(end<0)throw Error('Invalid runnable texture resolver.');
  let entries:unknown;
  try{entries=JSON.parse(html.slice(prologue.length,end));}catch{throw Error('Invalid runnable texture data.');}
  const assets=await decodeAssetBackupEntries(entries,[],DRAFT_TEXTURE_LIMITS.assets);
  if(!assets.length)throw Error('Runnable texture block is empty.');
  const canonical=await encodeAssetBackupEntries(assets,[],DRAFT_TEXTURE_LIMITS.assets);
  if(html.slice(HEAD.length+CSP.length,end+SUFFIX.length+END.length)!==block(canonical))throw Error('Noncanonical runnable texture block.');
  await validateNativePngEntries(canonical,DRAFT_TEXTURE_LIMITS,decoder);
}
