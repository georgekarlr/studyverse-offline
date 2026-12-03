import type { GameModuleRecord } from '../types/study';
import type { StudyRepository } from '../persistence/repository';
import { DRAFT_TEXTURE_LIMITS } from '../engine/runtime/draftTextureAssets';
import { prepareSavedNativeWebGlAssets,type NativeWebGlPreviewAssets } from '../engine/runtime/nativeWebGlPreview';

export type SavedPracticeAssets = {module:GameModuleRecord;bundle:NativeWebGlPreviewAssets};
/** Host-selected project only. No storage bridge or remote fetch. */
export async function loadSavedPracticeAssets(repo:StudyRepository,moduleId:string):Promise<SavedPracticeAssets> {
  const saved=await repo.readSavedProjectAssets(moduleId,DRAFT_TEXTURE_LIMITS.assets);
  if(!saved.revision||saved.revision.revision!==saved.token.assetRevision)throw Error('Saved texture revision unavailable.');
  const bundle=await prepareSavedNativeWebGlAssets(saved.module,saved.revision.assets,DRAFT_TEXTURE_LIMITS);
  const current=repo.getProjectAssetSaveToken(moduleId);
  if(!current||current.sourceSignature!==saved.token.sourceSignature||current.assetRevision!==saved.token.assetRevision)throw Error('Saved project changed during loading. Restart or switch to Study Standard.');
  return {module:saved.module,bundle};
}
