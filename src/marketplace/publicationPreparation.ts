import {sameProjectSaveToken,type StudyRepository} from '../persistence/repository';
import type {GameModuleRecord} from '../types/study';
import {buildSavedCategoryRunnableHtml} from '../engine/sharedIdeTransfers';
import {buildSavedAdventureRunnableApp} from '../engine/runtime/adventureRunnableBuilder';
import {buildSavedIndependentRunnableApp} from '../engine/runtime/independentRunnableBuilder';
import {SESSION_ASSET_LIMITS} from '../engine/runtime/sessionAssetInspection.js';
import {DRAFT_TEXTURE_LIMITS} from '../engine/runtime/draftTextureAssets';
import {inspectManagedRunnable,type RunnableDescriptor,type RunnableManifestMetadata} from './runtimeValidation';
import {sealPreparedRuntime,sha256Blob,type PreparedRuntime} from './preparedRuntime';
import {marketplaceBinaryPackageEnabled} from './releasePolicy';
import {isReservedMarketplaceModuleId} from './managedLifecycle';

const BLOCKS={
 standard_study:['studyverse-app-manifest','studyverse-runtime-config'],
 study_session:['sv-session-manifest','sv-session-config'],
 study_adventure:['sv-adventure-manifest','sv-adventure-config'],
 independent:['sv-independent-manifest','sv-independent-config'],
} as const;

/** Only compact builder-owned JSON blocks. No JS/CSS/HTML rewriting, renaming,
 * reordering, obfuscation, source-map generation or asset re-encoding.
 * Guest document strings and embedded binary payloads remain identical.
 */
export function compactRunnableMetadata(html:string,category:RunnableDescriptor['category']):string{
 let result=html.trim();
 for(const id of BLOCKS[category]){
  const marker='<script id="'+id+'" type="application/json">';
  const start=result.indexOf(marker);
  if(start<0||result.indexOf(marker,start+marker.length)!==-1)throw new Error('Invalid runnable metadata.');
  const end=result.indexOf('</script>',start+marker.length);
  if(end<0)throw new Error('Invalid runnable metadata.');
  const value=JSON.parse(result.slice(start+marker.length,end));
  const compact=JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026')
   .replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  result=result.slice(0,start+marker.length)+compact+result.slice(end);
 }
 return result;
}
export interface PublicationPreparation {
 readonly projectId:string;
 readonly sourceFingerprint:string;
 readonly descriptor:RunnableDescriptor;
 readonly manifest:RunnableManifestMetadata;
 readonly prepared:PreparedRuntime;
 readonly originalBytes:number;
}
async function fingerprint(value:unknown):Promise<string>{
 return sha256Blob(new Blob([JSON.stringify(value)]));
}
export async function assertPublicationSourceCurrent(repo:StudyRepository,projectId:string,sourceFingerprint:string):Promise<void>{
 const token=repo.getProjectAssetSaveToken(projectId);
 if(!token||await fingerprint(token)!==sourceFingerprint||!sameProjectSaveToken(repo.getProjectAssetSaveToken(projectId),token))
  throw new Error('The saved project changed. Prepare and Live Test a new runnable.');
}
function rejectSourceMaps(text:string):void{
 if(/(?:\/\/[#@]|\/\*[#@]|<!--[#@])\s*sourceMappingURL\s*=/i.test(text))
  throw new Error('Remove source maps before preparing a marketplace runnable.');
}

export function isPublicationSource(repo:StudyRepository,module:GameModuleRecord):boolean{
 return !module.is_builtin && !module.is_compiled_app && !module.portable_package &&
  module.framework==='vanilla' && !isReservedMarketplaceModuleId(module.id) && !repo.isProtectedGameModule(module.id);
}

/** Build from an actual saved editable project, not an imported or managed runtime.
 * The existing standalone builders define the currently supported binary formats.
 */
export async function preparePublication(repo:StudyRepository,owner:string,module:GameModuleRecord):Promise<PublicationPreparation>{
 const workspace=await repo.openMarketplaceLocalStore(owner);
 if(!isPublicationSource(repo,module))
  throw new Error('Choose a saved editable Vanilla game project.');
 const token=repo.verifyDisplayedModuleToken(module);
 if(token.universalRevision){
  if(!marketplaceBinaryPackageEnabled())throw new Error('Game asset packages are temporarily unavailable. Your saved project is unchanged.');
  const {prepareSavedAssetPackage}=await import('./packagePreparation');
  const result=await prepareSavedAssetPackage(repo,owner,module);
  const descriptor:RunnableDescriptor={category:result.metadata.category,framework:'vanilla',supportedTypes:result.metadata.supportedTypes};
  const {inspectPreparedArtifact}=await import('./runtimeValidation');
  const parsed=await inspectPreparedArtifact(result.prepared.bytes,descriptor,result.prepared.sha256);
  return {projectId:result.projectId,sourceFingerprint:result.sourceFingerprint,descriptor:parsed.descriptor,manifest:parsed.manifest,prepared:result.prepared,originalBytes:result.prepared.byteLength};
 }
 for(const source of [module.source_code,...(module.files??[]).map(f=>f.content)])rejectSourceMaps(source);
 const {createMarketplaceCodeOptimizer}=await import('./codeOptimization');
 const optimizer=createMarketplaceCodeOptimizer();
 let html:string;
 if(module.game_type==='study_adventure'||module.game_type==='independent'){
  if(token.assetRevision)throw new Error('This project requires a compatible runnable asset package.');
  html=module.game_type==='study_adventure'?await buildSavedAdventureRunnableApp(module,optimizer):await buildSavedIndependentRunnableApp(module,optimizer);
 }else{
  const category=module.game_type;
  if(category!=='standard_study'&&category!=='study_session')throw new Error('Unsupported game category.');
  if(token.assetRevision){
   const loaded=await repo.readSavedProjectAssets(module.id,category==='study_session'?SESSION_ASSET_LIMITS.assets:DRAFT_TEXTURE_LIMITS.assets);
   if(!loaded.revision||!sameProjectSaveToken(loaded.token,token))throw new Error('Project resources changed. Reopen the saved project.');
   html=await buildSavedCategoryRunnableHtml(category,loaded.module,loaded.revision.assets,optimizer);
  }else html=await buildSavedCategoryRunnableHtml(category,module,[],optimizer);
 }
 workspace.assertWorkspaceCurrent();
 if(!sameProjectSaveToken(repo.getProjectAssetSaveToken(module.id),token))throw new Error('Project changed during preparation.');
 rejectSourceMaps(html);
 const descriptor:RunnableDescriptor={category:module.game_type,framework:'vanilla',supportedTypes:[...module.supported_types]};
 const original=new Blob([html],{type:'text/html'});
 const compact=new Blob([compactRunnableMetadata(html,module.game_type)],{type:'text/html'});
 // Do not inflate the artifact merely to change equivalent JSON escaping.
 const bytes=compact.size<=original.size?compact:original;
 const parsed=await inspectManagedRunnable(bytes,descriptor);
 const prepared=await sealPreparedRuntime(module.game_type,bytes);
 await assertPublicationSourceCurrent(repo,module.id,await fingerprint(token));
 workspace.assertWorkspaceCurrent();
 return {projectId:module.id,sourceFingerprint:await fingerprint(token),descriptor:parsed.descriptor,manifest:parsed.manifest,prepared,originalBytes:original.size};
}
