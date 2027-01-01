import { buildRunnableAppHtml,standardRunnableHead,parseRunnableAppHtml,type BuildRunnableAppOptions } from './runnableAppBuilder';
import { normalizeProjectFiles } from './multiFileBundler';
import { decodeAssetBackupEntries,type AssetBackupEntry } from './runtime/assetBackupEntries';
import type { PreparedCandidateAsset } from './runtime/assetPreflight';
import { prepareNativePngAssets,validateNativePngBytes } from './runtime/nativeWebGlPreview';
import { DRAFT_TEXTURE_LIMITS } from './runtime/draftTextureAssets';
import { fitsGuestDocumentBudget, PLAYCANVAS_FACTORY, safeJsonForInlineScript } from './runtime/universal/sandboxBootstrap';

const START='<!--STUDYVERSE_PNG_ASSETS_START-->';
const END='<!--STUDYVERSE_PNG_ASSETS_END-->';
const PREFIX='<script id="studyverse-inline-assets" type="application/json">';
const SUFFIX='</script>';
type Decoder=Parameters<typeof validateNativePngBytes>[2];
function block(entries:readonly AssetBackupEntry[]):string {
  return START+PREFIX+safeJsonForInlineScript(entries)+SUFFIX+END;
}

function checkTextureBudget(html:string) {
  const playCanvas=html.includes(PLAYCANVAS_FACTORY);
  if (!fitsGuestDocumentBudget(html,playCanvas))
    throw Error(playCanvas ? 'Packaged runtime document exceeds the 12 MiB limit.' : 'Standard texture runtime exceeds the 2 MiB limit.');
  return playCanvas;
}

function assertTextureDocument(html:string):string {
  const playCanvas=checkTextureBudget(html);
  // A single, inert data block follows the compiler's CSP. Recompute the
  // permitted header without evaluating any part of an imported document.
  for (const allowWorkerBlob of [false,true]) {
    const head=standardRunnableHead({allowWorkerBlob},playCanvas);
    if (html.startsWith(head+START+PREFIX) && html.lastIndexOf(START)===head.length &&
        html.indexOf(END)===html.lastIndexOf(END)) return head;
  }
  throw Error('Invalid Standard texture block.');
}
export function hasRunnableTextureBlock(html:string):boolean {
  return html.includes(START)||html.includes(END);
}
export async function buildAssetRunnableAppHtml(opts:BuildRunnableAppOptions,assets:readonly PreparedCandidateAsset[],decoder?:Decoder):Promise<string> {
  // Snapshot source before asynchronous hashing/decoding.
  const source={...opts,files:opts.files?.map(f=>({...f})),sampleItem:undefined};
  if(source.framework!=='vanilla'||!assets.length)throw Error('Runnable textures require a Vanilla JavaScript project with PNG assets.');
  const project=normalizeProjectFiles(source.framework,source.files,source.entryFile,source.sourceCode);
  if(!/\.js$/i.test(project.entryFile))throw Error('Runnable textures require a JavaScript entry.');
  const {entries,manifest}=await prepareNativePngAssets(assets,project.files.map(f=>f.path),DRAFT_TEXTURE_LIMITS,decoder);
  const html=buildRunnableAppHtml(source,{block:()=>block(entries),manifest});
  if (hasRunnableTextureBlock(html)) assertTextureDocument(html);
  else checkTextureBudget(html);
  const parsed=parseRunnableAppHtml(html);
  if(!parsed.ok)throw Error(parsed.error);
  return html;
}
/** Validates generated asset data, not the trustworthiness of arbitrary guest code. */
export async function validateRunnableTextureApp(html:string,decoder?:Decoder):Promise<void> {
  if(!hasRunnableTextureBlock(html))return;
  const head=assertTextureDocument(html);
  const parsed=parseRunnableAppHtml(html);
  if(!parsed.ok)throw Error(parsed.error);
  if(parsed.manifest.framework!=='vanilla')throw Error('Invalid Standard texture framework.');
  const prologue=head+START+PREFIX;
  const end=html.indexOf(SUFFIX+END,prologue.length);
  if(end<0)throw Error('Invalid runnable texture data.');
  let entries:unknown;
  try{entries=JSON.parse(html.slice(prologue.length,end));}catch{throw Error('Invalid runnable texture data.');}
  if(!Array.isArray(entries)||!entries.length)throw Error('Runnable texture block is empty.');
  const assets=await decodeAssetBackupEntries(entries,[],DRAFT_TEXTURE_LIMITS.assets);
  // Strict decoding verified padding, lengths and digests. Rebuild the
  // canonical field order using those same local strings.
  const canonical=assets.map(({descriptor},i)=>({...descriptor,dataBase64:entries[i].dataBase64}));
  if(html.slice(head.length,end+SUFFIX.length+END.length)!==block(canonical))throw Error('Noncanonical runnable texture block.');
  await validateNativePngBytes(assets,DRAFT_TEXTURE_LIMITS,decoder);
}
