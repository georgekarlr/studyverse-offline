import {assertOrdinaryProjectIdentity} from '../../marketplace/moduleIdentity';
import type {RunnableCodeOptimizer} from './runnableCodeOptimizer';
import type {GameFrameworkId,GameModuleRecord,SessionRequirements,StudyItemType} from '../../types/study';
import {MAX_RUNNABLE_APP_BYTES} from '../runnableAppBuilder';
import {normalizeProjectFiles} from '../multiFileBundler';
import {prepareLocalEngineSource,type LocalEngineSourceProject} from './localEngineProject';
import {createLocalEngineCapability} from './localEngineBundle';
import {buildSessionSandboxDocument} from './sessionSandboxDocument';
import {assertSessionSourceFiles,assertSessionRunnableRecord} from './sessionSourceValidation';
import {parseSessionRunnableApp,verifyParsedSessionRunnableAssets} from './sessionRunnableImport';
import {createSessionSampleQueue,validateSessionSupportedTypes} from './sessionAuthoring';
import {getStandaloneSessionModeOptions,parseSessionRequirements} from './sessionCompatibility';
import {SANDBOX_CSP_POLICY} from './sandboxPolicy';
import {STANDALONE_PRESENTATION_CSS,standalonePresentationMarkup} from './standalonePresentation';
import type {PreparedCandidateAsset} from './assetPreflight';
import {encodeAssetBackupEntries,type AssetBackupEntry} from './assetBackupEntries';
import type {AssetDescriptorEntry} from './assets/scopedAssetBroker';
import {inspectSessionAssetEntries,SESSION_ASSET_LIMITS} from './sessionAssetInspection.js';
import {decodeStaticPng} from './staticPngDecode.js';
import {
  SESSION_RUNNABLE_FORMAT,
  SESSION_RUNNABLE_VERSION,
  SESSION_RUNNABLE_V2_VERSION,
  SESSION_RUNNABLE_V3_VERSION,
  SESSION_GUEST_TOKEN_SLOT,
  SESSION_MANIFEST_TAG,
  SESSION_CONFIG_TAG,
  type SessionRunnableManifest,
  type SessionStandaloneConfig,
} from './sessionRunnableContract';

const hostCapability=createLocalEngineCapability({version:'1',path:'/assets/studyverse-session-host-v1.js',globalName:'StudyVerseSessionStandalone',moduleId:'__host:session',label:'session host'});
export interface BuildSessionRunnableOptions extends LocalEngineSourceProject{
  name:string;
  bundle_name?:string|null;
  description?:string;
  supportedTypes:readonly StudyItemType[];
  framework:GameFrameworkId;
  sessionRequirements?:SessionRequirements;
  assets?:readonly PreparedCandidateAsset[];
  decoder?:typeof decodeStaticPng;
}
const scriptJson=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c');
const escapeHtml=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

/** Internal standalone candidate. Produces v3 when binary assets are attached
 * to an editable Vanilla Session game, preserving v1/v2 for source-only builds. */
export async function buildPreparedSessionRunnableApp(input:BuildSessionRunnableOptions,codeOptimizer?:RunnableCodeOptimizer):Promise<string>{
  const snapshot={
    ...structuredClone({...input,assets:undefined,decoder:undefined}),
    assets:input.assets?.map(a=>({descriptor:{...a.descriptor},bytes:Uint8Array.from(a.bytes)})),
    decoder:input.decoder,
  };
  const types=validateSessionSupportedTypes(snapshot.supportedTypes);
  const requirements=parseSessionRequirements(snapshot.sessionRequirements);
  const project=normalizeProjectFiles(snapshot.framework,snapshot.files,snapshot.entryFile,snapshot.sourceCode);
  const sourceCode=project.files.find(f=>f.path===project.entryFile)?.content??'';
  assertSessionSourceFiles(snapshot.framework,project.files,project.entryFile,sourceCode);
  let assetEntries:readonly AssetBackupEntry[]|undefined;
  let assetManifest:AssetDescriptorEntry[]|undefined;
  if(snapshot.assets?.length){
    if(snapshot.framework!=='vanilla')throw Error('Binary assets in session runnables require a Vanilla JS game.');
    const encoded=await encodeAssetBackupEntries(snapshot.assets,project.files.map(f=>f.path),SESSION_ASSET_LIMITS.assets);
    const inspected=await inspectSessionAssetEntries(encoded,snapshot.decoder??decodeStaticPng);
    assetEntries=inspected.map(item=>item.entry);
    // Inline delivery still needs the same texture loaders as Live Test.
    assetManifest=inspected.map(({entry,metadata})=>({
      path:entry.path,mimeType:entry.mediaType,byteLength:entry.byteLength,
      ...('width' in metadata ? {width:metadata.width,height:metadata.height}:{})
    }));
  }
  const source={framework:snapshot.framework,files:project.files,entryFile:project.entryFile,sourceCode};
  const bundles=await prepareLocalEngineSource(source);
  const guestDocument=buildSessionSandboxDocument({...source,...bundles,codeOptimizer,assetManifest},SESSION_GUEST_TOKEN_SLOT);
  const manifest:SessionRunnableManifest={
    format:SESSION_RUNNABLE_FORMAT,
    version:assetEntries?.length?SESSION_RUNNABLE_V3_VERSION:requirements?SESSION_RUNNABLE_V2_VERSION:SESSION_RUNNABLE_VERSION,
    game_type:'study_session',
    name:snapshot.name.trim()||'Study Session Game',
    bundle_name:snapshot.bundle_name?.trim()||null,
    description:snapshot.description?.trim()||'',
    framework:snapshot.framework,
    supported_types:types,
    ...(requirements?{session_requirements:requirements}:{}),
    built_at:new Date().toISOString(),
  };
  return buildTrustedStandaloneDocument(manifest,guestDocument,assetEntries,snapshot.decoder);
}

/** Re-export only validated guest content inside the current trusted host.
 * The original imported host and sample queue are deliberately discarded. */
export async function buildSavedSessionRunnableApp(
  module:GameModuleRecord,
  assets:readonly PreparedCandidateAsset[]=[],
  decoder?:typeof decodeStaticPng,
  codeOptimizer?:RunnableCodeOptimizer
):Promise<string>{
  assertOrdinaryProjectIdentity(module.id);
  const snapshot=structuredClone(module);
  if(snapshot.game_type!=='study_session'||snapshot.is_builtin||snapshot.portable_package!==undefined)throw Error('Choose a saved session game.');
  if(snapshot.is_compiled_app){
    const {manifest,guestDocument,assets:embedded}=assertSessionRunnableRecord(snapshot);
    return buildTrustedStandaloneDocument(manifest,guestDocument,embedded,decoder);
  }
  return buildPreparedSessionRunnableApp({
    name:snapshot.name,
    bundle_name:snapshot.bundle_name,
    description:snapshot.description,
    framework:snapshot.framework,
    supportedTypes:snapshot.supported_types,
    sessionRequirements:snapshot.session_requirements,
    files:snapshot.files,
    entryFile:snapshot.entry_file,
    sourceCode:snapshot.source_code,
    assets,
    decoder,
  },codeOptimizer);
}

async function buildTrustedStandaloneDocument(
  manifest:SessionRunnableManifest,
  guestDocument:string,
  assets?:readonly AssetBackupEntry[],
  decoder?:typeof decodeStaticPng
):Promise<string>{
  const config:SessionStandaloneConfig={
    manifest,
    guestDocument,
    queue:createSessionSampleQueue(manifest.supported_types),
    ...(assets?.length?{assets}:{}),
  };
  const hostScript=hostCapability.scriptFor(await hostCapability.load());
  const modeSpec=getStandaloneSessionModeOptions(manifest.session_requirements);
  const optionHtml=modeSpec.options.map(opt=>`<option value="${escapeHtml(opt.value)}"${opt.value===modeSpec.defaultValue?' selected':''}>${escapeHtml(opt.label)}</option>`).join('');
  const compatibilityHint=modeSpec.requiresContinuousEncounter?'<p id="sv-session-compatibility">Requires Check after answering. Choose a supported continuous encounter mode.</p>':'';
  const menu='<h1>'+escapeHtml(manifest.name)+'</h1><p>Offline sample session. No study history is saved.</p>'+compatibilityHint+'<label>Answer checking <select id="sv-session-mode">'+optionHtml+'</select></label><p id="sv-session-progress" role="status">Preparing sample session…</p>'+
    '<div class="controls"><button id="sv-session-prev" type="button">Previous</button><button id="sv-session-next" type="button">Next</button><button id="sv-session-edit" type="button">Edit Answer</button><button id="sv-session-finish" type="button">Finish &amp; Review</button><button id="sv-session-again" type="button">Play Again</button></div>'+
    '<div id="sv-session-confirm" hidden><p id="sv-session-confirm-text"></p><div class="controls"><button id="sv-session-confirm-yes" type="button">Confirm</button><button id="sv-session-confirm-no" type="button">Cancel</button></div></div><p id="sv-session-feedback" role="status"></p><div id="sv-session-review"></div>';
  const html='<!doctype html>\n<html lang="en"><head><meta http-equiv="Content-Security-Policy" content="'+SANDBOX_CSP_POLICY+" frame-src 'self' about:;"+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(manifest.name)+'</title><style>'+STANDALONE_PRESENTATION_CSS+'</style></head><body>'+
    standalonePresentationMarkup('sv-session-stage',menu)+SESSION_MANIFEST_TAG+scriptJson(manifest)+'</script>'+SESSION_CONFIG_TAG+scriptJson(config)+'</script><script>'+hostScript+'\nStudyVerseSessionStandalone.startStandaloneSession();</script></body></html>';
  if(new TextEncoder().encode(html).byteLength>MAX_RUNNABLE_APP_BYTES)throw Error('Session runnable application exceeds the 14 MiB HTML limit. Export a .studyverse-package.zip package for larger projects.');
  const parsed=parseSessionRunnableApp(html);
  if(parsed.assets?.length)await verifyParsedSessionRunnableAssets(parsed.assets,decoder);
  return html;
}
