import type { StudyRepository } from '../persistence/repository';
import {
  deleteRecoveryCheckpoint,
  getRecoveryCheckpoint,
  listRecoveryCheckpoints,
  protectDraftAssetDigests,
  putRecoveryCheckpoint,
  releaseDraftAssetDigests,
  type RecoveryCheckpoint,
  type StagedDraftAssetRef,
} from '../persistence/recoveryStore';
import { validateUniversalAssetBytes } from '../engine/runtime/assets/assetFormatRegistry';
import type { UniversalDraftAsset } from '../engine/runtime/assets/universalSessionDraft';
import type { PreparedCandidateAsset } from '../engine/runtime/assetPreflight';
import { validateAssetPath } from '../engine/runtime/assetPreflight';
import { isGameIntegrationType, type GameIntegrationType } from '../engine/gameIntegrationTypes';
import { isActiveStudyItemType } from '../types/study';
import { SessionRequirementsSchema } from '../engine/schemas';
import type {
  AnswerCheckMode,
  GameFrameworkId,
  GameModuleFile,
  GameModuleRecord,
  SessionRequirements,
  StudyItemType,
} from '../types/study';
import type { GameDevicePreset } from '../components/games/gameViewport';
import type { IdeStep } from '../components/ide/GameSetupSteps';
import type { LiveTestMode } from '../components/ide/LiveTestWindow';

export const GAME_IDE_DRAFT_SCHEMA_VERSION = 1 as const;

export interface GameIdeLiveTestConfig {
  mode?: LiveTestMode;
  windowOpen?: boolean;
  windowMinimized?: boolean;
  stageViewport?: GameDevicePreset;
  autoRunLive?: boolean;
  selectedTestSource?: string;
  customSize?: { width: number; height: number };
  answerCheckMode?: AnswerCheckMode;
  allowSave?: boolean;
}

export interface GameIdeDraftCheckpointState {
  integrationType: GameIntegrationType;
  projectId: string | null;
  name: string;
  bundleName: string;
  description: string;
  framework: GameFrameworkId;
  supportedTypes: StudyItemType[];
  installed: boolean;
  stateVersion?: number;
  sessionRequirements?: SessionRequirements;
  entryFile: string;
  files: GameModuleFile[];
  explicitFolders: string[];
  openTabs: string[];
  activeFilePath: string;
  ideStep: IdeStep;
  tab?: 'modules' | 'ide';
  workbenchLayout?: 'explorer-code' | 'focus-code';
  selectedAssetPath?: string | null;
  baselineUpdatedAt: string | null;
  baselineSaveToken: string | null;
  stagedAssets: StagedDraftAssetRef[];
  assetLeaseKey?: string;
  liveTest: GameIdeLiveTestConfig;
  savedAt: number;
}

export interface RecoveredIdeDraftBundle {
  checkpoint: RecoveryCheckpoint<GameIdeDraftCheckpointState>;
  state: GameIdeDraftCheckpointState;
  universalAssets: readonly UniversalDraftAsset[];
  legacyTextures: readonly PreparedCandidateAsset[];
  baselineChanged: boolean;
  missingAssetsError: string | null;
}

export function buildGameIdeDraftActivityId(
  integrationType: GameIntegrationType,
  projectId?: string | null
): string {
  const safeProj = projectId && projectId.trim() ? projectId.trim() : '__new__';
  return `${integrationType}:${safeProj}`.slice(0, 150);
}

export function captureModuleSaveTokenString(
  repo: StudyRepository,
  projectId?: string | null
): string | null {
  if (!projectId) return null;
  const token = repo.getProjectAssetSaveToken(projectId);
  return token ? JSON.stringify(token) : null;
}

export function hasModuleBaselineChanged(
  repo: StudyRepository,
  state: Pick<GameIdeDraftCheckpointState, 'projectId' | 'baselineUpdatedAt' | 'baselineSaveToken'>,
  currentModule?: GameModuleRecord | null
): boolean {
  if (!state.projectId) return false;
  const mod =
    currentModule ??
    repo.getGameModuleCatalog().modules.find((m) => m.id === state.projectId) ??
    null;
  if (!mod) return true;
  if (state.baselineUpdatedAt && mod.updated_at !== state.baselineUpdatedAt) {
    return true;
  }
  const currentToken = captureModuleSaveTokenString(repo, state.projectId);
  if (state.baselineSaveToken && currentToken !== state.baselineSaveToken) {
    return true;
  }
  return false;
}

export function sanitizeGameIdeDraftState(
  raw: unknown,
  expectedCategory?: GameIntegrationType
): GameIdeDraftCheckpointState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<GameIdeDraftCheckpointState>;
  if (
    !isGameIntegrationType(s.integrationType) ||
    (expectedCategory && s.integrationType !== expectedCategory) ||
    typeof s.name !== 'string' ||
    typeof s.bundleName !== 'string' ||
    typeof s.description !== 'string' ||
    s.framework !== 'vanilla' ||
    !Array.isArray(s.supportedTypes) ||
    !Array.isArray(s.files) ||
    typeof s.entryFile !== 'string' ||
    !Array.isArray(s.openTabs) ||
    typeof s.activeFilePath !== 'string' ||
    typeof s.installed !== 'boolean' ||
    !Number.isFinite(s.savedAt) ||
    (s.projectId!==null && (typeof s.projectId!=='string'||!s.projectId.trim())) ||
    !s.supportedTypes.every(isActiveStudyItemType) ||
    new Set(s.supportedTypes).size!==s.supportedTypes.length ||
    !s.openTabs.every(p=>typeof p==='string') ||
    !Array.isArray(s.explicitFolders) || !s.explicitFolders.every(p=>typeof p==='string') ||
    (s.sessionRequirements!==undefined && !SessionRequirementsSchema.safeParse(s.sessionRequirements).success)
  ) {
    return null;
  }

  const files: GameModuleFile[] = [];
  for (const f of s.files) {
    if (!f || typeof f !== 'object' || typeof f.path !== 'string' || typeof f.content !== 'string') {
      return null;
    }
    files.push({ path: f.path, content: f.content });
  }

  if(new Set(files.map(f=>f.path)).size!==files.length)return null;
  const stagedAssets: StagedDraftAssetRef[] = [];
  if (Array.isArray(s.stagedAssets)) {
    for (const a of s.stagedAssets) {
      if (
        a &&
        typeof a === 'object' &&
        typeof a.path === 'string' &&
        typeof a.mimeType === 'string' &&
        (a.category === 'texture' || a.category === 'universal') &&
        Number.isSafeInteger(a.byteLength) &&
        a.byteLength > 0 &&
        typeof a.digest === 'string' &&
        /^sha256:[0-9a-f]{64}$/.test(a.digest) &&
        (a.storageBackend===undefined || a.storageBackend==='opfs' || a.storageBackend==='indexeddb') &&
        (a.width===undefined || (Number.isSafeInteger(a.width)&&a.width>0)) &&
        (a.height===undefined || (Number.isSafeInteger(a.height)&&a.height>0))
      ) {
        try {if(validateAssetPath(a.path)!==a.path)return null;}catch{return null;}
        stagedAssets.push({
          path: a.path,
          mimeType: a.mimeType,
          category: a.category,
          byteLength: a.byteLength,
          digest: a.digest,
          ...(a.storageBackend ? { storageBackend: a.storageBackend } : {}),
          ...(typeof a.width === 'number' ? { width: a.width } : {}),
          ...(typeof a.height === 'number' ? { height: a.height } : {}),
        });
      }
      else return null;
    }
  } else return null;
  if(new Set(stagedAssets.map(a=>a.path)).size!==stagedAssets.length)return null;
  if(s.assetLeaseKey!==undefined && (typeof s.assetLeaseKey!=='string'||!/^draft-gen-[a-f0-9-]{36}$/.test(s.assetLeaseKey)))return null;

  const ideStep: IdeStep =
    s.ideStep === 'types' || s.ideStep === 'code' ? s.ideStep : 'code';

  return {
    integrationType: s.integrationType as GameIntegrationType,
    projectId: typeof s.projectId === 'string' && s.projectId.trim() ? s.projectId : null,
    name: s.name,
    bundleName: s.bundleName,
    description: s.description,
    framework: 'vanilla',
    supportedTypes: s.supportedTypes.filter((t): t is StudyItemType => typeof t === 'string'),
    installed: s.installed,
    ...(typeof s.stateVersion === 'number' && Number.isSafeInteger(s.stateVersion)
      ? { stateVersion: s.stateVersion }
      : {}),
    ...(s.sessionRequirements ? { sessionRequirements: s.sessionRequirements } : {}),
    entryFile: s.entryFile,
    files,
    explicitFolders: Array.isArray(s.explicitFolders)
      ? s.explicitFolders.filter((p): p is string => typeof p === 'string')
      : [],
    openTabs: s.openTabs.filter((p): p is string => typeof p === 'string'),
    activeFilePath: s.activeFilePath,
    ideStep,
    ...(s.tab === 'modules' || s.tab === 'ide' ? { tab: s.tab } : {}),
    ...(s.workbenchLayout === 'explorer-code' || s.workbenchLayout === 'focus-code'
      ? { workbenchLayout: s.workbenchLayout }
      : {}),
    ...(s.selectedAssetPath !== undefined ? { selectedAssetPath: s.selectedAssetPath } : {}),
    baselineUpdatedAt: typeof s.baselineUpdatedAt === 'string' ? s.baselineUpdatedAt : null,
    baselineSaveToken: typeof s.baselineSaveToken === 'string' ? s.baselineSaveToken : null,
    stagedAssets,
    ...(typeof s.assetLeaseKey === 'string' && /^draft-gen-[a-f0-9-]{36}$/.test(s.assetLeaseKey)
      ? {assetLeaseKey:s.assetLeaseKey}:{}),
    liveTest: s.liveTest && typeof s.liveTest === 'object' ? { ...s.liveTest } : {},
    savedAt: s.savedAt as number,
  };
}

export async function stageIdeDraftAssetsToCas(params: {
  ownerId: string;
  integrationType: GameIntegrationType;
  projectId?: string | null;
  repo: StudyRepository;
  universalAssets: readonly UniversalDraftAsset[];
  legacyTextures: readonly PreparedCandidateAsset[];
  cachedRefsBySha?: Map<string, StagedDraftAssetRef>;
}): Promise<{refs:StagedDraftAssetRef[];leaseKey:string}> {
  const { ownerId, repo, universalAssets, legacyTextures, cachedRefsBySha } = params;
  const leaseKey = 'draft-gen-' + crypto.randomUUID();
  const refs: StagedDraftAssetRef[] = [];
  // A candidate owns a unique lease. Failed saves never replace the lease
  // referenced by the last committed recovery checkpoint.
  const proposedDigests = (universalAssets.length ? universalAssets : legacyTextures)
    .map(asset => 'sha256:' + asset.descriptor.sha256);
  await protectDraftAssetDigests(ownerId, leaseKey, proposedDigests);
  try {

  if (universalAssets.length > 0) {
    for (const asset of universalAssets) {
      const cacheKey = `universal:${asset.descriptor.path}:${asset.descriptor.sha256}`;
      const existing = cachedRefsBySha?.get(cacheKey);
      if (existing && await repo.readStagedDraftBinaryAsset(existing)) {
        refs.push(existing);
        continue;
      }
      const staged = await repo.stageDraftBinaryAsset({
        path: asset.descriptor.path,
        mimeType: asset.descriptor.mimeType,
        category: 'universal',
        bytes: asset.bytes,
        width: asset.descriptor.width,
        height: asset.descriptor.height,
      });
      cachedRefsBySha?.set(cacheKey, staged);
      refs.push(staged);
    }
  } else if (legacyTextures.length > 0) {
    for (const asset of legacyTextures) {
      const cacheKey = `texture:${asset.descriptor.path}:${asset.descriptor.sha256}`;
      const existing = cachedRefsBySha?.get(cacheKey);
      if (existing && await repo.readStagedDraftBinaryAsset(existing)) {
        refs.push(existing);
        continue;
      }
      const staged = await repo.stageDraftBinaryAsset({
        path: asset.descriptor.path,
        mimeType: asset.descriptor.mediaType,
        category: 'texture',
        bytes: asset.bytes,
      });
      cachedRefsBySha?.set(cacheKey, staged);
      refs.push(staged);
    }
  }

    await protectDraftAssetDigests(ownerId, leaseKey, refs.map(r=>r.digest));
    return {refs,leaseKey};
  } catch (error) {
    await releaseDraftAssetDigests(ownerId,leaseKey).catch(()=>undefined);
    throw error;
  }
}

export async function saveGameIdeDraftCheckpoint(
  ownerId: string,
  state: GameIdeDraftCheckpointState,
  expectedRevision = 0
): Promise<RecoveryCheckpoint<GameIdeDraftCheckpointState>> {
  const activityId = buildGameIdeDraftActivityId(state.integrationType, state.projectId);
  let previous: RecoveryCheckpoint<GameIdeDraftCheckpointState>|null;
  let saved: RecoveryCheckpoint<GameIdeDraftCheckpointState>;
  try {
    if(typeof indexedDB==='undefined')throw new Error('Durable recovery storage is unavailable.');
    previous = await getRecoveryCheckpoint<GameIdeDraftCheckpointState>(ownerId,'game_ide_draft',activityId);
    saved = await putRecoveryCheckpoint({
      ownerId, activityType:'game_ide_draft', activityId,
      schemaVersion:GAME_IDE_DRAFT_SCHEMA_VERSION, state, expectedRevision,
    });
  } catch(error) {
    if(state.assetLeaseKey) await releaseDraftAssetDigests(ownerId,state.assetLeaseKey).catch(()=>undefined);
    throw error;
  }
  // A generation lease is immutable and unique; releasing the superseded
  // generation cannot remove the new checkpoint's protection.
  const oldLease = previous?.state.assetLeaseKey;
  if(oldLease && /^draft-gen-[a-f0-9-]{36}$/.test(oldLease) && oldLease!==state.assetLeaseKey) {
    await releaseDraftAssetDigests(ownerId,oldLease).catch(()=>undefined);
  }
  return saved;
}

export async function deleteGameIdeDraftCheckpoint(
  ownerId: string,
  integrationType: GameIntegrationType,
  projectId?: string | null,
  expectedRevision?:number
): Promise<boolean> {
  // A caller that has not loaded the checkpoint must not delete a different
  // window's draft. Leave old unversioned leases intact for compatibility.
  if(expectedRevision===undefined)return false;
  const activityId = buildGameIdeDraftActivityId(integrationType, projectId);
  try {
    const previous=await getRecoveryCheckpoint<GameIdeDraftCheckpointState>(ownerId,'game_ide_draft',activityId);
    // Always check the expected revision in the transaction, including
    // missing rows. A different window may create a draft after this read.
    await deleteRecoveryCheckpoint(ownerId,'game_ide_draft',activityId,expectedRevision);
    const lease=previous?.state.assetLeaseKey;
    if(lease && /^draft-gen-[a-f0-9-]{36}$/.test(lease))
      await releaseDraftAssetDigests(ownerId,lease).catch(()=>undefined);
    return true;
  }catch{return false;}
}

export async function rehydrateIdeDraftBundle(params: {
  repo: StudyRepository;
  checkpoint: RecoveryCheckpoint<unknown>;
  expectedCategory: GameIntegrationType;
  currentModule?: GameModuleRecord | null;
}): Promise<RecoveredIdeDraftBundle | null> {
  const { repo, checkpoint, expectedCategory, currentModule } = params;
  if (checkpoint.schemaVersion !== GAME_IDE_DRAFT_SCHEMA_VERSION) throw new Error('Saved game draft has an unsupported version. It has been retained.');
  const state = sanitizeGameIdeDraftState(checkpoint.state, expectedCategory);
  if (!state || buildGameIdeDraftActivityId(state.integrationType,state.projectId)!==checkpoint.activityId) {
    throw new Error('Saved game draft is invalid. It has been retained for recovery.');
  }

  const universalAssets: UniversalDraftAsset[] = [];
  const legacyTextures: PreparedCandidateAsset[] = [];
  let missingAssetsError: string | null = null;

  for (const ref of state.stagedAssets) {
    try {
      const bytes = await repo.readStagedDraftBinaryAsset(ref);
      if (!bytes) {
        missingAssetsError = "Some draft assets are missing from local device storage.";
        continue;
      }
      if (ref.category === 'universal') {
        const validated = validateUniversalAssetBytes(ref.path, bytes, {
          strictSessionGlb: state.integrationType === 'study_session',
        });
        const hexDigest = ref.digest.replace(/^sha256:/, '');
        universalAssets.push(
          Object.freeze({
            descriptor: Object.freeze({
              path: validated.path,
              mimeType: validated.mimeType,
              category: validated.category,
              byteLength: validated.byteLength,
              sha256: hexDigest,
              ...(validated.width !== undefined ? { width: validated.width } : {}),
              ...(validated.height !== undefined ? { height: validated.height } : {}),
              referencedPaths: validated.referencedPaths,
            }),
            bytes: validated.bytes,
          })
        );
      } else {
        const cleanPath = validateAssetPath(ref.path);
        const mediaType =
          ref.mimeType === 'model/gltf-binary' ? ('model/gltf-binary' as const) : ('image/png' as const);
        legacyTextures.push(
          Object.freeze({
            descriptor: Object.freeze({
              path: cleanPath,
              mediaType,
              byteLength: bytes.byteLength,
              sha256: ref.digest.replace(/^sha256:/, ''),
            }),
            bytes,
          })
        );
      }
    } catch (err) {
      missingAssetsError = 'Some draft assets could not be verified. The original checkpoint is retained.';
    }
  }

  return {
    checkpoint: checkpoint as RecoveryCheckpoint<GameIdeDraftCheckpointState>,
    state,
    universalAssets: Object.freeze(universalAssets),
    legacyTextures: Object.freeze(legacyTextures),
    baselineChanged: hasModuleBaselineChanged(repo, state, currentModule),
    missingAssetsError,
  };
}

export async function loadGameIdeDraftCheckpoint(params: {
  ownerId: string;
  repo: StudyRepository;
  integrationType: GameIntegrationType;
  projectId?: string | null;
  currentModule?: GameModuleRecord | null;
}): Promise<RecoveredIdeDraftBundle | null> {
  const activityId = buildGameIdeDraftActivityId(params.integrationType, params.projectId);
  const cp = await getRecoveryCheckpoint<unknown>(params.ownerId, 'game_ide_draft', activityId);
  if (!cp) return null;
  return rehydrateIdeDraftBundle({
    repo: params.repo,
    checkpoint: cp,
    expectedCategory: params.integrationType,
    currentModule: params.currentModule,
  });
}

export async function findLatestCategoryIdeDraft(params: {
  ownerId: string;
  repo: StudyRepository;
  integrationType: GameIntegrationType;
}): Promise<RecoveredIdeDraftBundle | null> {
  const list = await listRecoveryCheckpoints<unknown>(params.ownerId, 'game_ide_draft');
  const prefix = `${params.integrationType}:`;
  for (const cp of list) {
    if (!cp.activityId.startsWith(prefix)) continue;
    const bundle = await rehydrateIdeDraftBundle({
      repo: params.repo,
      checkpoint: cp,
      expectedCategory: params.integrationType,
    });
    if (bundle) return bundle;
  }
  return null;
}
