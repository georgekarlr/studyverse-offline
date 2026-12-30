import {sameProjectSaveToken,type StudyRepository} from '../persistence/repository';
import type {GameModuleRecord} from '../types/study';
import {createRepositoryAssetByteSource} from '../services/universalProjectAssetSource';
import {buildMultiFileSandboxWithCapabilities} from '../engine/multiFileBundler';
import {STANDARD_PACKAGE_TOKEN,STANDARD_PACKAGE_ITEM,sealStandardGuest} from './standardPackageGuest';
import {prepareLocalEngineSource} from '../engine/runtime/localEngineProject';
import {buildSessionSandboxDocument} from '../engine/runtime/sessionSandboxDocument';
import {buildAdventureSandboxDocument} from '../engine/runtime/adventureSandboxDocument';
import {buildIndependentSandboxDocument} from '../engine/runtime/independentSandboxDocument';
import {SESSION_GUEST_TOKEN_SLOT} from '../engine/runtime/sessionRunnableContract';
import {ADVENTURE_TOKEN_SLOT} from '../engine/runtime/adventureRunnableContract';
import {INDEPENDENT_TOKEN_SLOT} from '../engine/runtime/independentRunnableContract';
import {validateSessionSupportedTypes} from '../engine/runtime/sessionAuthoring';
import {validateAdventureSupportedTypes} from '../engine/runtime/adventureAuthoring';
import {validateIndependentSupportedTypes} from '../engine/runtime/independentAuthoring';
import {parseSessionRequirements} from '../engine/runtime/sessionCompatibility';
import {normalizeSaveStateVersion} from '../engine/runtime/gameSaveCodec';
import {assertQuotaForStagedBytes} from '../persistence/projectContent/quotaManager';
import {isReservedMarketplaceModuleId} from './managedLifecycle';
import {buildRunnablePackage,type PackageMetadata} from './runnablePackage';
import {BINARY_WIRE_LIMITS,MiB} from './binaryPolicy/binary-validation-budget';
import {sealPreparedRuntime,sha256Blob} from './preparedRuntime';
import {assertPublicationSourceCurrent} from './publicationPreparation';
import {requiresPackagedWasm,enablePackagedWasm} from './binaryGuestCapabilities';

/** Prepare a game with separately saved assets. The package contains only
 * compiled guest bytes and pinned runtime resources, with no editable project
 * record, original file tree, study data or backup payload.
 */
export async function prepareSavedAssetPackage(repo:StudyRepository,owner:string,displayed:GameModuleRecord,signal?:AbortSignal){
 const workspace=await repo.openMarketplaceLocalStore(owner);
 const mod=structuredClone(displayed);
 if(mod.is_builtin||mod.is_compiled_app||mod.portable_package||mod.framework!=='vanilla'||isReservedMarketplaceModuleId(mod.id))
  throw new Error('Choose a saved editable Vanilla game.');
 const category=mod.game_type;
 if(category!=='standard_study'&&category!=='study_session'&&category!=='study_adventure'&&category!=='independent')
  throw new Error('This game category does not yet support runnable asset packages.');
 const token=repo.verifyDisplayedModuleToken(mod),manifest=repo.getUniversalAssetManifest(mod.id);
 if(!token.universalRevision||!manifest||manifest.revision!==token.universalRevision)
  throw new Error('Save the quota-backed project assets before preparing a runnable package.');
 if(!Number.isSafeInteger(manifest.totalBytes)||manifest.totalBytes<1)
  throw new Error('Save the game assets again before preparing this game.');
 if(manifest.totalBytes>BINARY_WIRE_LIMITS.totalAssets)
  throw new Error(`Reduce the saved game assets to ${BINARY_WIRE_LIMITS.totalAssets/MiB} MiB or less before preparing this game.`);
 const assertCurrent=()=>{
  workspace.assertWorkspaceCurrent();
  if(signal?.aborted)throw signal.reason??new DOMException('Aborted','AbortError');
  if(!sameProjectSaveToken(repo.getProjectAssetSaveToken(mod.id),token))throw new Error('The saved project changed during preparation.');
 };
 assertCurrent();
 const original={framework:mod.framework,files:mod.files,entryFile:mod.entry_file,sourceCode:mod.source_code};
 for(const text of [mod.source_code,...(mod.files??[]).map(f=>f.content)]){
  if(/(?:\/\/[#@]|\/\*[#@]|<!--[#@])\s*sourceMappingURL\s*=/i.test(text))
   throw new Error('Remove source maps before preparing a marketplace runnable.');
 }
 const assets=createRepositoryAssetByteSource(repo,mod.id,manifest);
 const assetManifest=assets.list();
 if(assetManifest.length>BINARY_WIRE_LIMITS.count)
  throw new Error(`Reduce the number of game assets to ${BINARY_WIRE_LIMITS.count} or fewer before preparing this game.`);
 const bundles=await prepareLocalEngineSource({...original,assetManifest});
 const {createMarketplaceCodeOptimizer}=await import('./codeOptimization');
 const codeOptimizer=createMarketplaceCodeOptimizer();
 assertCurrent();
 const source={...original,...bundles,codeOptimizer,assetManifest,runtimePolicy:{v2RangeSupported:true}};
 const supportedTypes=category==='standard_study'?[...mod.supported_types]:category==='study_session'?validateSessionSupportedTypes(mod.supported_types):
  category==='study_adventure'?validateAdventureSupportedTypes(mod.supported_types):validateIndependentSupportedTypes(mod.supported_types);
 const requirements=category==='study_session'?parseSessionRequirements(mod.session_requirements):undefined;
 const metadata:PackageMetadata={category,framework:'vanilla',supportedTypes,name:mod.name,bundleName:mod.bundle_name,
  description:mod.description,stateVersion:normalizeSaveStateVersion(mod.state_version??1),...(requirements?{sessionRequirements:requirements}:{})};
 const assetWasm=requiresPackagedWasm(source.assetManifest);
 const standard=category==='standard_study'?buildMultiFileSandboxWithCapabilities({...source,publicItemPayload:STANDARD_PACKAGE_ITEM,token:STANDARD_PACKAGE_TOKEN,opaqueModuleIds:true}):null;
 const guest=standard?sealStandardGuest(standard.html,{allowWasm:standard.requiresWasm||assetWasm,allowWorkerBlob:standard.requiresWorkerBlob}):enablePackagedWasm(
  category==='study_session'?buildSessionSandboxDocument(source,SESSION_GUEST_TOKEN_SLOT):
  category==='study_adventure'?buildAdventureSandboxDocument(source,ADVENTURE_TOKEN_SLOT):buildIndependentSandboxDocument(source,INDEPENDENT_TOKEN_SLOT),assetWasm);
 const guestBytes=new TextEncoder().encode(guest).byteLength;
 if(guestBytes>BINARY_WIRE_LIMITS.guest)
  throw new Error(`The compiled game exceeds ${BINARY_WIRE_LIMITS.guest/MiB} MiB. Move embedded media into separate game assets and prepare it again.`);
 const estimate=manifest.totalBytes+guestBytes+BINARY_WIRE_LIMITS.header+12;
 await assertQuotaForStagedBytes(estimate);
 const bytes=await buildRunnablePackage(metadata,guest,assets,signal);
 assertCurrent();
 const prepared=await sealPreparedRuntime(category,bytes);
 const sourceFingerprint=await sha256Blob(new Blob([JSON.stringify(token)]));
 await assertPublicationSourceCurrent(repo,mod.id,sourceFingerprint);
 assertCurrent();
 return {projectId:mod.id,sourceFingerprint,metadata,prepared};
}
