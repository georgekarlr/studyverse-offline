import { backupImages, readImage, referencedImages, restoreImages, storeImages } from './studyImages';
import type { StudyImage } from '../types/study';
import {isSupportedRuntime} from '../marketplace/runtimeLimits';
import {hasAppliedAdventureReceipt} from '../engine/runtime/adventureReceiptCheckpoint';
import {computeAdventureRewardSummary,MAX_ADVENTURE_ACTIVITY_ITEMS} from '../engine/runtime/adventureController';
import {assertAdventureRunnableRecord,parseAdventureRunnableApp} from '../engine/runtime/adventureRunnableImport';
import {buildSavedAdventureRunnableApp} from '../engine/runtime/adventureRunnableBuilder';
import type { Database } from 'sql.js';
import { assertOrdinaryModuleMutation, isProtectedMarketplaceModuleId } from '../marketplace/managedLifecycle';
import { assertOrdinaryBackupAssetIdentity, assertOrdinaryBackupStorage, ordinaryModuleSql, managedProjectionFromSql, managedProjectionIntegritySql, hasConsistentManagedProjection } from '../marketplace/ordinaryStorageBoundary';
import { BUILTIN_GAME_MODULES, ALL_ITEM_TYPES } from '../engine/gameRegistry';
import { assertValidModuleAuthoringSupportedTypes } from '../engine/gameIdePolicy';
import {validateSessionSupportedTypes} from '../engine/runtime/sessionAuthoring';
import {isSessionFrameworkSupported,isSessionEntryPath,isSessionSourcePath} from '../engine/runtime/sessionFrameworkPolicy';
import {buildSessionSandboxDocument} from '../engine/runtime/sessionSandboxDocument';
import {assertSessionSourceFiles,assertSessionBackupModule,assertSessionRunnableRecord,uninstalledSessionBackupLibrary} from '../engine/runtime/sessionSourceValidation';
import {parseSessionRequirements,serializeSessionRequirements} from '../engine/runtime/sessionCompatibility';
import {parseSessionRunnableApp,verifyParsedSessionRunnableAssets} from '../engine/runtime/sessionRunnableImport';
import {buildSavedSessionRunnableApp} from '../engine/runtime/sessionRunnableBuilder';
import { isAdventureEntryPath, isAdventureFrameworkSupported, isAdventureSourcePath } from '../engine/runtime/adventureFrameworkPolicy';
import { validateAdventureSupportedTypes } from '../engine/runtime/adventureAuthoring';
import { buildAdventureSandboxDocument } from '../engine/runtime/adventureSandboxDocument';
import { assertIndependentRunnableRecord, parseIndependentRunnableApp } from '../engine/runtime/independentRunnableImport';
import { buildSavedIndependentRunnableApp } from '../engine/runtime/independentRunnableBuilder';
import { isIndependentEntryPath, isIndependentFrameworkSupported, isIndependentSourcePath } from '../engine/runtime/independentFrameworkPolicy';
import { validateIndependentSupportedTypes } from '../engine/runtime/independentAuthoring';
import { buildIndependentSandboxDocument } from '../engine/runtime/independentSandboxDocument';
import {
  encodeGameSaveState,
  GAME_SAVE_LIMITS,
  normalizeGameSaveScope,
  normalizeSaveStateVersion,
  utf8ByteLength,
} from '../engine/runtime/gameSaveCodec';
import type {
  GameSaveIntegrationType,
  GameSavePort,
  GameSaveRecord,
  GameSaveResetResult,
  GameSaveScope,
  GameSaveSummary,
  GameSaveWriteInput,
  GameSaveWriteResult,
} from '../engine/runtime/gameSaveTypes';
import { ACTIVITY_RECEIPT_LIMITS, decodeStoredGameSaveRow, SqliteGameSavePort } from './gameSaveService';
import {
  filterModulesByIntegrationType,
  getGameIntegrationDescriptor,
  isIntegrationTypeEnabled,
  parseGameIntegrationType,
  resolveStoredGameIntegrationType,
} from '../engine/gameIntegrationTypes';
import { isActiveStudyItemType } from '../types/study';
const ACTIVE_TYPES_SQL = ALL_ITEM_TYPES.map(type => "'" + type + "'").join(',');
import { parsePortableGamePackage, type PortableGamePackage } from '../engine/portableGamePackage';
import type {
  ActivityCompletionReceipt,
  AdventureRewardSummary,
  CanonicalStudyItem,
  EvaluatorStrategy,
  FullLibraryBackup,
  GameFrameworkId,
  GameId,
  GameIntegrationType,
  GameModuleRecord,
  GameResultRecord,
  GameSessionRecord,
  ItemProgressSummary,
  ItemRevision,
  SessionRequirements,
  SetProgressSummary,
  StudyAttemptRecord,
  StudyItemRecord,
  StoredStudyItemRecord,
  StoredStudyItemType,
  StoredEvaluatorStrategy,
  StoredStudyItem,
  StoredGameModuleRecord,
  StudyItemType,
  StudyModeType,
  StudySessionRecord,
  StudySet,
  StudySetWithItems,
  UserPreferences,
} from '../types/study';
import { LIBRARY_IDB_NAME, LocalLibraryConflictError, type OfflineSqliteDatabase } from './sqliteDatabase';
import { openStorageCleanup, type StorageCategory } from './storageCleanup';
import type {OwnedGame} from '../marketplace/domain';
import {withManagedLifecycleLock,withLibraryRestoreCoordination} from '../marketplace/lifecycleLock';
import { getAssetReference } from './projectAssetRecords';
import { DRAFT_TEXTURE_LIMITS } from '../engine/runtime/draftTextureAssets';
import { prepareSavedNativeWebGlAssets } from '../engine/runtime/nativeWebGlPreview';
import { prepareStandardStudyRuntime } from '../engine/runtime/prepareRuntime';
import {buildPreparedRunnableApp,localEngineForModule,localEngineForProject,moduleRequiredBundleIds,prepareLocalEngineSource,projectRequiredBundleIds} from '../engine/runtime/localEngineProject';
import { validateRunnableTextureApp } from '../engine/runnableTextureApp';
import { parseRunnableAppHtml } from '../engine/runnableAppBuilder';
import { normalizeProjectFiles, validateProjectFiles } from '../engine/multiFileBundler';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import type { AssetRevision } from './assetRevisionStore';
import type { AssetBudget, CandidateAssetInput } from '../engine/runtime/assetPreflight';
import { prepareCandidateAssetBytes, validateAssetPath } from '../engine/runtime/assetPreflight';
import { decodeAssetLibraryBackup, serializeAssetLibraryBackup, uninstalledAssetBackupLibrary, type AssetLibraryBackupLimits, type RestoredAssetProject } from '../engine/runtime/assetLibraryBackup';
import { prepareSessionAssetCandidate, assertSessionAssetCandidate } from '../engine/runtime/sessionAssetPreparation';
import { SESSION_ASSET_LIMITS } from '../engine/runtime/sessionAssetInspection.js';
import { assertUniversalBackupSize, decodeUniversalLibraryBackup, encodeUniversalBackupProject, UNIVERSAL_LIBRARY_BACKUP_MAX_ASSET_BYTES } from '../engine/runtime/universalLibraryBackup';
import {
  buildBackupZipArchiveBlob,
  buildOfflinePackageZipBlob,
  readBackupZipArchive,
  readOfflinePackageZip,
  type BackupZipUniversalProject,
  type OfflinePackageManifest,
  type ZipReadableBlob,
} from '../engine/runtime/offlinePackageArchive';
import { UNIVERSAL_SESSION_DRAFT_BUDGET, type UniversalDraftAsset } from '../engine/runtime/assets/universalSessionDraft';
import type { PreparedCandidateAsset } from '../engine/runtime/assetPreflight';
import { decodeStaticPng } from '../engine/runtime/staticPngDecode.js';
import { createDefaultContentObjectBackend, IndexedDbChunkContentBackend, OpfsContentObjectBackend, type ContentObjectBackend } from './projectContent/contentStore';
import { requestPersistentStorage, assertQuotaForStagedBytes } from './projectContent/quotaManager';
import { getUniversalAssetFormatSpec, validateAssetReferenceGraph, validateUniversalAssetBatchAsync } from '../engine/runtime/assets/assetFormatRegistry';
import {
  collectReferencedAssetDigests,
  commitUniversalAssetManifest,
  getStorageQuotaReport,
  migrateLegacyVanillaRevisions,
  readUniversalAssetManifest,
  recoverIncompleteAssetMigrations,
  runSafeAssetGarbageCollection,
  stageVerifiedUniversalAssets,
  type AssetGarbageCollectionResult,
  type StorageQuotaReport,
  type UniversalAssetCommitInput,
  type UniversalAssetManifest,
} from './projectContent/migrationJournal';
import { recordWorkspaceAssetDigests } from './projectContent/casLeaseRegistry';

import {assertAdventureBackupModule,assertIndependentBackupModule,decodeSaveLibraryBackup,serializeSaveLibraryBackup,type SaveLibraryRecords} from '../engine/runtime/gameSaveLibraryBackup';

export interface RecordAdventureActivityCompletionInput {
  readonly activityId: string;
  readonly moduleId: string;
  readonly expectedLaunchToken?:string;
  readonly completionFingerprint: string;
  readonly studySetId: string;
  readonly startedAt: string;
  readonly completedAt?: string;
  readonly summary: AdventureRewardSummary;
  readonly attempts: Array<{
    studySetId?: string;
    studyItemId: string;
    itemType: StudyItemType;
    strategy: EvaluatorStrategy;
    userResponse: unknown;
    isCorrect: boolean;
    isCompletionOnly: boolean;
    score: number;
  }>;
}

export interface SaveCustomGameModuleInput {
    id?: string;
    name: string;
    bundle_name?: string | null;
    description: string;
    game_type?: GameIntegrationType;
    framework?: GameFrameworkId;
    supported_types: StudyItemType[];
    installed: boolean;
    source_code: string;
    files?: Array<{ path: string; content: string }>;
    entry_file?: string;
    state_version?: number;
    session_requirements?: SessionRequirements | null;
}
export interface ProjectAssetSaveToken {
  readonly moduleId:string;
  readonly sourceSignature:string;
  readonly assetRevision:string|null;
  /** Separate fence for authoritative quota-backed assets (not legacy migration mirrors). */
  readonly universalRevision?:string;
}

function projectSaveToken(db:Database,moduleId:string):ProjectAssetSaveToken|null {
  if(isProtectedMarketplaceModuleId(db,moduleId))return null;
  const row=queryOne(db,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
  if(!row)return null;
  const assetRevision=getAssetReference(db,moduleId);
  const universalRevision=assetRevision?undefined:readUniversalAssetManifest(db,moduleId)?.revision;
  return {moduleId,sourceSignature:JSON.stringify(row),assetRevision,...(universalRevision?{universalRevision}:{})};
}
export function sameProjectSaveToken(a:ProjectAssetSaveToken|null,b:ProjectAssetSaveToken|null):boolean {
  return a===null||b===null?a===b:a.moduleId===b.moduleId&&a.sourceSignature===b.sourceSignature&&a.assetRevision===b.assetRevision&&a.universalRevision===b.universalRevision;
}
function computeAdventureLaunchToken(row: Record<string, unknown>, assetRevision: string | null): string {
  return JSON.stringify({
    id: row.id,
    game_type: row.game_type,
    installed: row.installed,
    framework: row.framework,
    supported_types_json: row.supported_types_json,
    is_compiled_app: row.is_compiled_app ?? 0,
    compiled_html: row.compiled_html ?? null,
    source_code: row.source_code ?? '',
    files_json: row.files_json ?? null,
    entry_file: row.entry_file ?? null,
    state_version: row.state_version ?? 1,
    assetRevision,
  });
}

function getEffectiveAssetRevisionToken(db: Database, moduleId: string): string | null {
  return getAssetReference(db, moduleId) ?? readUniversalAssetManifest(db, moduleId)?.revision ?? null;
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function queryAll<T extends Record<string, unknown>>(
  db: Database,
  sql: string,
  params: (string | number | null)[] = []
): T[] {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return rows;
}

function queryOne<T extends Record<string, unknown>>(
  db: Database,
  sql: string,
  params: (string | number | null)[] = []
): T | null {
  const rows = queryAll<T>(db, sql, params);
  return rows[0] ?? null;
}

function rowToStudySet(row: Record<string, unknown>): StudySet {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    subject: String(row.subject ?? 'General'),
    tags: JSON.parse(String(row.tags_json ?? '[]')) as string[],
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    last_studied_at: row.last_studied_at ? String(row.last_studied_at) : null,
  };
}

function rowToStoredStudyItem(row: Record<string, unknown>): StoredStudyItemRecord {
  const data = JSON.parse(String(row.data_json)) as StoredStudyItem;
  return {
    id: String(row.id),
    study_set_id: String(row.study_set_id),
    position: Number(row.position),
    item_type: String(row.item_type) as StoredStudyItemType,
    data,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function rowToStudyItem(row: Record<string, unknown>): StudyItemRecord {
  const stored = rowToStoredStudyItem(row);
  if (!isActiveStudyItemType(stored.item_type) || !isActiveStudyItemType(stored.data.item_type) || stored.item_type !== stored.data.item_type) throw new Error('Unsupported saved study item.');
  return stored as StudyItemRecord;
}

function normalizeFramework(value: unknown): GameFrameworkId {
  if (value === undefined || value === null || value === '' || value === 'vanilla') {
    return 'vanilla';
  }
  throw new Error(
    `Unsupported game framework "${String(value)}". Only Vanilla JavaScript modules are supported.`
  );
}

function normalizeModuleFiles(
  _framework: GameFrameworkId,
  sourceCode: string,
  rawFilesJson: unknown,
  rawEntryFile: unknown
): { files: Array<{ path: string; content: string }>; entry_file: string; source_code: string } {
  const defaultEntry = 'src/main.js';

  let parsedFiles: Array<{ path: string; content: string }> = [];
  if (typeof rawFilesJson === 'string' && rawFilesJson.trim().length > 0) {
    try {
      const candidate = JSON.parse(rawFilesJson) as unknown;
      if (Array.isArray(candidate)) {
        parsedFiles = candidate
          .filter(
            (f): f is { path: string; content: string } =>
              Boolean(f) &&
              typeof f === 'object' &&
              typeof (f as { path?: unknown }).path === 'string' &&
              typeof (f as { content?: unknown }).content === 'string'
          )
          .map((f) => ({ path: f.path.trim(), content: f.content }))
          .filter((f) => f.path.length > 0);
      }
    } catch {
      parsedFiles = [];
    }
  }

  if (parsedFiles.length === 0 && sourceCode.trim().length > 0) {
    parsedFiles = [{ path: defaultEntry, content: sourceCode }];
  }

  const candidateEntry =
    typeof rawEntryFile === 'string' && rawEntryFile.trim().length > 0
      ? rawEntryFile.trim()
      : defaultEntry;
  const resolvedEntry = parsedFiles.some((f) => f.path === candidateEntry)
    ? candidateEntry
    : parsedFiles[0]?.path ?? candidateEntry;
  const entryContent = parsedFiles.find((f) => f.path === resolvedEntry)?.content ?? sourceCode;

  return {
    files: parsedFiles,
    entry_file: resolvedEntry,
    source_code: entryContent,
  };
}

function rowToGameModule(row: Record<string, unknown>): GameModuleRecord {
  const gameType = resolveStoredGameIntegrationType(row.game_type);
  const framework = normalizeFramework(row.framework);
  const isBuiltin = Number(row.is_builtin) === 1;
  const isCompiledApp = !isBuiltin && Number(row.is_compiled_app ?? 0) === 1;
  const portablePackage = isCompiledApp && typeof row.portable_package === 'string'
    ? row.portable_package : undefined;
  const compiledHtml = isCompiledApp && !portablePackage && row.compiled_html
    ? String(row.compiled_html) : undefined;
  const rawSource = String(row.source_code ?? '');
  const normalized =
    isBuiltin || isCompiledApp
      ? { files: [], entry_file: undefined, source_code: isBuiltin ? rawSource : '' }
      : normalizeModuleFiles(framework, rawSource, row.files_json, row.entry_file);
  const rawStateVersion =
    row.state_version !== undefined && row.state_version !== null ? Number(row.state_version) : 1;
  const includeStateVersion =
    gameType === 'study_adventure' || gameType === 'independent' || rawStateVersion > 1;
  let sessionRequirements: SessionRequirements | undefined;
  if (gameType === 'study_session' && typeof row.session_requirements_json === 'string' && row.session_requirements_json.trim()) {
    sessionRequirements = parseSessionRequirements(JSON.parse(row.session_requirements_json));
  }

  return {
    id: String(row.id),
    name: String(row.name),
    bundle_name: row.bundle_name ? String(row.bundle_name) : null,
    description: String(row.description ?? ''),
    game_type: gameType,
    framework,
    supported_types: String(row.id)==='standard' ? [...ALL_ITEM_TYPES] : (JSON.parse(String(row.supported_types_json ?? '[]')) as unknown[]).filter(isActiveStudyItemType),
    installed: Number(row.installed) === 1,
    is_builtin: isBuiltin,
    is_compiled_app: isCompiledApp,
    compiled_html: compiledHtml,
    portable_package: portablePackage,
    source_code: normalized.source_code,
    files: isBuiltin || isCompiledApp ? undefined : normalized.files,
    entry_file: normalized.entry_file,
    ...(includeStateVersion ? { state_version: rawStateVersion } : {}),
    ...(sessionRequirements ? { session_requirements: sessionRequirements } : {}),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

const RETIRED_BUILTIN_IDS = new Set(['car_parking', 'racing', 'pow_jump_shot', 'boat_taker']);

function insertMissingBuiltinGameModules(db: Database, now: string): void {
  for (const mod of BUILTIN_GAME_MODULES) {
    db.run(
      `INSERT OR IGNORE INTO game_modules (
        id, name, bundle_name, description, game_type, framework, supported_types_json,
        installed, is_builtin, source_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [mod.id, mod.name, mod.bundle_name, mod.description, mod.game_type, mod.framework,
        JSON.stringify(mod.supported_types), mod.installed ? 1 : 0, 1, mod.source_code, now, now]
    );
  }
}

const portableModuleId = (game: PortableGamePackage): string => `online_${game.gameId}_v${game.version}`;

export class StudyRepository {
  private contentStorePromise: Promise<ContentObjectBackend> | null = null;

  constructor(
    private readonly sqlite: OfflineSqliteDatabase,
    private readonly contentBackendOverride?: ContentObjectBackend
  ) {}

  /** Marketplace persistence stays scoped to the same mounted account workspace.
   * Lazy import keeps existing local game and startup paths independent.
   */
  async openMarketplaceLocalStore(owner: string) {
    const { MarketplaceLocalStore } = await import('../marketplace/localStore');
    return new MarketplaceLocalStore(this.sqlite, owner);
  }

  /** Metadata-only access for the managed launch boundary, never the IDE catalog.
   * Runtime bytes are resolved separately by the account-scoped launch service.
   */
  getManagedLaunchProjection(owner: string, moduleId: string): GameModuleRecord | null {
    if(this.sqlite.workspaceId!==LIBRARY_IDB_NAME+':account:'+owner)return null;
    const row=queryOne(this.sqlite.raw,`SELECT g.* ${managedProjectionFromSql}
      WHERE g.id=? AND m.account_id=? AND ${managedProjectionIntegritySql}`,[moduleId,owner]);
    if(!row)return null;
    return rowToGameModule(row);
  }

  /** Selection metadata only, scoped to the active account and cached entitlement.
   * Launch still requires the existing account access policy and runtime validation.
   * Never include these projections in editable catalogs or backups. */
  listAuthorizedManagedSelections(owner:string, purpose:'launch'|'studySetup'='launch'):GameModuleRecord[]{
    if(this.sqlite.workspaceId!==LIBRARY_IDB_NAME+':account:'+owner)return [];
    const db=this.sqlite.raw;
    const cache=queryOne(db,"SELECT items_json FROM marketplace_metadata_cache WHERE account_id=? AND kind='owned'",[owner]);
    if(!cache)return [];
    let owned:OwnedGame[];
    try{const parsed=JSON.parse(String(cache.items_json));if(!Array.isArray(parsed))return [];owned=parsed;}catch{return [];}
    const allowed=new Map(owned.filter(g=>g&&g.accountId===owner&&g.entitlement==='active'&&(g.availability==='available'||g.availability==='deleted')).map(g=>[g.publicationId,g]));
    return queryAll(db,'SELECT module_id,publication_id,category,runtime_format,revision,sha256,byte_length FROM marketplace_installations WHERE account_id=? ORDER BY installed_at DESC',[owner]).flatMap(row=>{
      const game=allowed.get(String(row.publication_id));
      if(!game||game.category!==row.category)return [];
      if(row.runtime_format!=='html-v1'&&row.runtime_format!=='binary-v1')return [];
      if(!isSupportedRuntime({format:row.runtime_format,revision:Number(row.revision),sha256:String(row.sha256),byteLength:Number(row.byte_length)}))return [];
      const module=this.getManagedLaunchProjection(owner,String(row.module_id));
      if(!module||module.game_type!==game.category)return [];
      // Setup passes only the installation ID into playback. Keep the launch
      // projection identical to the validated manifest for its integrity check.
      const title=game.metadata?.title;
      if(purpose==='studySetup' && typeof title==='string' && title.trim())
        return [{...module,name:title.trim()}];
      return [module];
    });
  }

  /** Also recognizes damaged registry/installation identities, not only the
   * reserved prefix. These must not fall through to ordinary playback. */
  isProtectedGameModule(moduleId:string):boolean{
    return isProtectedMarketplaceModuleId(this.sqlite.raw,moduleId);
  }

  /** Guard generation-specific recovery writes; never allow an old module ID
   * to be silently interpreted as a new installation. */
  assertManagedRecoveryCurrent(owner:string,moduleIds:readonly string[]):void {
    for(const id of new Set(moduleIds)){
      if(!isProtectedMarketplaceModuleId(this.sqlite.raw,id))continue;
      if(!this.getManagedLaunchProjection(owner,id))throw new Error('The managed game changed. Reopen the current installation.');
    }
  }

  async assertManagedWorkspaceDurable(owner:string):Promise<void>{
    if(this.sqlite.workspaceId!==LIBRARY_IDB_NAME+':account:'+owner)throw new Error('Account workspace changed.');
    await this.sqlite.assertDurableSnapshotCurrent();
  }

  /** Serialize the external recovery transaction with managed generation
   * retirement, including in different tabs. Normal local-game writers
   * retain their existing path. */
  async withManagedRecoveryWrite<T>(owner:string,moduleIds:readonly string[],write:()=>Promise<T>):Promise<T>{
    if(!moduleIds.some(id=>isProtectedMarketplaceModuleId(this.sqlite.raw,id)))return write();
    return withManagedLifecycleLock(owner,'shared',async()=>{
      await this.assertManagedWorkspaceDurable(owner);
      this.assertManagedRecoveryCurrent(owner,moduleIds);
      return write();
    });
  }

  private async getContentObjectBackend(): Promise<ContentObjectBackend> {
    if (this.contentBackendOverride) return this.contentBackendOverride;
    if (!this.contentStorePromise) {
      this.contentStorePromise = createDefaultContentObjectBackend();
    }
    return this.contentStorePromise;
  }

  private async syncWorkspaceCasLeases(): Promise<void> {
    try {
      const referenced = collectReferencedAssetDigests(this.sqlite.raw);
      await recordWorkspaceAssetDigests(this.sqlite.workspaceId, referenced);
    } catch {
      // Best-effort lease sync; GC fails safe if origin lease registry is unreachable
    }
  }

  async initializeUniversalAssetStorage(): Promise<void> {
    const contentStore = await this.getContentObjectBackend();
    if (!this.contentBackendOverride && contentStore.backendKind === 'memory') return;
    await recoverIncompleteAssetMigrations({ sqlite: this.sqlite, contentStore });
    const migration = await migrateLegacyVanillaRevisions({
      sqlite: this.sqlite,
      contentStore,
      readLegacyRevision: async (moduleId) => {
        try {
          return await this.sqlite.readProjectAssets(moduleId, DRAFT_TEXTURE_LIMITS.assets);
        } catch {
          return this.sqlite.readProjectAssets(moduleId, SESSION_ASSET_LIMITS.assets);
        }
      },
    });
    await this.syncWorkspaceCasLeases();
    const manifests = this.sqlite.raw.exec('SELECT COUNT(*) FROM project_asset_manifests')[0]?.values[0]?.[0];
    if (Number(manifests ?? 0) > 0 || migration.migrated.length > 0) {
      void requestPersistentStorage();
    }
  }

  getUniversalAssetManifest(moduleId: string): UniversalAssetManifest | null {
    if(isProtectedMarketplaceModuleId(this.sqlite.raw,moduleId))return null;
    const manifest = readUniversalAssetManifest(this.sqlite.raw, moduleId);
    const legacy = getAssetReference(this.sqlite.raw,moduleId);
    // Never serve a stale migration mirror over a newer legacy revision.
    return manifest && (!legacy || legacy === manifest.revision) ? manifest : null;
  }

  async saveUniversalProjectAssets(
    moduleId: string,
    expectedRevision: string | null,
    assets: readonly UniversalAssetCommitInput[]
  ): Promise<UniversalAssetManifest> {
    const row = queryOne(
      this.sqlite.raw,
      'SELECT id, game_type, framework, files_json, entry_file, source_code, is_builtin, is_compiled_app FROM game_modules WHERE id = ?',
      [moduleId]
    );
    if (!row || Number(row.is_builtin) === 1 || Number(row.is_compiled_app) === 1) {
      throw new Error('Choose an editable saved project before saving binary assets.');
    }
    const framework = normalizeFramework(row.framework);
    const legacyRef = getAssetReference(this.sqlite.raw, moduleId);
    if (legacyRef && framework !== 'vanilla') {
      throw new Error('Non-Vanilla legacy binary assets cannot be converted.');
    }
    const normalized = normalizeModuleFiles(
      framework,
      String(row.source_code ?? ''),
      row.files_json,
      row.entry_file
    );
    const textPaths = new Set(
      [...normalized.files.map((file) => file.path), normalized.entry_file].map((path) =>
        path.toLowerCase()
      )
    );
    const sourceToken = this.getProjectAssetSaveToken(moduleId);
    if (!sourceToken) throw new LocalLibraryConflictError();
    const totalBytes = assets.reduce((sum, asset) => sum + asset.bytes.byteLength, 0);
    await assertQuotaForStagedBytes(totalBytes);
    const normalizedAssets = assets.map((asset) => {
      const normalizedPath = validateAssetPath(asset.path);
      if (textPaths.has(normalizedPath.toLowerCase())) {
        throw new Error(`Asset path "${normalizedPath}" collides with a project source file.`);
      }
      return { path: normalizedPath, bytes: asset.bytes };
    });
    const checkedAssets = await validateUniversalAssetBatchAsync(normalizedAssets, {
      strictSessionGlb: row.game_type === 'study_session',
    });
    validateAssetReferenceGraph(checkedAssets);
    const validatedAssets = checkedAssets.map(asset => ({
      path: asset.path, mimeType: asset.mimeType, bytes: asset.bytes,
      width: asset.width, height: asset.height,
    }));
    const contentStore = await this.getContentObjectBackend();
    if (!this.contentBackendOverride && contentStore.backendKind === 'memory') {
      throw new Error('Persistent binary storage is unavailable. Assets have not been saved.');
    }
    const existingManifest = readUniversalAssetManifest(this.sqlite.raw, moduleId);

    let manifest: UniversalAssetManifest;
    if (legacyRef) {
      if (expectedRevision !== null && expectedRevision !== legacyRef) {
        throw new LocalLibraryConflictError();
      }
      const nextRevision = crypto.randomUUID();
      const stagedManifest = await stageVerifiedUniversalAssets({
        contentStore,
        moduleId,
        targetRevision: nextRevision,
        assets: validatedAssets,
        reuseFromManifest: existingManifest,
      });
      const serialized = JSON.stringify(stagedManifest);
      const journalId = `amj_${crypto.randomUUID()}`;
      await this.sqlite.deleteProjectWithAssets(moduleId, legacyRef, (db) => {
        const currentRow = queryOne(db, 'SELECT * FROM game_modules WHERE id = ?', [moduleId]);
        if (!currentRow || JSON.stringify(currentRow) !== sourceToken.sourceSignature) {
          throw new LocalLibraryConflictError();
        }
        db.run('UPDATE game_modules SET installed = 0, updated_at = ? WHERE id = ?', [stagedManifest.updatedAt, moduleId]);
        if (stagedManifest.entries.length === 0) {
          db.run('DELETE FROM project_asset_manifests WHERE module_id = ?', [moduleId]);
        } else {
          db.run(
            `INSERT INTO project_asset_manifests
              (module_id, revision, manifest_json, total_bytes, file_count, storage_backend, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(module_id) DO UPDATE SET
               revision = excluded.revision,
               manifest_json = excluded.manifest_json,
               total_bytes = excluded.total_bytes,
               file_count = excluded.file_count,
               storage_backend = excluded.storage_backend,
               updated_at = excluded.updated_at`,
            [
              moduleId,
              nextRevision,
              serialized,
              stagedManifest.totalBytes,
              stagedManifest.entries.length,
              stagedManifest.storageBackend,
              stagedManifest.updatedAt,
            ]
          );
        }
        db.run(
          `INSERT INTO asset_migration_journal
            (id, module_id, source_revision, target_revision, state, staged_digests_json, grace_until, error_text, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'committed', ?, NULL, NULL, ?, ?)`,
          [
            journalId,
            moduleId,
            legacyRef,
            nextRevision,
            JSON.stringify(stagedManifest.entries.map((e) => e.digest)),
            stagedManifest.updatedAt,
            stagedManifest.updatedAt,
          ]
        );
      });
      manifest = stagedManifest;
    } else {
      manifest = await commitUniversalAssetManifest({
        sqlite: this.sqlite,
        contentStore,
        moduleId,
        expectedRevision,
        deleteWhenEmpty: true,
        reuseFromManifest: existingManifest,
        assets: validatedAssets,
        assertSourceCompatibility: (db) => {
          if (!sameProjectSaveToken(projectSaveToken(db, moduleId), sourceToken)) throw new LocalLibraryConflictError();
          db.run('UPDATE game_modules SET installed=0,updated_at=? WHERE id=?', [new Date().toISOString(), moduleId]);
        },
      });
    }

    await this.syncWorkspaceCasLeases();
    if (validatedAssets.length > 0) {
      void requestPersistentStorage();
    }
    return manifest;
  }

  async readUniversalProjectAssetBytes(
    moduleId: string,
    assetPath: string,
    expected?: { revision: string; digest: string }
  ): Promise<Uint8Array | null> {
    const manifest = this.getUniversalAssetManifest(moduleId);
    if (!manifest) return null;
    const normalizedPath = assetPath.trim().replace(/^\/+/, '');
    const entry = manifest.entries.find((item) => item.path === normalizedPath);
    if (!entry) return null;
    if (expected && (manifest.revision !== expected.revision || entry.digest !== expected.digest)) {
      throw new LocalLibraryConflictError();
    }
    let contentStore = await this.getContentObjectBackend();
    // A browser may gain or lose OPFS access after the manifest was committed.
    // Read from the recorded backend, never silently substitute a different store.
    if (!this.contentBackendOverride && contentStore.backendKind !== manifest.storageBackend) {
      if (manifest.storageBackend === 'indexeddb') contentStore = new IndexedDbChunkContentBackend();
      else if (manifest.storageBackend === 'opfs') contentStore = new OpfsContentObjectBackend();
      else throw new Error('Persistent asset backend is unavailable.');
    }
    const bytes = await contentStore.getBytes(entry.digest);
    if (bytes && bytes.byteLength !== entry.byteLength) throw new Error('Stored asset byte length mismatch.');
    const current=this.getUniversalAssetManifest(moduleId);
    if(!current||current.revision!==manifest.revision||current.storageBackend!==manifest.storageBackend
      ||!current.entries.some(e=>e.path===entry.path&&e.digest===entry.digest&&e.byteLength===entry.byteLength)) {
      throw new LocalLibraryConflictError();
    }
    return bytes;
  }

  async readUniversalProjectAssetRange(
    moduleId: string,
    assetPath: string,
    range: { offset: number; length: number },
    expected?: { revision: string; digest: string }
  ): Promise<Uint8Array | null> {
    const manifest = this.getUniversalAssetManifest(moduleId);
    if (!manifest) return null;
    const normalizedPath = assetPath.trim().replace(/^\/+/, '');
    const entry = manifest.entries.find((item) => item.path === normalizedPath);
    if (!entry) return null;
    if (expected && (manifest.revision !== expected.revision || entry.digest !== expected.digest)) {
      throw new LocalLibraryConflictError();
    }
    if (!Number.isSafeInteger(range.offset) || range.offset < 0 || !Number.isSafeInteger(range.length) || range.length <= 0) {
      throw new Error('Invalid asset range request.');
    }
    if (range.offset > entry.byteLength - range.length) {
      throw new Error('Requested asset range exceeds asset bounds.');
    }
    let contentStore = await this.getContentObjectBackend();
    if (!this.contentBackendOverride && contentStore.backendKind !== manifest.storageBackend) {
      if (manifest.storageBackend === 'indexeddb') contentStore = new IndexedDbChunkContentBackend();
      else if (manifest.storageBackend === 'opfs') contentStore = new OpfsContentObjectBackend();
      else throw new Error('Persistent asset backend is unavailable.');
    }
    if (typeof contentStore.getByteRange !== 'function' ||
        typeof contentStore.supportsVerifiedRanges !== 'function' ||
        !(await contentStore.supportsVerifiedRanges(entry.digest))) {
      throw new Error('Verified asset range unsupported; use full asset delivery.');
    }
    const bytes = await contentStore.getByteRange(entry.digest, range.offset, range.length);
    if (bytes && bytes.byteLength !== range.length) {
      throw new Error('Stored asset range byte length mismatch.');
    }
    const current=this.getUniversalAssetManifest(moduleId);
    if(!current||current.revision!==manifest.revision||current.storageBackend!==manifest.storageBackend
      ||!current.entries.some(e=>e.path===entry.path&&e.digest===entry.digest&&e.byteLength===entry.byteLength)) {
      throw new LocalLibraryConflictError();
    }
    return bytes;
  }

  async stageDraftBinaryAsset(input: {
    path: string;
    mimeType: string;
    category: 'texture' | 'universal';
    bytes: Uint8Array;
    width?: number;
    height?: number;
  }): Promise<{
    path: string;
    mimeType: string;
    category: 'texture' | 'universal';
    byteLength: number;
    digest: string;
    storageBackend: ContentObjectBackend['backendKind'];
    width?: number;
    height?: number;
  }> {
    const contentStore = await this.getContentObjectBackend();
    await assertQuotaForStagedBytes(input.bytes.byteLength);
    const put = await contentStore.putBytes(input.bytes);
    return {
      path: input.path,
      mimeType: input.mimeType,
      category: input.category,
      byteLength: put.byteLength,
      digest: put.digest,
      storageBackend: contentStore.backendKind,
      ...(input.width !== undefined ? { width: input.width } : {}),
      ...(input.height !== undefined ? { height: input.height } : {}),
    };
  }

  async readStagedDraftBinaryAsset(ref: {
    path: string;
    byteLength: number;
    digest: string;
    storageBackend?: 'opfs' | 'indexeddb' | 'memory';
  }): Promise<Uint8Array | null> {
    let contentStore = await this.getContentObjectBackend();
    if (
      ref.storageBackend &&
      !this.contentBackendOverride &&
      contentStore.backendKind !== ref.storageBackend
    ) {
      if (ref.storageBackend === 'indexeddb') contentStore = new IndexedDbChunkContentBackend();
      else if (ref.storageBackend === 'opfs') contentStore = new OpfsContentObjectBackend();
    }
    const bytes = await contentStore.getBytes(ref.digest);
    if (!bytes) return null;
    if (bytes.byteLength !== ref.byteLength) {
      throw new Error(`Staged draft asset "${ref.path}" failed byte-length verification.`);
    }
    return bytes;
  }

  async getStorageQuotaReport(): Promise<StorageQuotaReport> {
    const contentStore = await this.getContentObjectBackend();
    return getStorageQuotaReport(this.sqlite.raw, contentStore);
  }

  async runAssetCacheGarbageCollection(): Promise<AssetGarbageCollectionResult> {
    await this.syncWorkspaceCasLeases();
    const contentStore = await this.getContentObjectBackend();
    return runSafeAssetGarbageCollection({
      sqlite: this.sqlite,
      contentStore,
      workspaceId: this.sqlite.workspaceId,
    });
  }

  async ensureBuiltinGameModules(): Promise<void> {
    const missing = BUILTIN_GAME_MODULES.some((mod) =>
      !queryOne(this.sqlite.raw, 'SELECT id FROM game_modules WHERE id = ?', [mod.id])
    );
    if (!missing) return;
    await this.sqlite.runInTransaction((db) => insertMissingBuiltinGameModules(db, new Date().toISOString()));
  }

  // Archived built-ins and incompatible/corrupt rows are never offered to the runtime.
  // Report corrupt rows separately so one bad game cannot make the study library
  // or backup recovery controls unreachable. Do not modify the saved rows.
  getGameModuleCatalog(): { modules: GameModuleRecord[]; issues: string[] } {
    const rows = queryAll(
      this.sqlite.raw,
      `SELECT * FROM game_modules WHERE ${ordinaryModuleSql('game_modules.id')} ORDER BY is_builtin DESC, created_at ASC`
    );
    const modules: GameModuleRecord[] = [];
    const issues: string[] = [];
    for (const row of rows) {
      try {
        if (Number(row.is_builtin) === 1 && RETIRED_BUILTIN_IDS.has(String(row.id))) continue;
        const mod = rowToGameModule(row);
        if (!isIntegrationTypeEnabled(mod.game_type)) continue;
        if (mod.id === 'standard') {
          if (!mod.is_builtin || mod.game_type !== 'standard_study') {
            throw new Error('Invalid Study Standard identity.');
          }
          modules.push(mod);
          continue;
        }
        if (mod.is_builtin) throw new Error('Unrecognized built-in game.');
        if(mod.game_type==='study_session'){
          const hasAssets=Boolean(getAssetReference(this.sqlite.raw,mod.id));
          if(hasAssets&&(mod.is_builtin||mod.is_compiled_app||mod.portable_package!==undefined||mod.framework!=='vanilla')){
            throw Error('Only editable Vanilla Session games can reference separate binary assets.');
          }
          assertSessionBackupModule(mod);
          modules.push(mod);continue;
        }
        if(mod.game_type==='study_adventure'){
          if(getAssetReference(this.sqlite.raw,mod.id))throw Error('Adventure games cannot reference separate binary assets.');
          assertAdventureBackupModule(mod);modules.push(mod);continue;
        }
        if(mod.game_type==='independent'){
          if(getAssetReference(this.sqlite.raw,mod.id))throw Error('Independent games cannot reference separate binary assets.');
          assertIndependentBackupModule(mod);modules.push(mod);continue;
        }
        const descriptor = getGameIntegrationDescriptor(mod.game_type);
        // Preserve existing legacy Standard modules, including multi-type records.
        // Future authoring adapters must enforce their full descriptor policy.
        if (mod.supported_types.length >= descriptor.minSupportedTypes) modules.push(mod);
      } catch (err) {
        issues.push(`${String(row.name ?? 'Saved game')}: ${err instanceof Error ? err.message : 'Unable to read game metadata.'}`);
      }
    }
    return { modules, issues };
  }

  listGameModules(options?: { integrationType?: GameIntegrationType }): GameModuleRecord[] {
    const { modules, issues } = this.getGameModuleCatalog();
    if (issues.length) throw new Error(issues.join(' '));
    return options?.integrationType
      ? filterModulesByIntegrationType(modules, options.integrationType)
      : modules;
  }

  listInstalledGameModules(): GameModuleRecord[] {
    return this.listGameModules({ integrationType: 'standard_study' }).filter((m) => m.installed);
  }

  /** Legacy ID-based callers use the current revision. Library cards must
   * bind installation to the displayed record via the catalog API. */
  async setGameModuleInstalled(moduleId: string, installed: boolean): Promise<void> {
    if (moduleId === 'standard') return; // Study Standard is always installed
    const expected=this.getProjectAssetSaveToken(moduleId);
    if(!expected)throw new LocalLibraryConflictError();
    await this.updateSavedGameInstallation(expected,installed);
  }

  verifyDisplayedModuleToken(displayed: GameModuleRecord): ProjectAssetSaveToken {
    const row = queryOne(this.sqlite.raw, 'SELECT * FROM game_modules WHERE id = ?', [displayed.id]);
    const expected = this.getProjectAssetSaveToken(displayed.id);
    if (!row || !expected || JSON.stringify(rowToGameModule(row)) !== JSON.stringify(displayed)) {
      throw new LocalLibraryConflictError();
    }
    return expected;
  }

  async setCatalogGameModuleInstalled(
    displayed: GameModuleRecord,
    installed: boolean,
    expectedRevision?: ProjectAssetSaveToken
  ): Promise<GameModuleRecord> {
    const expected = this.verifyDisplayedModuleToken(displayed);
    if (expectedRevision !== undefined && !sameProjectSaveToken(expected, expectedRevision)) {
      throw new LocalLibraryConflictError();
    }
    return this.updateSavedGameInstallation(expected, installed);
  }

  private async updateSavedGameInstallation(expected:ProjectAssetSaveToken,installed:boolean):Promise<GameModuleRecord>{
    const moduleId=expected.moduleId;
    const existing=queryOne(this.sqlite.raw,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
    if(!existing||!sameProjectSaveToken(this.getProjectAssetSaveToken(moduleId),expected))throw new LocalLibraryConflictError();
    const module=rowToGameModule(existing);
    if(module.is_builtin)throw Error('Built-in games cannot change installation status.');
    if(!isIntegrationTypeEnabled(module.game_type))throw Error(`Unsupported game integration type "${module.game_type}". Use a compatible StudyVerse version.`);
    switch(module.game_type){
      case 'study_session':
        return module.is_compiled_app?this.setSessionRunnableProjectInstalled(expected,installed):this.setSessionSourceProjectInstalled(expected,installed);
      case 'study_adventure':
        return this.setAdventureProjectInstalled(expected,installed);
      case 'independent':
        return this.setIndependentProjectInstalled(expected,installed);
      case 'standard_study':
        break;
    }
    const localEngine=localEngineForModule(module);
    const requiredBundleIds=moduleRequiredBundleIds(module);
    if(installed&&(expected.assetRevision||expected.universalRevision||localEngine||requiredBundleIds.length>0)){
      // Verify exact saved bytes and source. Compilation uses synthetic public
      // samples; never execute guest code as part of installation.
      try{
        if (expected.universalRevision) {
          const manifest = this.getUniversalAssetManifest(moduleId);
          if (!manifest || manifest.revision !== expected.universalRevision) throw new LocalLibraryConflictError();
          for (const entry of manifest.entries) {
            const bytes = await this.readUniversalProjectAssetBytes(moduleId, entry.path, {
              revision: manifest.revision,
              digest: entry.digest,
            });
            if (!bytes) throw new Error('Saved asset bytes are unavailable.');
          }
          const engineBundles = await prepareLocalEngineSource({
            framework: module.framework ?? 'vanilla',
            files: module.files,
            entryFile: module.entry_file,
            sourceCode: module.source_code,
          });
          if (!module.supported_types.length) throw Error('No supported study item type.');
          for (const type of module.supported_types) {
            const item = CANONICAL_SEED_FIXTURE.items.find((candidate) => candidate.item_type === type);
            if (!item) throw Error('Unsupported study item type.');
            const result = prepareStandardStudyRuntime({
              module: { ...module, installed: true },
              item,
              purpose: 'practice',
              assetManifest: manifest.entries,
              ...engineBundles,
            });
            if (!result.ok) throw Error(result.error);
          }
        } else {
          const saved=await this.readSavedProjectAssets(moduleId,DRAFT_TEXTURE_LIMITS.assets);
          if(!sameProjectSaveToken(saved.token,expected)||(expected.assetRevision&&!saved.revision))throw new LocalLibraryConflictError();
          const module={...saved.module,installed:true};
          const bundle=saved.revision?await prepareSavedNativeWebGlAssets(module,saved.revision.assets,DRAFT_TEXTURE_LIMITS):undefined;
          const engineBundles=await prepareLocalEngineSource({framework:module.framework??'vanilla',files:module.files,entryFile:module.entry_file,sourceCode:module.source_code});
          if(!module.supported_types.length)throw Error('No supported study item type.');
          for(const type of module.supported_types){
            const item=CANONICAL_SEED_FIXTURE.items.find(candidate=>candidate.item_type===type);
            if(!item)throw Error('Unsupported study item type.');
            const result=prepareStandardStudyRuntime({module,item,purpose:'practice',nativeWebGlPreview:bundle,...engineBundles});
            if(!result.ok)throw Error(result.error);
          }
        }
      }catch(error){
        if(error instanceof LocalLibraryConflictError)throw error;
        throw Error('Cannot install: compatible runtime validation failed. '+(error instanceof Error?error.message:'Invalid saved assets.'));
      }
    }
    const now = new Date().toISOString();
    return this.sqlite.runInTransaction((db) => {
      if(!sameProjectSaveToken(projectSaveToken(db,moduleId),expected))throw new LocalLibraryConflictError();
      db.run('UPDATE game_modules SET installed = ?, updated_at = ? WHERE id = ?', [
        installed ? 1 : 0,
        now,
        moduleId,
      ]);
      return rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[moduleId])!);
    });
  }

  async saveCustomGameModule(input: SaveCustomGameModuleInput): Promise<GameModuleRecord> {
    return (await this.saveEditableProject(input)).module;
  }

  /** Session-specific source lifecycle, with exact revision checks. */
  listSessionSourceProjects():GameModuleRecord[]{
    return queryAll(this.sqlite.raw,`SELECT * FROM game_modules WHERE game_type='study_session' AND is_builtin=0 AND COALESCE(is_compiled_app,0)=0 AND ${ordinaryModuleSql('game_modules.id')} ORDER BY created_at ASC`).map(rowToGameModule);
  }

  async saveSessionSourceProject(input:SaveCustomGameModuleInput,expected:ProjectAssetSaveToken|null):Promise<GameModuleRecord>{
    if(input.game_type!==undefined&&input.game_type!=='study_session')throw Error('Choose a session source project.');
    return (await this.saveEditableProject({...input,game_type:'study_session',installed:false},undefined,{expected})).module;
  }

  /** Atomically publish source and quota-backed assets across editable Vanilla categories (with legacy cutover when applicable). */
  async saveEditableProjectWithUniversalAssets(
    input: SaveCustomGameModuleInput,
    options: { expected: ProjectAssetSaveToken | null; inputs: readonly CandidateAssetInput[] }
  ): Promise<{
    module: GameModuleRecord;
    revision: AssetRevision | null;
    manifest: UniversalAssetManifest | null;
    universalAssets: readonly UniversalDraftAsset[];
  }> {
    const result = await this.saveEditableProject(
      input,
      undefined,
      input.game_type === 'study_session' ? { expected: options.expected } : undefined,
      input.game_type === 'study_adventure' ? { expected: options.expected } : undefined,
      input.game_type === 'independent' ? { expected: options.expected } : undefined,
      options.inputs,
      options.expected
    );
    const manifest = this.getUniversalAssetManifest(result.module.id);
    return {
      module: result.module,
      revision: result.revision,
      manifest,
      universalAssets: result.universalAssets ?? [],
    };
  }

  /** Atomically publish source and quota-backed assets for editable Session projects (supports legacy cutover). */
  async saveSessionSourceProjectWithUniversalAssets(input:SaveCustomGameModuleInput, options:{expected:ProjectAssetSaveToken|null;inputs:readonly CandidateAssetInput[]}):Promise<{module:GameModuleRecord;revision:AssetRevision|null}> {
    if(input.game_type!==undefined&&input.game_type!=='study_session')throw Error('Choose a Session source project.');
    return this.saveEditableProject({...input,game_type:'study_session',installed:false},undefined,{expected:options.expected},undefined,undefined,options.inputs,options.expected);
  }

  async readSavedUniversalProjectAssets(moduleId:string):Promise<{module:GameModuleRecord;token:ProjectAssetSaveToken;manifest:UniversalAssetManifest;assets:readonly UniversalDraftAsset[]}> {
    const token=this.getProjectAssetSaveToken(moduleId);
    const row=queryOne(this.sqlite.raw,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
    const manifest=this.getUniversalAssetManifest(moduleId);
    if(!row||!token?.universalRevision||!manifest||manifest.revision!==token.universalRevision)throw new LocalLibraryConflictError();
    const module=rowToGameModule(row);
    if(module.is_builtin||module.is_compiled_app)throw new LocalLibraryConflictError();
    const assets: UniversalDraftAsset[] = [];
    for(const entry of manifest.entries){
      const bytes=await this.readUniversalProjectAssetBytes(moduleId,entry.path,{revision:manifest.revision,digest:entry.digest});
      if(!bytes)throw Error('Saved asset bytes are unavailable.');
      const spec=getUniversalAssetFormatSpec(entry.path);
      assets.push(Object.freeze({
        descriptor: Object.freeze({
          path: entry.path,
          mimeType: entry.mimeType,
          category: spec.category,
          byteLength: bytes.byteLength,
          sha256: entry.digest.startsWith('sha256:') ? entry.digest.slice(7) : entry.digest,
          ...(entry.width!==undefined?{width:entry.width}:{}),
          ...(entry.height!==undefined?{height:entry.height}:{}),
          referencedPaths: Object.freeze([]),
        }),
        bytes,
      }));
    }
    if(!sameProjectSaveToken(token,this.getProjectAssetSaveToken(moduleId)))throw new LocalLibraryConflictError();
    return {module,token,manifest,assets: Object.freeze(assets)};
  }

  async readSavedUniversalSessionAssets(moduleId:string):Promise<{module:GameModuleRecord;token:ProjectAssetSaveToken;assets:readonly PreparedCandidateAsset[]}> {
    const token=this.getProjectAssetSaveToken(moduleId),module=this.getSavedSessionProject(moduleId),manifest=this.getUniversalAssetManifest(moduleId);
    if(!token?.universalRevision||!module||module.is_compiled_app||!manifest||manifest.revision!==token.universalRevision)throw new LocalLibraryConflictError();
    if(manifest.entries.length>UNIVERSAL_SESSION_DRAFT_BUDGET.maxFiles||manifest.totalBytes>UNIVERSAL_SESSION_DRAFT_BUDGET.maxTotalBytes)throw Error('Saved assets exceed the editor working-set budget; original assets are preserved.');
    const assets:PreparedCandidateAsset[]=[];
    for(const entry of manifest.entries){
      if(entry.mimeType!=='image/png'&&entry.mimeType!=='model/gltf-binary')throw Error('The Session Explorer cannot edit this stored asset format yet.');
      if(entry.byteLength>UNIVERSAL_SESSION_DRAFT_BUDGET.maxFileBytes)throw Error('Saved asset exceeds the editor working-set budget.');
      const bytes=await this.readUniversalProjectAssetBytes(moduleId,entry.path,{revision:manifest.revision,digest:entry.digest});
      if(!bytes)throw Error('Saved asset bytes are unavailable.');
      assets.push({descriptor:{path:entry.path,mediaType:entry.mimeType,byteLength:bytes.byteLength,sha256:entry.digest.slice(7)},bytes});
    }
    if(!sameProjectSaveToken(token,this.getProjectAssetSaveToken(moduleId)))throw new LocalLibraryConflictError();
    return {module,token,assets};
  }

  async saveSessionSourceProjectWithAssets(
    input: SaveCustomGameModuleInput,
    options: {
      expected: ProjectAssetSaveToken | null;
      inputs: readonly CandidateAssetInput[];
      budget?: AssetBudget;
      backupLimits?: AssetLibraryBackupLimits;
      decoder?: typeof decodeStaticPng;
    }
  ): Promise<{ module: GameModuleRecord; revision: AssetRevision | null }> {
    if (input.game_type !== undefined && input.game_type !== 'study_session') {
      throw new Error('Choose a session source project.');
    }
    const framework = normalizeFramework(input.framework);
    const normalizedInput: SaveCustomGameModuleInput = {
      ...input,
      id: input.id?.trim() || generateId('gmod'),
      game_type: 'study_session',
      installed: false,
    };
    const budget = options.budget ?? SESSION_ASSET_LIMITS.assets;
    if (options.inputs.length > 0) {
      if (!isSessionFrameworkSupported(normalizedInput.framework) || framework !== 'vanilla') {
        throw new Error('Binary assets are only supported for editable Vanilla Session Games.');
      }
      const validatedSupportedTypes = validateSessionSupportedTypes(normalizedInput.supported_types);
      const normalizedFiles = normalizeModuleFiles(
        framework,
        normalizedInput.source_code,
        normalizedInput.files ? JSON.stringify(normalizedInput.files) : null,
        normalizedInput.entry_file
      );
      if (
        !isSessionEntryPath(framework, normalizedFiles.entry_file) ||
        !normalizedFiles.files.length ||
        normalizedFiles.files.some((file) => !isSessionSourcePath(framework, file.path)) ||
        !normalizedFiles.source_code.trim()
      ) {
        throw new Error('Session projects require nonempty supported framework source.');
      }
      assertSessionSourceFiles(framework, normalizedFiles.files, normalizedFiles.entry_file, normalizedFiles.source_code);
      const textPaths = [...normalizedFiles.files.map((file) => file.path), normalizedFiles.entry_file];
      const preparedBytes = await prepareCandidateAssetBytes(options.inputs, textPaths, budget);
      const now = new Date().toISOString();
      const candidateModule: GameModuleRecord = {
        id: normalizedInput.id!,
        name: normalizedInput.name.trim() || 'Custom Game Module',
        bundle_name: normalizedInput.bundle_name?.trim() || null,
        description: normalizedInput.description.trim(),
        game_type: 'study_session',
        framework,
        supported_types: validatedSupportedTypes,
        installed: false,
        is_builtin: false,
        is_compiled_app: false,
        source_code: normalizedFiles.source_code,
        files: normalizedFiles.files,
        entry_file: normalizedFiles.entry_file,
        session_requirements: normalizedInput.session_requirements
          ? parseSessionRequirements(normalizedInput.session_requirements)
          : undefined,
        created_at: now,
        updated_at: now,
      };
      const expectedRev = options.expected?.assetRevision ?? null;
      const candidate = await prepareSessionAssetCandidate(candidateModule, preparedBytes, expectedRev, options.decoder);
      assertSessionAssetCandidate(candidateModule, candidate, expectedRev);
    }
    return this.saveEditableProject(
      normalizedInput,
      {
        expected: options.expected,
        inputs: options.inputs,
        budget,
        backupLimits: options.backupLimits,
      },
      { expected: options.expected }
    );
  }

  async setSessionSourceProjectInstalled(expected:ProjectAssetSaveToken,installed:boolean,decoder?:typeof decodeStaticPng):Promise<GameModuleRecord>{
    if(!sameProjectSaveToken(this.getProjectAssetSaveToken(expected.moduleId),expected))throw new LocalLibraryConflictError();
    const row=queryOne(this.sqlite.raw,'SELECT * FROM game_modules WHERE id=?',[expected.moduleId]);
    if(!row)throw new LocalLibraryConflictError();
    const module=rowToGameModule(row);
    if(module.game_type!=='study_session'||module.is_builtin||module.is_compiled_app||module.portable_package||!isSessionFrameworkSupported(module.framework))throw Error('Choose an editable session source project.');
    if(expected.assetRevision&&module.framework!=='vanilla')throw Error('Only editable Vanilla Session Games support binary assets.');
    if(installed){
      validateSessionSupportedTypes(module.supported_types);
      if(expected.assetRevision){
        const loaded=await this.readSavedProjectAssets(expected.moduleId,SESSION_ASSET_LIMITS.assets);
        if(!sameProjectSaveToken(loaded.token,expected)||!loaded.revision)throw new LocalLibraryConflictError();
        const candidate=await prepareSessionAssetCandidate(loaded.module,loaded.revision.assets,expected.assetRevision,decoder);
        assertSessionAssetCandidate(loaded.module,candidate,expected.assetRevision);
      }
      const source={framework:module.framework,files:module.files,entryFile:module.entry_file,sourceCode:module.source_code};
      const bundles=await prepareLocalEngineSource(source);
      // Validate source compilation using the session contract, not a legacy
      // per-item runtime. Guest execution occurs only in the sandbox.
      const manifest=expected.universalRevision?this.getUniversalAssetManifest(expected.moduleId):null;
      if(expected.universalRevision){
        if(!manifest||manifest.revision!==expected.universalRevision)throw new LocalLibraryConflictError();
        for(const entry of manifest.entries){
          const bytes=await this.readUniversalProjectAssetBytes(expected.moduleId,entry.path,{revision:manifest.revision,digest:entry.digest});
          if(!bytes)throw Error('Saved asset bytes are unavailable.');
        }
      }
      buildSessionSandboxDocument({...source,...bundles,assetManifest:manifest?.entries},'session-install-validation');
    }
    return this.sqlite.runInTransaction(db=>{
      if(!sameProjectSaveToken(projectSaveToken(db,expected.moduleId),expected))throw new LocalLibraryConflictError();
      db.run('UPDATE game_modules SET installed=?, updated_at=? WHERE id=?',[installed?1:0,new Date().toISOString(),expected.moduleId]);
      return rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[expected.moduleId])!);
    });
  }

  /** Compiled session storage; never mount or execute the imported outer HTML.
   * Each import creates a distinct uninstalled record; source replacement is a
   * separate operation and is deliberately not available here. */
  listSessionRunnableProjects():GameModuleRecord[]{
    return queryAll(this.sqlite.raw,`SELECT * FROM game_modules WHERE game_type='study_session' AND is_builtin=0 AND is_compiled_app=1 AND ${ordinaryModuleSql('game_modules.id')} ORDER BY created_at ASC`).map(rowToGameModule);
  }

  /** Read only the requested session record, including compiled projects. Public
   * readiness is still enforced at the Practice route. */
  getSavedSessionProject(moduleId:string|undefined):GameModuleRecord|undefined{
    if(!moduleId)return undefined;
    const row=queryOne(this.sqlite.raw,`SELECT * FROM game_modules WHERE id=? AND game_type='study_session' AND is_builtin=0 AND ${ordinaryModuleSql('game_modules.id')}`,[moduleId]);
    return row?rowToGameModule(row):undefined;
  }

  async saveSessionRunnableProject(raw:string,decoder?:typeof decodeStaticPng):Promise<GameModuleRecord>{
    const parsed=parseSessionRunnableApp(raw);
    if(parsed.assets?.length)await verifyParsedSessionRunnableAssets(parsed.assets,decoder);
    const {manifest}=parsed;
    const id=generateId('gapp'),now=new Date().toISOString();
    const requirementsJson=serializeSessionRequirements(manifest.session_requirements);
    return this.sqlite.runInTransaction(db=>{
      if(projectSaveToken(db,id))throw new LocalLibraryConflictError();
      db.run(`INSERT INTO game_modules
        (id,name,bundle_name,description,game_type,framework,supported_types_json,installed,is_builtin,is_compiled_app,compiled_html,source_code,files_json,entry_file,session_requirements_json,created_at,updated_at)
        VALUES (?,?,?,?,'study_session',?,?,0,0,1,?,'',NULL,NULL,?,?,?)`,
        [id,manifest.name,manifest.bundle_name,manifest.description,manifest.framework,JSON.stringify(manifest.supported_types),raw,requirementsJson,now,now]);
      const saved=rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[id])!);
      assertSessionRunnableRecord(saved);
      return saved;
    });
  }

  /** Installation is structural validation only; the opaque Practice runtime validates execution separately. */
  async setSessionRunnableProjectInstalled(expected:ProjectAssetSaveToken,installed:boolean):Promise<GameModuleRecord>{
    if(!sameProjectSaveToken(this.getProjectAssetSaveToken(expected.moduleId),expected))throw new LocalLibraryConflictError();
    return this.sqlite.runInTransaction(db=>{
      if(!sameProjectSaveToken(projectSaveToken(db,expected.moduleId),expected))throw new LocalLibraryConflictError();
      const row=queryOne(db,'SELECT * FROM game_modules WHERE id=?',[expected.moduleId]);
      if(!row)throw new LocalLibraryConflictError();
      if(expected.assetRevision||row.portable_package!==null&&row.portable_package!==undefined||
        String(row.source_code??'')!==''||row.files_json!=null||row.entry_file!=null)throw Error('Choose a compiled session project without source or binary assets.');
      assertSessionRunnableRecord(rowToGameModule(row));
      db.run('UPDATE game_modules SET installed=?, updated_at=? WHERE id=?',[installed?1:0,new Date().toISOString(),expected.moduleId]);
      return rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[expected.moduleId])!);
    });
  }

  /** Convert only the exact saved editable session revision. Compile and
   * validate before staging any mutation; the existing durable CAS publishes
   * the compiled artifact and clears editable source/asset refs together. */
  async retainSessionRunnableAndDeleteSource(expected:ProjectAssetSaveToken,decoder?:typeof decodeStaticPng):Promise<GameModuleRecord>{
    expected={...expected};
    const {moduleId,assetRevision}=expected;
    if(expected.universalRevision)throw Error('Standalone conversion of quota-backed assets is not supported yet. Original source and assets are preserved.');
    if(!sameProjectSaveToken(this.getProjectAssetSaveToken(moduleId),expected))throw new LocalLibraryConflictError();
    const rawRow=queryOne(this.sqlite.raw,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
    if(!rawRow)throw new LocalLibraryConflictError();
    const mod=rowToGameModule(rawRow);
    if(mod.game_type!=='study_session'||mod.id==='standard'||mod.is_builtin||mod.is_compiled_app||
      rawRow.compiled_html!=null||rawRow.portable_package!=null)throw Error('Choose a saved editable session project.');
    if(assetRevision&&mod.framework!=='vanilla')throw Error('Only editable Vanilla Session Games support binary assets.');
    let savedAssets:Awaited<ReturnType<StudyRepository['readSavedProjectAssets']>>['revision']=null;
    if(assetRevision){
      const loaded=await this.readSavedProjectAssets(moduleId,SESSION_ASSET_LIMITS.assets);
      if(!sameProjectSaveToken(loaded.token,expected)||!loaded.revision)throw new LocalLibraryConflictError();
      const candidate=await prepareSessionAssetCandidate(loaded.module,loaded.revision.assets,assetRevision,decoder);
      assertSessionAssetCandidate(loaded.module,candidate,assetRevision);
      savedAssets=loaded.revision;
    }
    assertSessionBackupModule(mod);
    const html=await buildSavedSessionRunnableApp(mod,savedAssets?.assets,decoder);
    const compiled:GameModuleRecord={...mod,is_compiled_app:true,compiled_html:html,source_code:'',files:undefined,entry_file:undefined};
    // Exact manifest metadata, bounded guest and token slot. This is static
    // validation, not proof of arbitrary guest behavior.
    assertSessionRunnableRecord(compiled);
    let retained:GameModuleRecord|undefined;
    const convert=(db:Database)=>{
      const current=queryOne(db,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
      if(!current||Number(current.is_builtin)||Number(current.is_compiled_app)||JSON.stringify(current)!==expected.sourceSignature)throw new LocalLibraryConflictError();
      db.run("UPDATE game_modules SET is_compiled_app=1,compiled_html=?,source_code='',files_json=NULL,entry_file=NULL,updated_at=? WHERE id=?",[html,new Date().toISOString(),moduleId]);
      const saved=rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[moduleId])!);
      assertSessionRunnableRecord(saved);
      retained=saved;
    };
    if(assetRevision)await this.sqlite.deleteProjectWithAssets(moduleId,assetRevision,convert);
    else await this.sqlite.runInTransaction(db=>{
      if(!sameProjectSaveToken(projectSaveToken(db,moduleId),expected))throw new LocalLibraryConflictError();
      convert(db);
    });
    if(!retained)throw new LocalLibraryConflictError();
    return retained;
  }

  async deleteSessionProject(expected: ProjectAssetSaveToken): Promise<void> {
    if (!sameProjectSaveToken(this.getProjectAssetSaveToken(expected.moduleId), expected)) {
      throw new LocalLibraryConflictError();
    }
    const row = queryOne(this.sqlite.raw, 'SELECT id, game_type, is_builtin FROM game_modules WHERE id=?', [
      expected.moduleId,
    ]);
    if (!row || Number(row.is_builtin) === 1 || resolveStoredGameIntegrationType(row.game_type) !== 'study_session') {
      throw new Error('Choose a Study Session game module to delete.');
    }
    const deleteRow = (db: Database) => {
      const current = queryOne(db, 'SELECT * FROM game_modules WHERE id=?', [expected.moduleId]);
      if (
        !current ||
        Number(current.is_builtin) === 1 ||
        resolveStoredGameIntegrationType(current.game_type) !== 'study_session' ||
        JSON.stringify(current) !== expected.sourceSignature
      ) {
        throw new LocalLibraryConflictError();
      }
      db.run('DELETE FROM asset_migration_journal WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM project_asset_manifests WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM activity_completion_receipts WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM game_saves WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM game_modules WHERE id = ? AND is_builtin = 0', [expected.moduleId]);
    };
    if (expected.assetRevision) {
      await this.sqlite.deleteProjectWithAssets(expected.moduleId, expected.assetRevision, deleteRow);
      await this.syncWorkspaceCasLeases();
      return;
    }
    await this.sqlite.runInTransaction((db) => {
      if (!sameProjectSaveToken(projectSaveToken(db, expected.moduleId), expected)) {
        throw new LocalLibraryConflictError();
      }
      if (getAssetReference(db, expected.moduleId)) {
        throw new Error('FOREIGN KEY protection: use coordinated project and asset deletion.');
      }
      deleteRow(db);
    });
    await this.syncWorkspaceCasLeases();
  }

  /** Capture exactly the saved project and its asset revision before editing. */
  getProjectAssetSaveToken(moduleId:string):ProjectAssetSaveToken|null {
    return projectSaveToken(this.sqlite.raw,moduleId);
  }

  async saveAdventureRunnableProject(raw:string):Promise<GameModuleRecord>{
    const {manifest:m}=parseAdventureRunnableApp(raw),id=generateId('gapp'),now=new Date().toISOString();
    return this.sqlite.runInTransaction(db=>{
      if(projectSaveToken(db,id))throw new LocalLibraryConflictError();
      db.run(`INSERT INTO game_modules (id,name,bundle_name,description,game_type,framework,supported_types_json,installed,is_builtin,is_compiled_app,compiled_html,source_code,files_json,entry_file,state_version,created_at,updated_at) VALUES (?,?,?,?,'study_adventure',?,?,0,0,1,?,'',NULL,NULL,?,?,?)`,
        [id,m.name,m.bundle_name,m.description,m.framework,JSON.stringify(m.supported_types),raw,m.state_version,now,now]);
      const mod=rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[id])!);assertAdventureRunnableRecord(mod);return mod;
    });
  }
  async retainAdventureRunnableAndDeleteSource(expected:ProjectAssetSaveToken):Promise<GameModuleRecord>{
    expected={...expected};
    if(expected.universalRevision)throw Error('Standalone conversion of quota-backed assets is not supported yet. Original source and assets are preserved.');
    const mod=this.getSavedAdventureProject(expected.moduleId);
    if(!mod||mod.is_compiled_app||expected.assetRevision||!sameProjectSaveToken(this.getProjectAssetSaveToken(expected.moduleId),expected))throw new LocalLibraryConflictError();
    assertAdventureBackupModule(mod);
    const html=await buildSavedAdventureRunnableApp(mod);
    assertAdventureRunnableRecord({...mod,is_compiled_app:true,compiled_html:html,source_code:'',files:undefined,entry_file:undefined});
    return this.sqlite.runInTransaction(db=>{
      if(!sameProjectSaveToken(projectSaveToken(db,mod.id),expected))throw new LocalLibraryConflictError();
      db.run("UPDATE game_modules SET is_compiled_app=1,compiled_html=?,source_code='',files_json=NULL,entry_file=NULL,updated_at=? WHERE id=?",[html,new Date().toISOString(),mod.id]);
      const saved=rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[mod.id])!);assertAdventureRunnableRecord(saved);return saved;
    });
  }
  /** Adventure project catalog & lifecycle (gated internally until release). */
  listAdventureProjects(): GameModuleRecord[] {
    return queryAll(
      this.sqlite.raw,
      `SELECT * FROM game_modules WHERE game_type='study_adventure' AND is_builtin=0 AND ${ordinaryModuleSql('game_modules.id')} ORDER BY created_at ASC`
    ).map((row) => {
      const mod = rowToGameModule(row);
      normalizeSaveStateVersion(mod.state_version ?? 1);
      return mod;
    });
  }

  listAdventureSourceProjects(): GameModuleRecord[] {
    return this.listAdventureProjects().filter((m) => !m.is_compiled_app);
  }

  listAdventureRunnableProjects(): GameModuleRecord[] {
    return this.listAdventureProjects().filter((m) => Boolean(m.is_compiled_app));
  }

  getSavedAdventureProject(moduleId: string | undefined): GameModuleRecord | undefined {
    if (!moduleId) return undefined;
    const row = queryOne(
      this.sqlite.raw,
      `SELECT * FROM game_modules WHERE id=? AND game_type='study_adventure' AND is_builtin=0 AND ${ordinaryModuleSql('game_modules.id')}`,
      [moduleId]
    );
    return row ? rowToGameModule(row) : undefined;
  }

  async saveAdventureSourceProject(
    input: SaveCustomGameModuleInput,
    expected: ProjectAssetSaveToken | null
  ): Promise<GameModuleRecord> {
    if (input.game_type !== undefined && input.game_type !== 'study_adventure') {
      throw new Error('Choose a Study Adventure source project.');
    }
    normalizeSaveStateVersion(input.state_version ?? 1);
    return (
      await this.saveEditableProject(
        { ...input, game_type: 'study_adventure', installed: false },
        undefined,
        undefined,
        { expected }
      )
    ).module;
  }

  async setAdventureProjectInstalled(
    expected: ProjectAssetSaveToken,
    installed: boolean
  ): Promise<GameModuleRecord> {
    if (!sameProjectSaveToken(this.getProjectAssetSaveToken(expected.moduleId), expected)) {
      throw new LocalLibraryConflictError();
    }
    const row = queryOne(this.sqlite.raw, 'SELECT * FROM game_modules WHERE id=?', [expected.moduleId]);
    if (!row) throw new LocalLibraryConflictError();
    const mod = rowToGameModule(row);
    if (mod.game_type !== 'study_adventure' || mod.is_builtin || mod.portable_package || expected.assetRevision) {
      throw new Error('Choose a saved Study Adventure project without separate binary assets.');
    }
    if (installed) {
      validateAdventureSupportedTypes(mod.supported_types);
      normalizeSaveStateVersion(mod.state_version ?? 1);
      if (mod.is_compiled_app) {
        if(String(row.source_code??'')!==''||row.files_json!=null||row.entry_file!=null||row.portable_package!=null)throw Error('Compiled Adventure record contains editable or portable data.');
        assertAdventureRunnableRecord(mod);
      } else {
        if (!isAdventureFrameworkSupported(mod.framework)) {
          throw new Error('Unsupported adventure framework.');
        }
        const source = {
          framework: mod.framework,
          files: mod.files,
          entryFile: mod.entry_file,
          sourceCode: mod.source_code,
        };
        const bundles = await prepareLocalEngineSource(source);
        const manifest = expected.universalRevision ? this.getUniversalAssetManifest(expected.moduleId) : null;
        if (expected.universalRevision) {
          if (!manifest || manifest.revision !== expected.universalRevision) throw new LocalLibraryConflictError();
          for (const entry of manifest.entries) {
            const bytes = await this.readUniversalProjectAssetBytes(expected.moduleId, entry.path, {
              revision: manifest.revision,
              digest: entry.digest,
            });
            if (!bytes) throw Error('Saved asset bytes are unavailable.');
          }
        }
        buildAdventureSandboxDocument({ ...source, ...bundles, assetManifest: manifest?.entries }, 'adventure-install-validation');
      }
    }
    return this.sqlite.runInTransaction((db) => {
      if (!sameProjectSaveToken(projectSaveToken(db, expected.moduleId), expected)) {
        throw new LocalLibraryConflictError();
      }
      db.run('UPDATE game_modules SET installed=?, updated_at=? WHERE id=?', [
        installed ? 1 : 0,
        new Date().toISOString(),
        expected.moduleId,
      ]);
      return rowToGameModule(queryOne(db, 'SELECT * FROM game_modules WHERE id=?', [expected.moduleId])!);
    });
  }

  async deleteAdventureProject(expected: ProjectAssetSaveToken): Promise<void> {
    await this.sqlite.runInTransaction((db) => {
      if (!sameProjectSaveToken(projectSaveToken(db, expected.moduleId), expected)) {
        throw new LocalLibraryConflictError();
      }
      const row = queryOne(db, 'SELECT id, game_type, is_builtin FROM game_modules WHERE id=?', [
        expected.moduleId,
      ]);
      if (!row || Number(row.is_builtin) === 1 || resolveStoredGameIntegrationType(row.game_type) !== 'study_adventure') {
        throw new Error('Choose a Study Adventure game module to delete.');
      }
      if (getAssetReference(db, expected.moduleId)) {
        throw new Error('FOREIGN KEY protection: use coordinated project and asset deletion.');
      }
      db.run('DELETE FROM asset_migration_journal WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM project_asset_manifests WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM activity_completion_receipts WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM game_saves WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM game_modules WHERE id = ? AND is_builtin = 0', [expected.moduleId]);
    });
    await this.syncWorkspaceCasLeases();
  }

  /** Independent game project catalog & lifecycle (study-free). */
  listIndependentProjects(): GameModuleRecord[] {
    return queryAll(
      this.sqlite.raw,
      `SELECT * FROM game_modules WHERE game_type='independent' AND is_builtin=0 AND ${ordinaryModuleSql('game_modules.id')} ORDER BY created_at ASC`
    ).map((row) => {
      const mod = rowToGameModule(row);
      normalizeSaveStateVersion(mod.state_version ?? 1);
      return mod;
    });
  }

  listIndependentSourceProjects(): GameModuleRecord[] {
    return this.listIndependentProjects().filter((m) => !m.is_compiled_app);
  }

  listIndependentRunnableProjects(): GameModuleRecord[] {
    return this.listIndependentProjects().filter((m) => Boolean(m.is_compiled_app));
  }

  getSavedIndependentProject(moduleId: string | undefined): GameModuleRecord | undefined {
    if (!moduleId) return undefined;
    const row = queryOne(
      this.sqlite.raw,
      `SELECT * FROM game_modules WHERE id=? AND game_type='independent' AND is_builtin=0 AND ${ordinaryModuleSql('game_modules.id')}`,
      [moduleId]
    );
    return row ? rowToGameModule(row) : undefined;
  }

  async saveIndependentSourceProject(
    input: SaveCustomGameModuleInput,
    expected: ProjectAssetSaveToken | null
  ): Promise<GameModuleRecord> {
    if (input.game_type !== undefined && input.game_type !== 'independent') {
      throw new Error('Choose an Independent game source project.');
    }
    normalizeSaveStateVersion(input.state_version ?? 1);
    return (
      await this.saveEditableProject(
        { ...input, game_type: 'independent', supported_types: [], installed: false },
        undefined,
        undefined,
        undefined,
        { expected }
      )
    ).module;
  }

  async setIndependentProjectInstalled(
    expected: ProjectAssetSaveToken,
    installed: boolean
  ): Promise<GameModuleRecord> {
    if (!sameProjectSaveToken(this.getProjectAssetSaveToken(expected.moduleId), expected)) {
      throw new LocalLibraryConflictError();
    }
    const row = queryOne(this.sqlite.raw, 'SELECT * FROM game_modules WHERE id=?', [expected.moduleId]);
    if (!row) throw new LocalLibraryConflictError();
    const mod = rowToGameModule(row);
    if (mod.game_type !== 'independent' || mod.is_builtin || mod.portable_package || expected.assetRevision) {
      throw new Error('Choose a saved Independent game project without separate binary assets.');
    }
    if (installed) {
      validateIndependentSupportedTypes(mod.supported_types);
      normalizeSaveStateVersion(mod.state_version ?? 1);
      if (mod.is_compiled_app) {
        if (
          String(row.source_code ?? '') !== '' ||
          row.files_json != null ||
          row.entry_file != null ||
          row.portable_package != null
        ) {
          throw Error('Compiled Independent game record contains editable or portable data.');
        }
        assertIndependentRunnableRecord(mod);
      } else {
        if (!isIndependentFrameworkSupported(mod.framework)) {
          throw new Error('Unsupported independent game framework.');
        }
        const source = {
          framework: mod.framework,
          files: mod.files,
          entryFile: mod.entry_file,
          sourceCode: mod.source_code,
        };
        const bundles = await prepareLocalEngineSource(source);
        const manifest = expected.universalRevision ? this.getUniversalAssetManifest(expected.moduleId) : null;
        if (expected.universalRevision) {
          if (!manifest || manifest.revision !== expected.universalRevision) throw new LocalLibraryConflictError();
          for (const entry of manifest.entries) {
            const bytes = await this.readUniversalProjectAssetBytes(expected.moduleId, entry.path, {
              revision: manifest.revision,
              digest: entry.digest,
            });
            if (!bytes) throw Error('Saved asset bytes are unavailable.');
          }
        }
        buildIndependentSandboxDocument({ ...source, ...bundles, assetManifest: manifest?.entries }, 'independent-install-validation');
      }
    }
    return this.sqlite.runInTransaction((db) => {
      if (!sameProjectSaveToken(projectSaveToken(db, expected.moduleId), expected)) {
        throw new LocalLibraryConflictError();
      }
      db.run('UPDATE game_modules SET installed=?, updated_at=? WHERE id=?', [
        installed ? 1 : 0,
        new Date().toISOString(),
        expected.moduleId,
      ]);
      return rowToGameModule(queryOne(db, 'SELECT * FROM game_modules WHERE id=?', [expected.moduleId])!);
    });
  }

  async saveIndependentRunnableProject(raw: string): Promise<GameModuleRecord> {
    const { manifest: m } = parseIndependentRunnableApp(raw);
    const id = generateId('gapp');
    const now = new Date().toISOString();
    return this.sqlite.runInTransaction((db) => {
      if (projectSaveToken(db, id)) throw new LocalLibraryConflictError();
      db.run(
        `INSERT INTO game_modules (id,name,bundle_name,description,game_type,framework,supported_types_json,installed,is_builtin,is_compiled_app,compiled_html,source_code,files_json,entry_file,state_version,created_at,updated_at) VALUES (?,?,?,?,'independent',?,?,0,0,1,?,'',NULL,NULL,?,?,?)`,
        [id, m.name, m.bundle_name, m.description, m.framework, JSON.stringify(m.supported_types), raw, m.state_version, now, now]
      );
      const mod = rowToGameModule(queryOne(db, 'SELECT * FROM game_modules WHERE id=?', [id])!);
      assertIndependentRunnableRecord(mod);
      return mod;
    });
  }

  async retainIndependentRunnableAndDeleteSource(
    expected: ProjectAssetSaveToken
  ): Promise<GameModuleRecord> {
    expected = { ...expected };
    if (expected.universalRevision) {
      throw new Error('Standalone conversion of quota-backed assets is not supported yet. Original source and assets are preserved.');
    }
    const mod = this.getSavedIndependentProject(expected.moduleId);
    if (
      !mod ||
      mod.is_compiled_app ||
      expected.assetRevision ||
      !sameProjectSaveToken(this.getProjectAssetSaveToken(expected.moduleId), expected)
    ) {
      throw new LocalLibraryConflictError();
    }
    assertIndependentBackupModule(mod);
    const html = await buildSavedIndependentRunnableApp(mod);
    assertIndependentRunnableRecord({
      ...mod,
      is_compiled_app: true,
      compiled_html: html,
      source_code: '',
      files: undefined,
      entry_file: undefined,
    });
    return this.sqlite.runInTransaction((db) => {
      if (!sameProjectSaveToken(projectSaveToken(db, mod.id), expected)) {
        throw new LocalLibraryConflictError();
      }
      db.run(
        "UPDATE game_modules SET is_compiled_app=1,compiled_html=?,source_code='',files_json=NULL,entry_file=NULL,updated_at=? WHERE id=?",
        [html, new Date().toISOString(), mod.id]
      );
      const saved = rowToGameModule(queryOne(db, 'SELECT * FROM game_modules WHERE id=?', [mod.id])!);
      assertIndependentRunnableRecord(saved);
      return saved;
    });
  }

  async deleteIndependentProject(expected: ProjectAssetSaveToken): Promise<void> {
    await this.sqlite.runInTransaction((db) => {
      if (!sameProjectSaveToken(projectSaveToken(db, expected.moduleId), expected)) {
        throw new LocalLibraryConflictError();
      }
      const row = queryOne(db, 'SELECT id, game_type, is_builtin FROM game_modules WHERE id=?', [
        expected.moduleId,
      ]);
      if (!row || Number(row.is_builtin) === 1 || resolveStoredGameIntegrationType(row.game_type) !== 'independent') {
        throw new Error('Choose an Independent game module to delete.');
      }
      if (getAssetReference(db, expected.moduleId)) {
        throw new Error('FOREIGN KEY protection: use coordinated project and asset deletion.');
      }
      db.run('DELETE FROM asset_migration_journal WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM project_asset_manifests WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM game_saves WHERE module_id = ?', [expected.moduleId]);
      db.run('DELETE FROM game_modules WHERE id = ? AND is_builtin = 0', [expected.moduleId]);
    });
    await this.syncWorkspaceCasLeases();
  }

  getAdventureLaunchToken(moduleId: string, db: Database = this.sqlite.raw): string | null {
    const row = queryOne(db, 'SELECT * FROM game_modules WHERE id = ?', [moduleId]);
    if (!row || Number(row.is_builtin) === 1) return null;
    const gameType = resolveStoredGameIntegrationType(row.game_type);
    if (gameType !== 'study_adventure' && gameType !== 'independent') return null;
    return computeAdventureLaunchToken(row, getEffectiveAssetRevisionToken(db, moduleId));
  }

  createScopedGameSavePort(expectedLaunchToken?: string | null): GameSavePort {
    return new SqliteGameSavePort(this, expectedLaunchToken ?? null);
  }

  async readGameSave(scopeInput: GameSaveScope): Promise<GameSaveRecord | null> {
    const scope = normalizeGameSaveScope(scopeInput.moduleId, scopeInput.integrationType);
    const modRow = queryOne(this.sqlite.raw, 'SELECT game_type, is_builtin FROM game_modules WHERE id = ?', [
      scope.moduleId,
    ]);
    if (!modRow || Number(modRow.is_builtin) === 1) return null;
    if (resolveStoredGameIntegrationType(modRow.game_type) !== scope.integrationType) return null;
    const row = queryOne(this.sqlite.raw, 'SELECT * FROM game_saves WHERE module_id = ?', [scope.moduleId]);
    if (!row) return null;
    if (String(row.game_type) !== scope.integrationType) {
      throw new Error(`Saved state for "${scope.moduleId}" belongs to a different integration type.`);
    }
    return structuredClone(
      decodeStoredGameSaveRow({
        module_id: String(row.module_id),
        game_type: String(row.game_type),
        state_version: Number(row.state_version),
        revision: Number(row.revision),
        state_json: String(row.state_json),
        created_at: String(row.created_at),
        updated_at: String(row.updated_at),
      }).record
    );
  }

  async readGameSaveSummary(scopeInput: GameSaveScope): Promise<GameSaveSummary | null> {
    const scope = normalizeGameSaveScope(scopeInput.moduleId, scopeInput.integrationType);
    const modRow = queryOne(this.sqlite.raw, 'SELECT game_type, is_builtin FROM game_modules WHERE id = ?', [
      scope.moduleId,
    ]);
    if (!modRow || Number(modRow.is_builtin) === 1) return null;
    if (resolveStoredGameIntegrationType(modRow.game_type) !== scope.integrationType) return null;
    const row = queryOne(this.sqlite.raw, 'SELECT * FROM game_saves WHERE module_id = ?', [scope.moduleId]);
    if (!row || String(row.game_type) !== scope.integrationType) return null;
    return decodeStoredGameSaveRow({
      module_id: String(row.module_id),
      game_type: String(row.game_type),
      state_version: Number(row.state_version),
      revision: Number(row.revision),
      state_json: String(row.state_json),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    }).summary;
  }

  listGameSaveSummaries(integrationType?: GameSaveIntegrationType): GameSaveSummary[] {
    const rows = integrationType
      ? queryAll(this.sqlite.raw, 'SELECT * FROM game_saves WHERE game_type = ? ORDER BY updated_at DESC', [
          integrationType,
        ])
      : queryAll(this.sqlite.raw, 'SELECT * FROM game_saves ORDER BY updated_at DESC');
    return rows.map(
      (row) =>
        decodeStoredGameSaveRow({
          module_id: String(row.module_id),
          game_type: String(row.game_type),
          state_version: Number(row.state_version),
          revision: Number(row.revision),
          state_json: String(row.state_json),
          created_at: String(row.created_at),
          updated_at: String(row.updated_at),
        }).summary
    );
  }

  async writeGameSave(input: GameSaveWriteInput): Promise<GameSaveWriteResult> {
    let scope: GameSaveScope;
    let stateVersion: number;
    try {
      scope = normalizeGameSaveScope(input.scope.moduleId, input.scope.integrationType);
      stateVersion = normalizeSaveStateVersion(input.stateVersion);
    } catch (error) {
      return {
        ok: false,
        reason: 'invalid_state',
        error: error instanceof Error ? error.message : 'Invalid save scope.',
      };
    }

    const encoded = encodeGameSaveState(input.state);
    if (!encoded.ok) {
      return {
        ok: false,
        reason: 'invalid_state',
        error: encoded.error,
      };
    }

    return this.sqlite.runInTransaction((db): GameSaveWriteResult => {
      const modRow = queryOne(db, 'SELECT * FROM game_modules WHERE id = ?', [scope.moduleId]);
      if (!modRow) {
        return {
          ok: false,
          reason: 'not_found',
          error: `Game module "${scope.moduleId}" was not found.`,
        };
      }
      if (Number(modRow.is_builtin) === 1 || resolveStoredGameIntegrationType(modRow.game_type) !== scope.integrationType) {
        return {
          ok: false,
          reason: 'wrong_category',
          error: `Game module "${scope.moduleId}" cannot store "${scope.integrationType}" save state.`,
        };
      }
      if(isProtectedMarketplaceModuleId(db,scope.moduleId)&&(!input.expectedLaunchToken||!hasConsistentManagedProjection(db,scope.moduleId))){
        return {ok:false,reason:'stale_launch',error:'Reopen the managed game before changing its saved state.'};
      }
      if (input.expectedLaunchToken !== undefined && input.expectedLaunchToken !== null) {
        const currentToken = computeAdventureLaunchToken(modRow, getEffectiveAssetRevisionToken(db, scope.moduleId));
        if (currentToken !== input.expectedLaunchToken) {
          return {
            ok: false,
            reason: 'stale_launch',
            error: 'The game version or installation changed since launch. Save was blocked.',
          };
        }
      }
      const moduleStateVersion = normalizeSaveStateVersion(
        modRow.state_version !== undefined && modRow.state_version !== null ? Number(modRow.state_version) : 1
      );
      if (moduleStateVersion !== stateVersion) {
        return {
          ok: false,
          reason: 'version_mismatch',
          error: `Save state version ${stateVersion} does not match module schema version ${moduleStateVersion}.`,
        };
      }

      const existing = queryOne(db, 'SELECT * FROM game_saves WHERE module_id = ?', [scope.moduleId]);
      if (existing && String(existing.game_type) !== scope.integrationType) {
        return {
          ok: false,
          reason: 'wrong_category',
          error: `Saved state for "${scope.moduleId}" belongs to a different category.`,
        };
      }

      const currentRevision = existing ? Number(existing.revision) : null;
      if (currentRevision !== input.expectedRevision) {
        const currentSummary = existing
          ? decodeStoredGameSaveRow({
              module_id: String(existing.module_id),
              game_type: String(existing.game_type),
              state_version: Number(existing.state_version),
              revision: Number(existing.revision),
              state_json: String(existing.state_json),
              created_at: String(existing.created_at),
              updated_at: String(existing.updated_at),
            }).summary
          : null;
        return {
          ok: false,
          reason: 'conflict',
          error: 'Game save changed concurrently. Reload the committed save before retrying.',
          currentSummary,
        };
      }

      const allSaves = queryAll<{ module_id: string; state_json: string }>(
        db,
        'SELECT module_id, state_json FROM game_saves'
      );
      if (!existing && allSaves.length >= GAME_SAVE_LIMITS.maxSavesPerAccount) {
        return {
          ok: false,
          reason: 'quota_exceeded',
          error: `Account save limit (${GAME_SAVE_LIMITS.maxSavesPerAccount} saves) reached.`,
        };
      }
      let otherBytes = 0;
      for (const s of allSaves) {
        if (String(s.module_id) !== scope.moduleId) {
          otherBytes += utf8ByteLength(String(s.state_json));
        }
      }
      if (otherBytes + encoded.byteLength > GAME_SAVE_LIMITS.maxAccountBytes) {
        return {
          ok: false,
          reason: 'quota_exceeded',
          error: `Total saved game data exceeds the ${GAME_SAVE_LIMITS.maxAccountBytes} byte account limit.`,
        };
      }

      const now = new Date().toISOString();
      const createdAt = existing ? String(existing.created_at) : now;
      const nextRevision = (currentRevision ?? 0) + 1;
      db.run(
        `INSERT INTO game_saves (
          module_id, game_type, state_version, revision, state_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(module_id) DO UPDATE SET
          state_version = excluded.state_version,
          revision = excluded.revision,
          state_json = excluded.state_json,
          updated_at = excluded.updated_at`,
        [scope.moduleId, scope.integrationType, stateVersion, nextRevision, encoded.json, createdAt, now]
      );

      const savedRow = queryOne(db, 'SELECT * FROM game_saves WHERE module_id = ?', [scope.moduleId])!;
      const decoded = decodeStoredGameSaveRow({
        module_id: String(savedRow.module_id),
        game_type: String(savedRow.game_type),
        state_version: Number(savedRow.state_version),
        revision: Number(savedRow.revision),
        state_json: String(savedRow.state_json),
        created_at: String(savedRow.created_at),
        updated_at: String(savedRow.updated_at),
      });
      return {
        ok: true,
        record: structuredClone(decoded.record),
        summary: decoded.summary,
      };
    });
  }

  async resetGameSave(input: {
    readonly scope: GameSaveScope;
    readonly expectedRevision?: number | null;
    readonly expectedLaunchToken?: string | null;
  }): Promise<GameSaveResetResult> {
    const scope = normalizeGameSaveScope(input.scope.moduleId, input.scope.integrationType);
    return this.sqlite.runInTransaction((db): GameSaveResetResult => {
      const modRow = queryOne(db, 'SELECT * FROM game_modules WHERE id = ?', [scope.moduleId]);
      if (!modRow) {
        return {
          ok: false,
          reason: 'not_found',
          error: `Game module "${scope.moduleId}" was not found.`,
        };
      }
      if (Number(modRow.is_builtin) === 1 || resolveStoredGameIntegrationType(modRow.game_type) !== scope.integrationType) {
        return {
          ok: false,
          reason: 'wrong_category',
          error: `Game module "${scope.moduleId}" does not match "${scope.integrationType}".`,
        };
      }
      if(isProtectedMarketplaceModuleId(db,scope.moduleId)&&(!input.expectedLaunchToken||!hasConsistentManagedProjection(db,scope.moduleId))){
        return {ok:false,reason:'stale_launch',error:'Reopen the managed game before changing its saved state.'};
      }
      if (input.expectedLaunchToken !== undefined && input.expectedLaunchToken !== null) {
        const currentToken = computeAdventureLaunchToken(modRow, getEffectiveAssetRevisionToken(db, scope.moduleId));
        if (currentToken !== input.expectedLaunchToken) {
          return {
            ok: false,
            reason: 'stale_launch',
            error: 'The game changed since launch. Reload before resetting saved state.',
          };
        }
      }
      const existing = queryOne(db, 'SELECT revision, game_type FROM game_saves WHERE module_id = ?', [
        scope.moduleId,
      ]);
      if (!existing) {
        return { ok: true, deleted: false };
      }
      if (String(existing.game_type) !== scope.integrationType) {
        return {
          ok: false,
          reason: 'wrong_category',
          error: `Saved state for "${scope.moduleId}" belongs to a different category.`,
        };
      }
      if (input.expectedRevision !== undefined && Number(existing.revision) !== input.expectedRevision) {
        return {
          ok: false,
          reason: 'conflict',
          error: 'Game save changed concurrently before reset.',
        };
      }
      db.run('DELETE FROM game_saves WHERE module_id = ?', [scope.moduleId]);
      return { ok: true, deleted: true };
    });
  }

  /** Internal coordinated save boundary; not yet connected to public IDE. */
  async saveCustomGameModuleWithAssets(input:SaveCustomGameModuleInput, options:{
    expected:ProjectAssetSaveToken|null;
    inputs:readonly CandidateAssetInput[];
    budget:AssetBudget;
    backupLimits?:AssetLibraryBackupLimits;
  }):Promise<{module:GameModuleRecord;revision:AssetRevision|null}> {
    return this.saveEditableProject(input,options);
  }

  private async saveEditableProject(input:SaveCustomGameModuleInput, coordinated?:{
    expected:ProjectAssetSaveToken|null;
    inputs:readonly CandidateAssetInput[];
    budget:AssetBudget;
    backupLimits?:AssetLibraryBackupLimits;
  },sessionSource?:{expected:ProjectAssetSaveToken|null},adventureSource?:{expected:ProjectAssetSaveToken|null},independentSource?:{expected:ProjectAssetSaveToken|null},universalInputs?:readonly CandidateAssetInput[],universalExpected?:ProjectAssetSaveToken|null):Promise<{module:GameModuleRecord;revision:AssetRevision|null;universalAssets?:readonly UniversalDraftAsset[]}> {
    const gameType =
      input.game_type !== undefined ? parseGameIntegrationType(input.game_type) : 'standard_study';
    const internalSession=gameType==='study_session'&&sessionSource!==undefined;
    const internalAdventure=gameType==='study_adventure'&&adventureSource!==undefined&&!coordinated;
    const internalIndependent=gameType==='independent'&&independentSource!==undefined&&!coordinated;
    if (!internalSession&&!internalAdventure&&!internalIndependent&&(!isIntegrationTypeEnabled(gameType) || gameType !== 'standard_study')) {
      throw new Error(
        `Unsupported game integration type "${gameType}". Use the dedicated project save/import operations for Session, Adventure, or Independent games.`
      );
    }
    const now = new Date().toISOString();
    const id = input.id?.trim() || generateId('gmod');
    assertOrdinaryModuleMutation(this.sqlite.raw,id);
    const existing = queryOne(
      this.sqlite.raw,
      'SELECT id, created_at, portable_package, is_builtin, is_compiled_app, game_type FROM game_modules WHERE id = ?',
      [id]
    );
    if (id === 'standard' || Number(existing?.is_builtin) === 1) {
      throw new Error('Built-in Study Standard cannot be overwritten.');
    }
    if (existing) {
      const existingType = resolveStoredGameIntegrationType(existing.game_type);
      if (existingType !== gameType) {
        throw new Error(
          `Module "${id}" belongs to a different game integration type ("${existingType}") and cannot be overwritten.`
        );
      }
    }
    if (existing?.portable_package || Number(existing?.is_compiled_app) === 1) throw new Error('Choose an editable Game project.');
    const original=projectSaveToken(this.sqlite.raw,id);
    const expected=universalExpected!==undefined?universalExpected:independentSource?independentSource.expected:adventureSource?adventureSource.expected:sessionSource?sessionSource.expected:coordinated?coordinated.expected:original;
    if(!sameProjectSaveToken(original,expected)) throw new LocalLibraryConflictError();
    if(!coordinated&&!(universalInputs!==undefined)&&original?.assetRevision) throw new Error('This project requires a coordinated source and asset save.');
    if(original?.universalRevision&&universalInputs===undefined)throw Error('This project requires a coordinated universal source and asset save.');
    if(universalInputs!==undefined&&coordinated)throw Error('Cannot combine legacy and universal coordinated saves.');
    const createdAt = existing?.created_at ? String(existing.created_at) : now;
    const framework = normalizeFramework(input.framework);
    const stateVersion = (internalAdventure || internalIndependent) ? normalizeSaveStateVersion(input.state_version ?? 1) : 1;
    const validatedSupportedTypes = internalIndependent
      ? validateIndependentSupportedTypes(input.supported_types)
      : internalAdventure
      ? validateAdventureSupportedTypes(input.supported_types)
      : internalSession
      ? validateSessionSupportedTypes(input.supported_types)
      : assertValidModuleAuthoringSupportedTypes(
          gameType,
          input.supported_types
        );

    const normalized = normalizeModuleFiles(
      framework,
      input.source_code,
      input.files ? JSON.stringify(input.files) : null,
      input.entry_file
    );

    if(internalSession){
      if(!isSessionFrameworkSupported(input.framework)||!isSessionFrameworkSupported(framework)||(!coordinated&&universalInputs===undefined&&original?.assetRevision)||!isSessionEntryPath(framework,normalized.entry_file)||!normalized.files.length||normalized.files.some(file=>!isSessionSourcePath(framework,file.path))||!normalized.source_code.trim())throw Error('Session projects require nonempty supported framework source without binary assets.');
      if(coordinated&&coordinated.inputs.length>0&&framework!=='vanilla')throw Error('Binary assets are only supported for editable Vanilla Session Games.');
      assertSessionSourceFiles(framework,normalized.files,normalized.entry_file,normalized.source_code);
    }
    if(internalAdventure){
      if(!isAdventureFrameworkSupported(input.framework)||!isAdventureFrameworkSupported(framework)||(!coordinated&&universalInputs===undefined&&original?.assetRevision)||!isAdventureEntryPath(framework,normalized.entry_file)||!normalized.files.length||normalized.files.some(file=>!isAdventureSourcePath(framework,file.path))||!normalized.source_code.trim())throw Error('Adventure projects require nonempty supported framework source without binary assets.');
      if(validateProjectFiles(framework,normalized.files,normalized.entry_file,true,true,true).some(d=>d.severity==='error'))throw Error('Fix adventure project diagnostics before saving.');
    }
    if(internalIndependent){
      if(!isIndependentFrameworkSupported(input.framework)||!isIndependentFrameworkSupported(framework)||(!coordinated&&universalInputs===undefined&&original?.assetRevision)||!isIndependentEntryPath(framework,normalized.entry_file)||!normalized.files.length||normalized.files.some(file=>!isIndependentSourcePath(framework,file.path))||!normalized.source_code.trim())throw Error('Independent games require nonempty supported framework source without binary assets.');
      if(validateProjectFiles(framework,normalized.files,normalized.entry_file,true,true,true).some(d=>d.severity==='error'))throw Error('Fix independent game project diagnostics before saving.');
    }
    // Snapshot source fields before hashing assets or waiting for the queue.
    const name=input.name.trim()||'Custom Game Module';
    const bundleName=input.bundle_name?.trim()||null;
    const description=input.description.trim();
    const projectDescriptor={framework,files:normalized.files,entryFile:normalized.entry_file,sourceCode:normalized.source_code};
    const localEngine=localEngineForProject(projectDescriptor);
    const requiredBundleIds=projectRequiredBundleIds(projectDescriptor);
    if(localEngine==='mixed')throw Error('Choose one local 3D engine per project.');
    if((localEngine||requiredBundleIds.length>0)&&validateProjectFiles(framework,normalized.files,normalized.entry_file,true,true,true).some(d=>d.severity==='error'))throw Error('Fix local packaged project errors before saving.');
    const hasUniversalAssets=Boolean(universalInputs&&universalInputs.length>0);
    const installed=!internalSession&&!internalAdventure&&!internalIndependent&&Boolean(input.installed)&&!localEngine&&requiredBundleIds.length===0&&!hasUniversalAssets;
    if(!internalSession&&input.session_requirements!==undefined&&input.session_requirements!==null){
      throw new Error('Only Study Session game modules can declare session_requirements.');
    }
    const sessionRequirementsJson=internalSession?serializeSessionRequirements(input.session_requirements):null;
    const supportedTypesJson=JSON.stringify(validatedSupportedTypes);
    const saveSource=(db:Database):GameModuleRecord=>{
      assertOrdinaryModuleMutation(db,id);
      if(!sameProjectSaveToken(projectSaveToken(db,id),expected)) throw new LocalLibraryConflictError();
      if(!coordinated&&!(universalInputs!==undefined)&&getAssetReference(db,id)) throw new Error('This project requires a coordinated source and asset save.');
      if(Number(queryOne(db,'SELECT is_compiled_app FROM game_modules WHERE id=?',[id])?.is_compiled_app)===1) throw new Error('Choose an editable Game project.');
      db.run(
        `INSERT INTO game_modules (
          id, name, bundle_name, description, game_type, framework, supported_types_json, installed, is_builtin, source_code, files_json, entry_file, state_version, session_requirements_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          bundle_name = excluded.bundle_name,
          description = excluded.description,
          game_type = excluded.game_type,
          framework = excluded.framework,
          supported_types_json = excluded.supported_types_json,
          installed = excluded.installed,
          source_code = excluded.source_code,
          files_json = excluded.files_json,
          entry_file = excluded.entry_file,
          state_version = excluded.state_version,
          session_requirements_json = excluded.session_requirements_json,
          updated_at = excluded.updated_at`,
        [
          id,
          name,
          bundleName,
          description,
          gameType,
          framework,
          supportedTypesJson,
          installed ? 1 : 0,
          normalized.source_code,
          JSON.stringify(normalized.files),
          normalized.entry_file,
          stateVersion,
          sessionRequirementsJson,
          createdAt,
          now,
        ]
      );
      return rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[id])!);
    };
    if(universalInputs!==undefined){
      const textPaths=new Set([...normalized.files.map(f=>f.path),normalized.entry_file].map(p=>p.toLowerCase()));
      const seenAssetPaths=new Set<string>();
      const totalBytes=universalInputs.reduce((sum,item)=>sum+item.bytes.byteLength,0);
      await assertQuotaForStagedBytes(totalBytes);
      const normalizedInputs = universalInputs.map(asset=>{
        const normalizedPath=validateAssetPath(asset.path);
        const lower=normalizedPath.toLowerCase();
        if(textPaths.has(lower))throw Error(`Asset path "${normalizedPath}" collides with a project source file.`);
        if(seenAssetPaths.has(lower))throw Error(`Duplicate asset path collision: "${normalizedPath}".`);
        seenAssetPaths.add(lower);
        return { path: normalizedPath, bytes: asset.bytes };
      });
      const checkedAssets = await validateUniversalAssetBatchAsync(normalizedInputs, {strictSessionGlb:gameType==='study_session'});
      validateAssetReferenceGraph(checkedAssets);
      const contentStore=await this.getContentObjectBackend();
      if(!this.contentBackendOverride&&contentStore.backendKind==='memory')throw Error('Persistent binary storage is unavailable.');
      const existingManifest = readUniversalAssetManifest(this.sqlite.raw, id);
      const commitInputs: UniversalAssetCommitInput[] = checkedAssets.map(a=>({
        path:a.path,mimeType:a.mimeType,bytes:a.bytes,
        ...(a.width!==undefined?{width:a.width}:{}),
        ...(a.height!==undefined?{height:a.height}:{}),
      }));

      let saved:GameModuleRecord|undefined;
      let manifest:UniversalAssetManifest;
      if(original?.assetRevision){
        const nextRevision=crypto.randomUUID();
        const stagedManifest=await stageVerifiedUniversalAssets({contentStore,moduleId:id,targetRevision:nextRevision,assets:commitInputs,reuseFromManifest:existingManifest});
        const journalId=`amj_${crypto.randomUUID()}`;
        await this.sqlite.deleteProjectWithAssets(id,original.assetRevision,db=>{
          saved=saveSource(db);
          if(stagedManifest.entries.length===0){
            db.run('DELETE FROM project_asset_manifests WHERE module_id=?',[id]);
          }else{
            db.run(
              `INSERT INTO project_asset_manifests (module_id,revision,manifest_json,total_bytes,file_count,storage_backend,updated_at)
               VALUES (?,?,?,?,?,?,?)
               ON CONFLICT(module_id) DO UPDATE SET
                 revision=excluded.revision,manifest_json=excluded.manifest_json,total_bytes=excluded.total_bytes,
                 file_count=excluded.file_count,storage_backend=excluded.storage_backend,updated_at=excluded.updated_at`,
              [id,nextRevision,JSON.stringify(stagedManifest),stagedManifest.totalBytes,stagedManifest.entries.length,stagedManifest.storageBackend,stagedManifest.updatedAt]
            );
          }
          db.run(
            `INSERT INTO asset_migration_journal (id,module_id,source_revision,target_revision,state,staged_digests_json,grace_until,error_text,created_at,updated_at)
             VALUES (?,?,?,?,'committed',?,NULL,NULL,?,?)`,
            [journalId,id,original.assetRevision,nextRevision,JSON.stringify(stagedManifest.entries.map(e=>e.digest)),stagedManifest.updatedAt,stagedManifest.updatedAt]
          );
        });
        manifest=stagedManifest;
      }else{
        manifest=await commitUniversalAssetManifest({sqlite:this.sqlite,contentStore,moduleId:id,expectedRevision:expected?.universalRevision??null,deleteWhenEmpty:true,
          reuseFromManifest:existingManifest,
          assets:commitInputs,
          assertSourceCompatibility:db=>{saved=saveSource(db);}});
      }
      if(!saved)throw new LocalLibraryConflictError();
      await this.syncWorkspaceCasLeases();
      if(checkedAssets.length)void requestPersistentStorage();
      const compatAssets:PreparedCandidateAsset[]=checkedAssets.map(a=>({
        descriptor:{
          path:a.path,
          mediaType:(a.mimeType==='image/png'||a.mimeType==='image/jpeg'||a.mimeType==='image/webp'||a.mimeType==='model/gltf-binary'?a.mimeType:'model/gltf-binary'),
          byteLength:a.byteLength,
          sha256:(manifest.entries.find(e=>e.path===a.path)?.digest??'sha256:'+'0'.repeat(64)).slice(7),
        },
        bytes:a.bytes,
      }));
      const universalAssets: UniversalDraftAsset[] = checkedAssets.map((a) => {
        const entry = manifest.entries.find((e) => e.path === a.path);
        const sha256 = (entry?.digest ?? 'sha256:' + '0'.repeat(64)).slice(7);
        return Object.freeze({
          descriptor: Object.freeze({
            path: a.path,
            mimeType: a.mimeType,
            category: a.category,
            byteLength: a.byteLength,
            sha256,
            ...(a.width !== undefined ? { width: a.width } : {}),
            ...(a.height !== undefined ? { height: a.height } : {}),
            ...(a.sanitized ? { sanitized: true } : {}),
            referencedPaths: a.referencedPaths,
          }),
          bytes: a.bytes,
        });
      });
      return {
        module: saved,
        revision: checkedAssets.length ? { revision: manifest.revision, assets: compatAssets } : null,
        universalAssets: Object.freeze(universalAssets),
      };
    }
    if(coordinated) {
      const saved=await this.sqlite.saveProjectWithAssets(id,expected?.assetRevision??null,coordinated.inputs,
        [...normalized.files.map(file=>file.path),normalized.entry_file],coordinated.budget,saveSource,coordinated.backupLimits?{limits:coordinated.backupLimits,buildLibrary:db=>this.buildLibraryBackup(db),buildSaveRecords:db=>this.hasSaveBearingRecords(db)?this.buildSaveLibraryRecords(db):undefined}:undefined);
      return {module:saved.value,revision:saved.revision};
    }
    return {module:await this.sqlite.runInTransaction(saveSource),revision:null};
  }

  async installCompiledRunnableApp(input: {
    id?: string;
    name: string;
    bundle_name?: string | null;
    description: string;
    game_type?: GameIntegrationType;
    framework: GameFrameworkId;
    supported_types: StudyItemType[];
    compiled_html: string;
    installed?: boolean;
  }): Promise<GameModuleRecord> {
    const gameType =
      input.game_type !== undefined ? parseGameIntegrationType(input.game_type) : 'standard_study';
    if (!isIntegrationTypeEnabled(gameType) || gameType !== 'standard_study') {
      throw new Error(
        `Unsupported game integration type "${gameType}". Use the dedicated Session game save/import operation for Study Session Games, or choose Standard Study Games.`
      );
    }
    const now = new Date().toISOString();
    const id = input.id?.trim() || generateId('gapp');
    assertOrdinaryModuleMutation(this.sqlite.raw,id);
    const existing = queryOne(
      this.sqlite.raw,
      'SELECT id, created_at, portable_package, is_builtin, game_type FROM game_modules WHERE id = ?',
      [id]
    );
    if (id === 'standard' || Number(existing?.is_builtin) === 1) {
      throw new Error('Built-in Study Standard cannot be overwritten.');
    }
    if (existing) {
      const existingType = resolveStoredGameIntegrationType(existing.game_type);
      if (existingType !== gameType) {
        throw new Error(
          `Module "${id}" belongs to a different game integration type ("${existingType}") and cannot be overwritten.`
        );
      }
    }
    if (existing?.portable_package) throw new Error('Choose a separate name for the runnable app.');
    const createdAt = existing?.created_at ? String(existing.created_at) : now;
    const framework = normalizeFramework(input.framework);
    const validatedSupportedTypes = assertValidModuleAuthoringSupportedTypes(
      gameType,
      input.supported_types
    );
    const shouldInstall = input.installed !== false;
    // Marked v1 texture apps are validated before any durable write.
    await validateRunnableTextureApp(input.compiled_html);

    await this.sqlite.runInTransaction((db) => {
      assertOrdinaryModuleMutation(db,id);
      if(getAssetReference(db,id)) throw new Error('Asset-bearing projects require coordinated source and asset editing.');
      db.run(
        `INSERT INTO game_modules (
          id, name, bundle_name, description, game_type, framework, supported_types_json, installed, is_builtin, is_compiled_app, compiled_html, source_code, files_json, entry_file, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, '', NULL, NULL, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          bundle_name = excluded.bundle_name,
          description = excluded.description,
          game_type = excluded.game_type,
          framework = excluded.framework,
          supported_types_json = excluded.supported_types_json,
          installed = excluded.installed,
          is_compiled_app = 1,
          compiled_html = excluded.compiled_html,
          updated_at = excluded.updated_at`,
        [
          id,
          input.name.trim() || 'Imported Runnable App',
          input.bundle_name?.trim() || null,
          input.description.trim(),
          gameType,
          framework,
          JSON.stringify(validatedSupportedTypes),
          shouldInstall ? 1 : 0,
          input.compiled_html,
          createdAt,
          now,
        ]
      );
    });

    const saved = queryOne(this.sqlite.raw, 'SELECT * FROM game_modules WHERE id = ?', [id]);
    return rowToGameModule(saved!);
  }

  async installPortableGamePackage(raw: string, name = ''): Promise<GameModuleRecord> {
    const game = await parsePortableGamePackage(raw);
    const id = portableModuleId(game);
    assertOrdinaryModuleMutation(this.sqlite.raw,id);
    const now = new Date().toISOString();
    await this.sqlite.runInTransaction((db) => {
      assertOrdinaryModuleMutation(db,id);
      const existing = queryOne(
        db,
        'SELECT portable_package, is_builtin, game_type FROM game_modules WHERE id = ?',
        [id]
      );
      if (existing) {
        if (Number(existing.is_builtin) === 1) {
          throw new Error('Built-in Study Standard cannot be overwritten.');
        }
        const existingType = resolveStoredGameIntegrationType(existing.game_type);
        if (existingType !== 'standard_study') {
          throw new Error(
            `Module "${id}" belongs to a different game integration type ("${existingType}") and cannot be overwritten.`
          );
        }
        if (existing.portable_package !== raw) {
          throw new Error('A different package already uses this Game version.');
        }
        db.run('UPDATE game_modules SET installed=1,updated_at=? WHERE id=?', [now, id]);
        return;
      }
      db.run(`INSERT INTO game_modules (
        id,name,description,game_type,framework,supported_types_json,installed,is_builtin,is_compiled_app,
        portable_package,source_code,created_at,updated_at
      ) VALUES (?,?,?,'standard_study','vanilla',?,1,0,1,?,'',?,?)`, [
        id, name.trim().slice(0, 160) || `Online Game v${game.version}`,
        `Saved Online Game v${game.version}`, JSON.stringify([game.itemType]), game.raw, now, now,
      ]);
    });
    return rowToGameModule(queryOne(this.sqlite.raw, 'SELECT * FROM game_modules WHERE id = ?', [id])!);
  }

  async readSavedProjectAssets(moduleId:string,budget:AssetBudget):Promise<{module:GameModuleRecord;token:ProjectAssetSaveToken;revision:AssetRevision|null}> {
    const token=this.getProjectAssetSaveToken(moduleId);
    const row=queryOne(this.sqlite.raw,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
    if(!token||!row)throw Error('Saved project no longer exists.');
    if(token.universalRevision)throw Error('This operation uses the legacy asset format and cannot represent quota-backed assets.');
    const module=rowToGameModule(row);
    const revision=await this.sqlite.readProjectAssets(moduleId,budget);
    if(!sameProjectSaveToken(token,this.getProjectAssetSaveToken(moduleId)))throw new LocalLibraryConflictError();
    return {module,token,revision};
  }

  /** Convert the exact saved project in place; never remove source before durable runnable preservation. */
  async retainRunnableAndDeleteSource(expected:ProjectAssetSaveToken):Promise<GameModuleRecord> {
    const {moduleId,assetRevision}=expected;
    if(!sameProjectSaveToken(this.getProjectAssetSaveToken(moduleId),expected))throw new LocalLibraryConflictError();
    const loaded=await this.readSavedProjectAssets(moduleId,DRAFT_TEXTURE_LIMITS.assets);
    if(!sameProjectSaveToken(loaded.token,expected))throw new LocalLibraryConflictError();
    const mod=loaded.module;
    if(mod.is_builtin||mod.is_compiled_app||mod.portable_package||mod.game_type!=='standard_study'||mod.supported_types.length!==1)throw Error('Choose a saved editable single-type Standard project.');
    const framework=mod.framework??'vanilla';
    const project=normalizeProjectFiles(framework,mod.files,mod.entry_file,mod.source_code);
    if(!project.files.find(file=>file.path===project.entryFile)?.content.trim())throw Error('The saved project has an empty entry. Source was not deleted.');
    if(validateProjectFiles(framework,project.files,project.entryFile,true,true,true).some(d=>d.severity==='error'))throw Error('Fix saved project errors before deleting editable code.');
    const opts={name:mod.name,bundle_name:mod.bundle_name,description:mod.description,framework,supportedType:mod.supported_types[0],files:project.files,entryFile:project.entryFile,sourceCode:mod.source_code};
    const html=await buildPreparedRunnableApp(opts,loaded.revision?.assets);
    const parsed=parseRunnableAppHtml(html);
    if(!parsed.ok)throw Error(parsed.error);
    await validateRunnableTextureApp(html);
    const sample=CANONICAL_SEED_FIXTURE.items.find(item=>item.item_type===opts.supportedType);
    if(!sample)throw Error('No compatible sample item.');
    const compiled={...mod,is_compiled_app:true,compiled_html:html,source_code:'',files:undefined,entry_file:undefined};
    const prepared=prepareStandardStudyRuntime({module:compiled,item:sample,purpose:'practice'});
    if(!prepared.ok)throw Error(prepared.error);
    let retained:GameModuleRecord|undefined;
    const convert=(db:Database)=>{
      const row=queryOne(db,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
      // Coordinated deletion removes the asset reference before this callback.
      if(!row||Number(row.is_builtin)||Number(row.is_compiled_app)||JSON.stringify(row)!==expected.sourceSignature)throw new LocalLibraryConflictError();
      db.run("UPDATE game_modules SET is_compiled_app=1,compiled_html=?,source_code='',files_json=NULL,entry_file=NULL,updated_at=? WHERE id=?",[html,new Date().toISOString(),moduleId]);
      retained=rowToGameModule(queryOne(db,'SELECT * FROM game_modules WHERE id=?',[moduleId])!);
    };
    if(assetRevision)await this.sqlite.deleteProjectWithAssets(moduleId,assetRevision,convert);
    else await this.sqlite.runInTransaction(db=>{
      if(!sameProjectSaveToken(projectSaveToken(db,moduleId),expected))throw new LocalLibraryConflictError();
      convert(db);
    });
    if(!retained)throw new LocalLibraryConflictError();
    return retained;
  }

  async deleteCustomGameModuleWithAssets(expected:ProjectAssetSaveToken):Promise<void> {
    const {moduleId,assetRevision}=expected;
    if(!sameProjectSaveToken(this.getProjectAssetSaveToken(moduleId),expected))throw new LocalLibraryConflictError();
    if(!assetRevision)throw Error('Expected a saved binary project.');
    await this.sqlite.deleteProjectWithAssets(moduleId,assetRevision,db=>{
      const row=queryOne(db,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
      if(!row||Number(row.is_builtin)||JSON.stringify(row)!==expected.sourceSignature)throw new LocalLibraryConflictError();
      db.run('DELETE FROM asset_migration_journal WHERE module_id=?',[moduleId]);
      db.run('DELETE FROM project_asset_manifests WHERE module_id=?',[moduleId]);
      db.run('DELETE FROM activity_completion_receipts WHERE module_id=?',[moduleId]);
      db.run('DELETE FROM game_saves WHERE module_id=?',[moduleId]);
      db.run('DELETE FROM game_modules WHERE id=? AND is_builtin=0',[moduleId]);
    });
    await this.syncWorkspaceCasLeases();
  }

  async deleteCustomGameModule(moduleId: string, expected?:ProjectAssetSaveToken): Promise<void> {
    assertOrdinaryModuleMutation(this.sqlite.raw,moduleId);
    await this.sqlite.runInTransaction((db) => {
      assertOrdinaryModuleMutation(db,moduleId);
      if(expected&&!sameProjectSaveToken(projectSaveToken(db,moduleId),expected))throw new LocalLibraryConflictError();
      if(getAssetReference(db,moduleId))throw Error('FOREIGN KEY protection: use coordinated project and asset deletion.');
      if (moduleId === 'standard') return;
      const row = queryOne(db, 'SELECT is_builtin FROM game_modules WHERE id = ?', [moduleId]);
      if (!row || Number(row.is_builtin) === 1) return;
      db.run('DELETE FROM asset_migration_journal WHERE module_id = ?', [moduleId]);
      db.run('DELETE FROM project_asset_manifests WHERE module_id = ?', [moduleId]);
      db.run('DELETE FROM activity_completion_receipts WHERE module_id = ?', [moduleId]);
      db.run('DELETE FROM game_saves WHERE module_id = ?', [moduleId]);
      db.run('DELETE FROM game_modules WHERE id = ? AND is_builtin = 0', [moduleId]);
    });
    await this.syncWorkspaceCasLeases();
  }

  listStudySets(): StudySet[] {
    const rows = queryAll(
      this.sqlite.raw,
      'SELECT * FROM study_sets ORDER BY updated_at DESC'
    );
    return rows.map(rowToStudySet);
  }

  listStudySetsWithCounts(): Array<StudySet & { itemCount: number }> {
    const rows = queryAll(
      this.sqlite.raw,
      `SELECT s.*, COALESCE(c.cnt, 0) as item_count
       FROM study_sets s
       LEFT JOIN (
         SELECT study_set_id, COUNT(*) as cnt
         FROM study_items
         WHERE item_type IN (${ACTIVE_TYPES_SQL})
         GROUP BY study_set_id
       ) c ON c.study_set_id = s.id
       ORDER BY s.updated_at DESC`
    );
    return rows.map((row) => ({
      ...rowToStudySet(row),
      itemCount: Number(row.item_count ?? 0),
    }));
  }

  getStudySetWithItems(studySetId: string): StudySetWithItems | null {
    const setRow = queryOne(
      this.sqlite.raw,
      'SELECT * FROM study_sets WHERE id = ?',
      [studySetId]
    );
    if (!setRow) return null;
    const itemRows = queryAll(
      this.sqlite.raw,
      `SELECT * FROM study_items WHERE study_set_id = ? AND item_type IN (${ACTIVE_TYPES_SQL}) ORDER BY position ASC`,
      [studySetId]
    );
    return {
      ...rowToStudySet(setRow),
      items: itemRows.map(rowToStudyItem),
    };
  }

  async addStudyImage(setId: string, image: StudyImage): Promise<string> {
    let id = image.id;
    await this.sqlite.runInTransaction(db => {
      // Reusing a picture on several sides or after undo costs one copy per set.
      const lookup = db.prepare('SELECT asset_id FROM study_images WHERE study_set_id=? AND bytes=? LIMIT 1');
      try {
        lookup.bind([setId, image.bytes]);
        if (lookup.step()) {
          id = String(lookup.get()[0]);
          return;
        }
      } finally {
        lookup.free();
      }
      storeImages(db, setId, [], [image]);
    });
    return id;
  }

  getStudyImage(setId: string, assetId: string): StudyImage {
    return readImage(this.sqlite.raw, setId, assetId);
  }

  async createStudySet(input: {
    images?: StudyImage[];
    id?: string;
    title: string;
    description?: string;
    subject?: string;
    tags?: string[];
    items?: CanonicalStudyItem[];
  }): Promise<StudySetWithItems> {
    const id = input.id ?? generateId('set');
    const now = new Date().toISOString();
    const itemsToInsert = input.items ?? [];
    if (itemsToInsert.some(item => !isActiveStudyItemType(item.item_type))) throw new Error('A retired study item cannot be added.');

    await this.sqlite.runInTransaction((db) => {
      db.run(
        `INSERT INTO study_sets (id, title, description, subject, tags_json, created_at, updated_at, last_studied_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          id,
          input.title.trim() || 'Untitled Study Set',
          input.description ?? '',
          input.subject?.trim() || 'General',
          JSON.stringify(input.tags ?? []),
          now,
          now,
        ]
      );

      storeImages(db, id, itemsToInsert, input.images);
      itemsToInsert.forEach((item, idx) => {
        const itemId = generateId('item');
        db.run(
          `INSERT INTO study_items (id, study_set_id, position, item_type, data_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [itemId, id, idx, item.item_type, JSON.stringify(item), now, now]
        );
      });
    });

    return this.getStudySetWithItems(id)!;
  }

  async saveStudySetAndItems(input: {
    replacementImages?: StudyImage[];
    id: string;
    title: string;
    description: string;
    subject: string;
    tags: string[];
    items: Array<{ id?: string; data: CanonicalStudyItem }>;
    recordRevisions?: boolean;
    expectedUpdatedAt?: string;
  }): Promise<StudySetWithItems> {
    if (input.items.some(entry => !isActiveStudyItemType(entry.data.item_type))) throw new Error('A retired study item cannot be saved.');
    const now = new Date().toISOString();
    await this.sqlite.runInTransaction((db) => {
      const baseline = queryOne<{updated_at:string}>(db,'SELECT updated_at FROM study_sets WHERE id = ?',[input.id]);
      if(!baseline) throw new Error('This study set no longer exists.');
      if(input.expectedUpdatedAt !== undefined && baseline.updated_at !== input.expectedUpdatedAt) {
        throw new Error('The saved study set changed in another editor. Reopen it before saving; keep your recovery draft.');
      }
      db.run(
        `UPDATE study_sets
         SET title = ?, description = ?, subject = ?, tags_json = ?, updated_at = ?
         WHERE id = ?`,
        [
          input.title.trim() || 'Untitled Study Set',
          input.description,
          input.subject.trim() || 'General',
          JSON.stringify(input.tags),
          now,
          input.id,
        ]
      );

      if (input.replacementImages) db.run('DELETE FROM study_images WHERE study_set_id=?', [input.id]);
      storeImages(db, input.id, input.items.map(entry => entry.data), input.replacementImages);
      const existingRows = queryAll<{ id: string; data_json: string }>(
        db,
        `SELECT id, data_json FROM study_items WHERE study_set_id = ? AND item_type IN (${ACTIVE_TYPES_SQL})`,
        [input.id]
      );
      const existingMap = new Map(existingRows.map((r) => [r.id, r.data_json]));
      const incomingIds = new Set<string>();

      input.items.forEach((entry, index) => {
        const itemId = entry.id ?? generateId('item');
        incomingIds.add(itemId);
        const serialized = JSON.stringify(entry.data);
        const prevJson = existingMap.get(itemId);

        if (prevJson !== undefined) {
          if (input.recordRevisions !== false && prevJson !== serialized) {
            db.run(
              `INSERT INTO item_revisions (id, study_item_id, study_set_id, snapshot_json, created_at)
               VALUES (?, ?, ?, ?, ?)`,
              [generateId('rev'), itemId, input.id, prevJson, now]
            );
          }
          db.run(
            `UPDATE study_items
             SET position = ?, item_type = ?, data_json = ?, updated_at = ?
             WHERE id = ? AND study_set_id = ?`,
            [index, entry.data.item_type, serialized, now, itemId, input.id]
          );
        } else {
          db.run(
            `INSERT INTO study_items (id, study_set_id, position, item_type, data_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [itemId, input.id, index, entry.data.item_type, serialized, now, now]
          );
        }
      });

      for (const existingId of existingMap.keys()) {
        if (!incomingIds.has(existingId)) {
          db.run('DELETE FROM study_items WHERE id = ? AND study_set_id = ?', [
            existingId,
            input.id,
          ]);
        }
      }
    });

    return this.getStudySetWithItems(input.id)!;
  }

  async duplicateStudySet(studySetId: string): Promise<StudySetWithItems | null> {
    const source = this.getStudySetWithItems(studySetId);
    if (!source) return null;
    return this.createStudySet({
      title: `${source.title} (Copy)`,
      images: referencedImages(source.items.map(row => row.data)).map(id => this.getStudyImage(studySetId, id)),
      description: source.description,
      subject: source.subject,
      tags: [...source.tags],
      items: source.items.map((it) => JSON.parse(JSON.stringify(it.data)) as CanonicalStudyItem),
    });
  }

  async deleteStudySet(studySetId: string): Promise<void> {
    await this.sqlite.runInTransaction((db) => {
      db.run('DELETE FROM study_items WHERE study_set_id = ?', [studySetId]);
      db.run('DELETE FROM study_sets WHERE id = ?', [studySetId]);
    });
  }

  listItemRevisions(studyItemId: string): ItemRevision[] {
    const rows = queryAll(
      this.sqlite.raw,
      'SELECT * FROM item_revisions WHERE study_item_id = ? ORDER BY created_at DESC LIMIT 20',
      [studyItemId]
    );
    return rows.map((r) => ({
      id: String(r.id),
      study_item_id: String(r.study_item_id),
      study_set_id: String(r.study_set_id),
      snapshot_json: String(r.snapshot_json),
      created_at: String(r.created_at),
    }));
  }

  private rowToStudySessionRecord(row: Record<string, unknown>): StudySessionRecord {
    return {
      id: String(row.id),
      study_set_id: String(row.study_set_id),
      mode: String(row.mode) as StudyModeType,
      total_items: Number(row.total_items),
      completed_items: Number(row.completed_items),
      correct_items: Number(row.correct_items),
      average_score: Number(row.average_score),
      started_at: String(row.started_at),
      completed_at: row.completed_at ? String(row.completed_at) : null,
    };
  }

  getStudySessionByCompletionId(completionId: string): StudySessionRecord | null {
    const clean = completionId.trim();
    if (!clean) return null;
    const row = queryOne(
      this.sqlite.raw,
      'SELECT * FROM study_sessions WHERE completion_id = ?',
      [clean]
    );
    return row ? this.rowToStudySessionRecord(row) : null;
  }

  private insertStudySessionInTransaction(
    db: Database,
    input: {
      sessionId: string;
      completionId?: string;
      studySetId: string;
      mode: StudyModeType;
      attempts: Array<{
        studySetId?: string;
        studyItemId: string;
        itemType: StudyItemType;
        strategy: EvaluatorStrategy;
        userResponse: unknown;
        isCorrect: boolean;
        isCompletionOnly: boolean;
        score: number;
      }>;
      startedAt: string;
      completedAt: string;
    }
  ): StudySessionRecord {
    const cleanCompletionId = input.completionId?.trim() || null;
    if (cleanCompletionId) {
      const existing = queryOne(
        db,
        'SELECT * FROM study_sessions WHERE completion_id = ?',
        [cleanCompletionId]
      );
      if (existing) {
        return this.rowToStudySessionRecord(existing);
      }
    }

    const total = input.attempts.length;
    const autoAttempts = input.attempts.filter((a) => !a.isCompletionOnly);
    const correctCount = input.attempts.filter((a) => a.isCorrect && !a.isCompletionOnly).length;
    const averageScore =
      autoAttempts.length > 0
        ? autoAttempts.reduce((acc, a) => acc + a.score, 0) / autoAttempts.length
        : 1;

    const touchedSetIds = new Set<string>([input.studySetId]);
    for (const a of input.attempts) {
      if (a.studySetId) touchedSetIds.add(a.studySetId);
    }

    db.run(
      `INSERT INTO study_sessions (
        id, study_set_id, mode, total_items, completed_items, correct_items, average_score, started_at, completed_at, completion_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.sessionId,
        input.studySetId,
        input.mode,
        total,
        total,
        correctCount,
        Number(averageScore.toFixed(4)),
        input.startedAt,
        input.completedAt,
        cleanCompletionId,
      ]
    );

    for (const att of input.attempts) {
      const needsReview = !att.isCompletionOnly && att.score < 1 ? 1 : 0;
      const targetSetId = att.studySetId ?? input.studySetId;
      db.run(
        `INSERT INTO study_attempts (
          id, session_id, study_set_id, study_item_id, item_type, strategy,
          user_response_json, is_correct, is_completion_only, score, needs_review, attempted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          generateId('att'),
          input.sessionId,
          targetSetId,
          att.studyItemId,
          att.itemType,
          att.strategy,
          JSON.stringify(att.userResponse),
          att.isCorrect ? 1 : 0,
          att.isCompletionOnly ? 1 : 0,
          att.score,
          needsReview,
          input.completedAt,
        ]
      );
    }

    for (const sId of touchedSetIds) {
      db.run('UPDATE study_sets SET last_studied_at = ? WHERE id = ?', [input.completedAt, sId]);
    }

    return {
      id: input.sessionId,
      study_set_id: input.studySetId,
      mode: input.mode,
      total_items: total,
      completed_items: total,
      correct_items: correctCount,
      average_score: Number(averageScore.toFixed(4)),
      started_at: input.startedAt,
      completed_at: input.completedAt,
    };
  }

  async recordStudySession(input: {
    completionId?: string;
    studySetId: string;
    mode: StudyModeType;
    attempts: Array<{
      studySetId?: string;
      studyItemId: string;
      itemType: StudyItemType;
      strategy: EvaluatorStrategy;
      userResponse: unknown;
      isCorrect: boolean;
      isCompletionOnly: boolean;
      score: number;
    }>;
    startedAt: string;
  }): Promise<StudySessionRecord> {
    const sessionId = generateId('sess');
    const now = new Date().toISOString();
    return this.sqlite.runInTransaction((db) =>
      this.insertStudySessionInTransaction(db, {
        sessionId,
        completionId: input.completionId,
        studySetId: input.studySetId,
        mode: input.mode,
        attempts: input.attempts,
        startedAt: input.startedAt,
        completedAt: now,
      })
    );
  }

  private rowToActivityReceipt(row: Record<string, unknown>): ActivityCompletionReceipt {
    const parsed = JSON.parse(String(row.receipt_json)) as ActivityCompletionReceipt;
    return {
      ...parsed,
      acknowledgedAt: row.acknowledged_at ? String(row.acknowledged_at) : parsed.acknowledgedAt ?? null,
    };
  }

  async recordAdventureActivityCompletion(
    input: RecordAdventureActivityCompletionInput
  ): Promise<ActivityCompletionReceipt> {
    if (!input.activityId.trim() || !input.moduleId.trim() || !input.completionFingerprint.trim()) {
      throw new Error('Activity receipt identity is incomplete.');
    }
    input=structuredClone(input);
    if (!input.attempts.length||input.attempts.length>MAX_ADVENTURE_ACTIVITY_ITEMS||input.attempts.some(a=>!Number.isFinite(a.score)||a.score<0||a.score>1||typeof a.isCorrect!=='boolean'||typeof a.isCompletionOnly!=='boolean')) {
      throw new Error('Activity completion requires a bounded valid reviewed attempt list.');
    }
    const summary=computeAdventureRewardSummary(input.attempts);
    if(Object.keys(summary).some(k=>summary[k as keyof AdventureRewardSummary]!==input.summary[k as keyof AdventureRewardSummary]))throw Error('Activity reward summary does not match reviewed attempts.');

    return this.sqlite.runInTransaction((db): ActivityCompletionReceipt => {
      const modRow = queryOne(db, 'SELECT * FROM game_modules WHERE id = ?', [
        input.moduleId,
      ]);
      if (!modRow || Number(modRow.is_builtin) === 1 || resolveStoredGameIntegrationType(modRow.game_type) !== 'study_adventure') {
        throw new Error('Official study receipts require a Study Adventure game module.');
      }
      if(isProtectedMarketplaceModuleId(db,input.moduleId)&&(!input.expectedLaunchToken||!hasConsistentManagedProjection(db,input.moduleId)))throw Error('Reopen the managed game before recording progress.');
      if(input.expectedLaunchToken!==undefined&&(Number(modRow.installed)!==1||computeAdventureLaunchToken(modRow,getEffectiveAssetRevisionToken(db,input.moduleId))!==input.expectedLaunchToken))throw Error('Adventure launch changed before activity completion.');

      const existing = queryOne(
        db,
        'SELECT * FROM activity_completion_receipts WHERE activity_id = ?',
        [input.activityId]
      );
      if (existing) {
        if (String(existing.module_id) !== input.moduleId) {
          throw new Error('Activity receipt belongs to a different game module.');
        }
        if (String(existing.completion_fingerprint) !== input.completionFingerprint) {
          throw new Error('Activity completion identity conflict. Existing receipt preserved.');
        }
        return structuredClone(this.rowToActivityReceipt(existing));
      }

      const allReceipts = queryAll<{ receipt_json: string }>(
        db,
        'SELECT receipt_json FROM activity_completion_receipts'
      );
      if (allReceipts.length >= ACTIVITY_RECEIPT_LIMITS.maxReceiptsPerAccount) {
        throw new Error('Activity completion receipt limit reached.');
      }

      const completedAt = input.completedAt ?? new Date().toISOString();
      const sessionId = generateId('sess');
      const receipt: ActivityCompletionReceipt = {
        activityId: input.activityId,
        moduleId: input.moduleId,
        integrationType: 'study_adventure',
        sessionId,
        completionFingerprint: input.completionFingerprint,
        completedAt,
        acknowledgedAt: null,
        summary: structuredClone(input.summary),
      };
      const receiptJson = JSON.stringify(receipt);
      const newBytes = utf8ByteLength(receiptJson);
      let existingBytes = 0;
      for (const r of allReceipts) {
        existingBytes += utf8ByteLength(String(r.receipt_json));
      }
      if (existingBytes + newBytes > ACTIVITY_RECEIPT_LIMITS.maxTotalReceiptBytes) {
        throw new Error('Activity completion receipt ledger byte budget exceeded.');
      }

      this.insertStudySessionInTransaction(db, {
        sessionId,
        studySetId: input.studySetId,
        mode: 'custom',
        attempts: input.attempts,
        startedAt: input.startedAt,
        completedAt,
      });

      db.run(
        `INSERT INTO activity_completion_receipts (
          activity_id, module_id, game_type, completion_fingerprint, session_id, receipt_json, created_at, acknowledged_at
        ) VALUES (?, ?, 'study_adventure', ?, ?, ?, ?, NULL)`,
        [
          input.activityId,
          input.moduleId,
          input.completionFingerprint,
          sessionId,
          receiptJson,
          completedAt,
        ]
      );

      return structuredClone(receipt);
    });
  }

  async acknowledgeActivityReceipt(
    moduleId: string,
    activityId: string,
    proof:{expectedLaunchToken:string;committedRevision:number}
  ): Promise<ActivityCompletionReceipt | null> {
    proof={...proof};
    return this.sqlite.runInTransaction((db): ActivityCompletionReceipt | null => {
      const mod=queryOne(db,'SELECT * FROM game_modules WHERE id=?',[moduleId]);
      if(!mod||Number(mod.installed)!==1||computeAdventureLaunchToken(mod,getEffectiveAssetRevisionToken(db,moduleId))!==proof.expectedLaunchToken)throw Error('Adventure launch changed before reward acknowledgement.');
      const save=queryOne(db,'SELECT * FROM game_saves WHERE module_id=? AND game_type=\'study_adventure\'',[moduleId]);
      if(!save||Number(save.revision)!==proof.committedRevision||!hasAppliedAdventureReceipt(JSON.parse(String(save.state_json)),activityId))throw Error('Reward acknowledgement requires the committed world checkpoint containing this receipt.');
      const existing = queryOne(
        db,
        "SELECT * FROM activity_completion_receipts WHERE activity_id = ? AND module_id = ? AND game_type = 'study_adventure'",
        [activityId, moduleId]
      );
      if (!existing) return null;
      if (existing.acknowledged_at) {
        return structuredClone(this.rowToActivityReceipt(existing));
      }
      const acknowledgedAt = new Date().toISOString();
      db.run(
        'UPDATE activity_completion_receipts SET acknowledged_at = ? WHERE activity_id = ?',
        [acknowledgedAt, activityId]
      );
      return structuredClone(
        this.rowToActivityReceipt({
          ...existing,
          acknowledged_at: acknowledgedAt,
        })
      );
    });
  }

  listPendingActivityReceipts(moduleId: string): ActivityCompletionReceipt[] {
    const rows = queryAll(
      this.sqlite.raw,
      "SELECT * FROM activity_completion_receipts WHERE module_id = ? AND game_type = 'study_adventure' AND acknowledged_at IS NULL ORDER BY created_at ASC",
      [moduleId]
    );
    return rows.map((row) => structuredClone(this.rowToActivityReceipt(row)));
  }

  getActivityReceipt(activityId: string): ActivityCompletionReceipt | null {
    const row = queryOne(
      this.sqlite.raw,
      'SELECT * FROM activity_completion_receipts WHERE activity_id = ?',
      [activityId]
    );
    return row ? structuredClone(this.rowToActivityReceipt(row)) : null;
  }

  listActivityReceipts(moduleId?: string): ActivityCompletionReceipt[] {
    const rows = moduleId
      ? queryAll(
          this.sqlite.raw,
          'SELECT * FROM activity_completion_receipts WHERE module_id = ? ORDER BY created_at ASC',
          [moduleId]
        )
      : queryAll(this.sqlite.raw, 'SELECT * FROM activity_completion_receipts ORDER BY created_at ASC');
    return rows.map((row) => structuredClone(this.rowToActivityReceipt(row)));
  }

  getItemProgressForSet(studySetId: string): Map<string, ItemProgressSummary> {
    const rows = queryAll(
      this.sqlite.raw,
      `SELECT
        study_item_id,
        COUNT(*) as attempts,
        SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct_count,
        MAX(score) as best_score,
        MAX(attempted_at) as last_attempted_at
       FROM study_attempts
       WHERE study_set_id = ? AND item_type IN (${ACTIVE_TYPES_SQL})
         AND study_item_id IN (SELECT id FROM study_items WHERE item_type IN (${ACTIVE_TYPES_SQL}))
       GROUP BY study_item_id`,
      [studySetId]
    );

    const latestRows = queryAll(
      this.sqlite.raw,
      `SELECT a.study_item_id, a.score, a.needs_review
       FROM study_attempts a
       INNER JOIN (
         SELECT study_item_id, MAX(attempted_at) as max_at
         FROM study_attempts
         WHERE study_set_id = ? AND item_type IN (${ACTIVE_TYPES_SQL})
         GROUP BY study_item_id
       ) latest ON latest.study_item_id = a.study_item_id AND latest.max_at = a.attempted_at
       WHERE a.study_set_id = ? AND a.item_type IN (${ACTIVE_TYPES_SQL})`,
      [studySetId, studySetId]
    );
    const latestMap = new Map(
      latestRows.map((r) => [
        String(r.study_item_id),
        { score: Number(r.score), needsReview: Number(r.needs_review) === 1 },
      ])
    );

    const map = new Map<string, ItemProgressSummary>();
    for (const r of rows) {
      const itemId = String(r.study_item_id);
      const latest = latestMap.get(itemId);
      map.set(itemId, {
        study_item_id: itemId,
        attempts: Number(r.attempts),
        correct_count: Number(r.correct_count),
        best_score: Number(r.best_score),
        last_score: latest?.score ?? Number(r.best_score),
        needs_review: latest?.needsReview ?? false,
        last_attempted_at: String(r.last_attempted_at),
      });
    }
    return map;
  }

  getSetProgressSummaries(): Map<string, SetProgressSummary> {
    const sets = this.listStudySets();
    const result = new Map<string, SetProgressSummary>();

    for (const set of sets) {
      const itemMap = this.getItemProgressForSet(set.id);
      const entries = Array.from(itemMap.values());
      const attempted = entries.length;
      const mastered = entries.filter((e) => e.last_score >= 0.99).length;
      const needsReview = entries.filter((e) => e.needs_review).length;

      const avgRow = queryOne<{ avg_score: number | null }>(
        this.sqlite.raw,
        `SELECT AVG(score) as avg_score
         FROM study_attempts
         WHERE study_set_id = ? AND is_completion_only = 0 AND item_type IN (${ACTIVE_TYPES_SQL})
           AND study_item_id IN (SELECT id FROM study_items WHERE item_type IN (${ACTIVE_TYPES_SQL}))`,
        [set.id]
      );

      result.set(set.id, {
        study_set_id: set.id,
        attempted_items: attempted,
        completed_items: attempted,
        mastered_items: mastered,
        needs_review_count: needsReview,
        average_accuracy:
          avgRow?.avg_score !== null && avgRow?.avg_score !== undefined
            ? Number(avgRow.avg_score)
            : 0,
        last_studied_at: set.last_studied_at,
      });
    }

    return result;
  }

  listRecentActivity(limit = 10): Array<{
    kind: 'study' | 'game';
    id: string;
    study_set_id: string;
    set_title: string;
    label: string;
    accuracy: number;
    timestamp: string;
  }> {
    const sets = new Map(this.listStudySets().map((s) => [s.id, s.title]));

    const studyRows = queryAll(
      this.sqlite.raw,
      `SELECT id, study_set_id, mode, average_score, completed_at
       FROM study_sessions
       WHERE completed_at IS NOT NULL
       ORDER BY completed_at DESC
       LIMIT ?`,
      [limit]
    );

    const gameRows = queryAll(
      this.sqlite.raw,
      `SELECT id, study_set_id, game_id, accuracy, completed_at
       FROM game_sessions
       ORDER BY completed_at DESC
       LIMIT ?`,
      [limit]
    );

    const combined = [
      ...studyRows.map((r) => ({
        kind: 'study' as const,
        id: String(r.id),
        study_set_id: String(r.study_set_id),
        set_title: sets.get(String(r.study_set_id)) ?? 'Multi-Set Session',
        label: String(r.mode).replace(/_/g, ' '),
        accuracy: Number(r.average_score),
        timestamp: String(r.completed_at),
      })),
      ...gameRows.map((r) => ({
        kind: 'game' as const,
        id: String(r.id),
        study_set_id: String(r.study_set_id),
        set_title: sets.get(String(r.study_set_id)) ?? 'Study Set',
        label: String(r.game_id).replace(/_/g, ' '),
        accuracy: Number(r.accuracy),
        timestamp: String(r.completed_at),
      })),
    ];

    return combined
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, limit);
  }

  async recordGameSession(input: {
    studySetId: string;
    gameId: GameId;
    difficulty: 'casual' | 'standard' | 'mastery';
    timed: boolean;
    durationSeconds: number;
    score: number;
    maxScore: number;
    accuracy: number;
    startedAt: string;
  }): Promise<{ session: GameSessionRecord; result: GameResultRecord }> {
    const sessionId = generateId('gsess');
    const now = new Date().toISOString();
    let savedResult!: GameResultRecord;

    await this.sqlite.runInTransaction((db) => {
      db.run(
        `INSERT INTO game_sessions (
          id, study_set_id, game_id, difficulty, timed, duration_seconds, score, max_score, accuracy, started_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sessionId,
          input.studySetId,
          input.gameId,
          input.difficulty,
          input.timed ? 1 : 0,
          input.durationSeconds,
          input.score,
          input.maxScore,
          input.accuracy,
          input.startedAt,
          now,
        ]
      );

      const existing = queryOne<Record<string, unknown>>(
        db,
        'SELECT * FROM game_results WHERE study_set_id = ? AND game_id = ?',
        [input.studySetId, input.gameId]
      );

      if (existing) {
        const nextHigh = Math.max(Number(existing.high_score), input.score);
        const nextAcc = Math.max(Number(existing.best_accuracy), input.accuracy);
        const nextPlays = Number(existing.plays_count) + 1;
        db.run(
          `UPDATE game_results
           SET game_session_id = ?, high_score = ?, best_accuracy = ?, plays_count = ?, last_played_at = ?
           WHERE id = ?`,
          [sessionId, nextHigh, nextAcc, nextPlays, now, String(existing.id)]
        );
        savedResult = {
          id: String(existing.id),
          game_session_id: sessionId,
          study_set_id: input.studySetId,
          game_id: input.gameId,
          high_score: nextHigh,
          best_accuracy: nextAcc,
          plays_count: nextPlays,
          last_played_at: now,
        };
      } else {
        const resId = generateId('gres');
        db.run(
          `INSERT INTO game_results (
            id, game_session_id, study_set_id, game_id, high_score, best_accuracy, plays_count, last_played_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
          [
            resId,
            sessionId,
            input.studySetId,
            input.gameId,
            input.score,
            input.accuracy,
            now,
          ]
        );
        savedResult = {
          id: resId,
          game_session_id: sessionId,
          study_set_id: input.studySetId,
          game_id: input.gameId,
          high_score: input.score,
          best_accuracy: input.accuracy,
          plays_count: 1,
          last_played_at: now,
        };
      }
    });

    return {
      session: {
        id: sessionId,
        study_set_id: input.studySetId,
        game_id: input.gameId,
        difficulty: input.difficulty,
        timed: input.timed,
        duration_seconds: input.durationSeconds,
        score: input.score,
        max_score: input.maxScore,
        accuracy: input.accuracy,
        started_at: input.startedAt,
        completed_at: now,
      },
      result: savedResult,
    };
  }

  listGameResults(studySetId?: string): GameResultRecord[] {
    const rows = studySetId
      ? queryAll(
          this.sqlite.raw,
          'SELECT * FROM game_results WHERE study_set_id = ? ORDER BY last_played_at DESC',
          [studySetId]
        )
      : queryAll(this.sqlite.raw, 'SELECT * FROM game_results ORDER BY last_played_at DESC');

    return rows.map((r) => ({
      id: String(r.id),
      game_session_id: String(r.game_session_id),
      study_set_id: String(r.study_set_id),
      game_id: String(r.game_id) as GameId,
      high_score: Number(r.high_score),
      best_accuracy: Number(r.best_accuracy),
      plays_count: Number(r.plays_count),
      last_played_at: String(r.last_played_at),
    }));
  }

  getPreferences(db:Database=this.sqlite.raw): UserPreferences {
    const row = queryOne(db, 'SELECT * FROM user_preferences WHERE id = 1');
    if (!row) {
      return {
        theme: 'dark',
        sound_enabled: true,
        reduced_motion: false,
        default_timer_enabled: false,
        default_timer_seconds: 120,
      };
    }
    return {
      theme: row.theme === 'light' ? 'light' : 'dark',
      sound_enabled: Number(row.sound_enabled) === 1,
      reduced_motion: Number(row.reduced_motion) === 1,
      default_timer_enabled: Number(row.default_timer_enabled) === 1,
      default_timer_seconds: Number(row.default_timer_seconds ?? 120),
    };
  }

  async savePreferences(prefs: UserPreferences): Promise<UserPreferences> {
    await this.sqlite.runInTransaction((db) => {
      db.run(
        `INSERT INTO user_preferences (
          id, theme, sound_enabled, reduced_motion, default_timer_enabled, default_timer_seconds
        ) VALUES (1, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          theme = excluded.theme,
          sound_enabled = excluded.sound_enabled,
          reduced_motion = excluded.reduced_motion,
          default_timer_enabled = excluded.default_timer_enabled,
          default_timer_seconds = excluded.default_timer_seconds`,
        [
          prefs.theme,
          prefs.sound_enabled ? 1 : 0,
          prefs.reduced_motion ? 1 : 0,
          prefs.default_timer_enabled ? 1 : 0,
          prefs.default_timer_seconds,
        ]
      );
    });
    return this.getPreferences();
  }

  async resetProgress(): Promise<void> {
    await this.sqlite.runInTransaction((db) => {
      db.run('DELETE FROM study_attempts');
      db.run('DELETE FROM study_sessions');
      db.run('DELETE FROM game_results');
      db.run('DELETE FROM game_sessions');
      db.run('UPDATE study_sets SET last_studied_at = NULL');
    });
  }

  listAssetBearingModuleIds():string[] {
    return queryAll(this.sqlite.raw,`SELECT module_id FROM game_asset_refs UNION SELECT p.module_id FROM project_asset_manifests p JOIN game_modules m ON m.id=p.module_id WHERE m.framework='vanilla' AND p.file_count>0 ORDER BY module_id`).map(row=>String(row.module_id));
  }

  listLegacyAssetBearingModuleIds():string[] {
    return queryAll(this.sqlite.raw,`SELECT module_id FROM game_asset_refs ORDER BY module_id`).map(row=>String(row.module_id));
  }

  hasSaveBearingRecords(db: Database = this.sqlite.raw): boolean {
    return Boolean(
      db.exec(`SELECT 1 FROM game_saves WHERE ${ordinaryModuleSql('game_saves.module_id')} LIMIT 1`)[0]?.values.length ||
        db.exec(`SELECT 1 FROM activity_completion_receipts WHERE ${ordinaryModuleSql('activity_completion_receipts.module_id')} LIMIT 1`)[0]?.values.length ||
        db.exec(`SELECT 1 FROM game_modules WHERE game_type IN ('study_adventure', 'independent') AND ${ordinaryModuleSql('game_modules.id')} LIMIT 1`)[0]
          ?.values.length
    );
  }

  private buildSaveLibraryRecords(db:Database):SaveLibraryRecords{
      const saves=queryAll(db,`SELECT * FROM game_saves WHERE ${ordinaryModuleSql('game_saves.module_id')} ORDER BY module_id`).map(row=>decodeStoredGameSaveRow({
        module_id:String(row.module_id),game_type:String(row.game_type),state_version:Number(row.state_version),revision:Number(row.revision),
        state_json:String(row.state_json),created_at:String(row.created_at),updated_at:String(row.updated_at)
      }).record);
      const receipts=queryAll(db,`SELECT * FROM activity_completion_receipts WHERE ${ordinaryModuleSql('activity_completion_receipts.module_id')} ORDER BY activity_id`).map(row=>this.rowToActivityReceipt(row));
      return {game_saves:saves,activity_receipts:receipts};
  }

  hasQuotaBackedAssets(db:Database=this.sqlite.raw):boolean {
    return Boolean(db.exec('SELECT 1 FROM project_asset_manifests p WHERE p.file_count>0 AND NOT EXISTS (SELECT 1 FROM game_asset_refs r WHERE r.module_id=p.module_id AND r.revision=p.revision) LIMIT 1')[0]?.values.length);
  }

  /** A committed local transaction replaces the mounted connection. Do not
   * query a captured connection after an await. Cross-tab CAS is checked at
   * the final boundary; this deliberately rejects intervening library writes. */
  private async assertExportSnapshotCurrent(snapshot:Database):Promise<void>{
    if(this.sqlite.raw!==snapshot)throw new LocalLibraryConflictError();
    await this.sqlite.assertDurableSnapshotCurrent();
    if(this.sqlite.raw!==snapshot)throw new LocalLibraryConflictError();
    assertOrdinaryBackupStorage(this.sqlite.raw);
  }

  async exportUniversalLibraryBackupJson(limits:AssetLibraryBackupLimits):Promise<string>{
    const {library:snapshot,projects}=await this.sqlite.readAssetLibrarySnapshot(()=>{
      const db=this.sqlite.raw;
      const manifests=queryAll(db,'SELECT p.module_id,p.revision,p.total_bytes,p.file_count FROM project_asset_manifests p WHERE p.file_count>0 AND NOT EXISTS (SELECT 1 FROM game_asset_refs r WHERE r.module_id=p.module_id AND r.revision=p.revision) ORDER BY p.module_id');
      return {connection:db,library:this.buildLibraryBackup(db),...this.buildSaveLibraryRecords(db),manifests,tokens:manifests.map(row=>projectSaveToken(db,String(row.module_id)))};
    },limits);
    const total=snapshot.manifests.reduce((n,row)=>n+Number(row.total_bytes),0),count=snapshot.manifests.reduce((n,row)=>n+Number(row.file_count),0);
    if(!Number.isSafeInteger(total)||total>UNIVERSAL_LIBRARY_BACKUP_MAX_ASSET_BYTES||snapshot.manifests.length>32||count>512)throw Error('Quota-backed library exceeds the bounded version 4 JSON backup transfer budget (64 MiB binary). Export a .studyverse-backup.zip archive instead.');
    const universal_assets=[];
    for(const [index,row] of snapshot.manifests.entries()){
      const moduleId=String(row.module_id),token=snapshot.tokens[index];
      if(!token?.universalRevision||token.universalRevision!==String(row.revision))throw new LocalLibraryConflictError();
      const saved=await this.readSavedUniversalProjectAssets(moduleId);
      if(!sameProjectSaveToken(token,saved.token))throw new LocalLibraryConflictError();
      const mod=snapshot.library.game_modules?.find(m=>m.id===moduleId);
      if(!mod)throw Error('Missing asset project in backup snapshot.');
      universal_assets.push(await encodeUniversalBackupProject({moduleId,assets:saved.assets},mod));
    }
    const ids=new Set(universal_assets.map(p=>p.moduleId));
    const raw=JSON.stringify({backup_version:4,app:'StudyVerse Offline',library:{...snapshot.library,game_modules:snapshot.library.game_modules?.map(m=>ids.has(m.id)?{...m,installed:false}:m)},game_assets:projects,game_saves:snapshot.game_saves,activity_receipts:snapshot.activity_receipts,universal_assets});
    assertUniversalBackupSize(raw);
    await decodeUniversalLibraryBackup(raw,limits);
    await this.assertExportSnapshotCurrent(snapshot.connection);
    return raw;
  }

  async restoreUniversalLibraryBackupJson(raw:string,limits:AssetLibraryBackupLimits):Promise<void>{
    const decoded=await decodeUniversalLibraryBackup(raw,limits);
    for(const mod of decoded.library.game_modules??[])assertOrdinaryModuleMutation(this.sqlite.raw,mod.id);
    for(const project of [...decoded.projects,...decoded.universalProjects])assertOrdinaryBackupAssetIdentity(this.sqlite.raw,project.moduleId);
    const contentStore=await this.getContentObjectBackend();
    if(!this.contentBackendOverride&&contentStore.backendKind==='memory')throw Error('Persistent binary storage is unavailable. Existing library was preserved.');
    const total=decoded.universalProjects.reduce((n,p)=>n+p.assets.reduce((m,a)=>m+a.bytes.byteLength,0),0);
    await assertQuotaForStagedBytes(total);
    const manifests:UniversalAssetManifest[]=[];
    const updatedAt=new Date().toISOString();
    // No existing references are changed while content is staged and verified.
    for(const project of decoded.universalProjects){
      const entries=[];
      for(const asset of project.assets){
        const digest='sha256:'+asset.descriptor.sha256;
        const stored=await contentStore.putBytes(asset.bytes,digest);
        const verified=await contentStore.getBytes(digest);
        if(!verified||verified.byteLength!==asset.descriptor.byteLength||stored.digest!==digest)throw Error('Restored asset integrity verification failed. Existing library was preserved.');
        entries.push({
          path:asset.descriptor.path,
          mimeType:asset.descriptor.mimeType,
          byteLength:verified.byteLength,
          digest,
          ...(asset.descriptor.width!==undefined?{width:asset.descriptor.width}:{}),
          ...(asset.descriptor.height!==undefined?{height:asset.descriptor.height}:{}),
        });
      }
      manifests.push({schemaVersion:1,moduleId:project.moduleId,revision:crypto.randomUUID(),storageBackend:contentStore.backendKind,totalBytes:entries.reduce((n,e)=>n+e.byteLength,0),entries,updatedAt});
    }
    await this.restoreLibraryRecords(decoded.library,decoded.projects,decoded,manifests);
    await this.syncWorkspaceCasLeases();
    if(manifests.length)void requestPersistentStorage();
  }

  async exportProjectPackageZip(moduleId: string): Promise<{ blob: Blob; filename: string; manifest: OfflinePackageManifest }> {
    const token = this.getProjectAssetSaveToken(moduleId);
    const row = queryOne(this.sqlite.raw, 'SELECT * FROM game_modules WHERE id = ?', [moduleId]);
    if (!token || !row) throw new Error('Saved project no longer exists.');
    const mod = rowToGameModule(row);
    if (mod.is_builtin || mod.is_compiled_app || mod.portable_package !== undefined) {
      throw new Error('Offline source packages require an editable Vanilla JavaScript project.');
    }
    const assets: Array<{ path: string; bytes: Uint8Array }> = [];
    if (token.universalRevision) {
      const saved = await this.readSavedUniversalProjectAssets(moduleId);
      if (!sameProjectSaveToken(token, saved.token)) throw new LocalLibraryConflictError();
      for (const a of saved.assets) {
        assets.push({ path: a.descriptor.path, bytes: a.bytes });
      }
    } else if (token.assetRevision) {
      const budget = mod.game_type === 'study_session' ? SESSION_ASSET_LIMITS.assets : DRAFT_TEXTURE_LIMITS.assets;
      const saved = await this.readSavedProjectAssets(moduleId, budget);
      if (!sameProjectSaveToken(token, saved.token) || !saved.revision) throw new LocalLibraryConflictError();
      for (const a of saved.revision.assets) {
        assets.push({ path: a.descriptor.path, bytes: a.bytes });
      }
    }
    const archive=await buildOfflinePackageZipBlob({
      packageKind: 'source',
      name: mod.name,
      bundle_name: mod.bundle_name,
      description: mod.description,
      game_type: mod.game_type,
      framework: mod.framework,
      supported_types: mod.supported_types,
      state_version: mod.state_version,
      session_requirements: mod.session_requirements,
      entry_file: mod.entry_file,
      files: mod.files,
      source_code: mod.source_code,
      assets,
    });
    // The archive builder is asynchronous even without attached assets.
    // Never return an archive for a project that became protected or changed.
    await this.sqlite.assertDurableSnapshotCurrent();
    if(!sameProjectSaveToken(token,this.getProjectAssetSaveToken(moduleId)))throw new LocalLibraryConflictError();
    return archive;
  }

  async importProjectPackageZip(
    file: ZipReadableBlob,
    targetCategory?: GameIntegrationType,
  ): Promise<{ module: GameModuleRecord; universalAssets: readonly UniversalDraftAsset[]; manifest: OfflinePackageManifest }> {
    const decoded = await readOfflinePackageZip(file, bytes => assertQuotaForStagedBytes(bytes));
    const pkgType = decoded.manifest.module.game_type;
    if (targetCategory && pkgType !== targetCategory) {
      throw new Error(
        `This offline package belongs to "${pkgType}", not "${targetCategory}". Open that category library to import it.`,
      );
    }
    const result = await this.saveEditableProjectWithUniversalAssets(
      {
        name: decoded.manifest.module.name,
        bundle_name: decoded.manifest.module.bundle_name,
        description: decoded.manifest.module.description,
        game_type: pkgType,
        framework: 'vanilla',
        supported_types: [...decoded.manifest.module.supported_types],
        installed: false,
        source_code:
          decoded.sourceFiles.find((f) => f.path === decoded.entryFile)?.content ?? '',
        files: [...decoded.sourceFiles],
        entry_file: decoded.entryFile,
        state_version: decoded.manifest.module.state_version,
        ...(decoded.manifest.module.session_requirements
          ? { session_requirements: decoded.manifest.module.session_requirements }
          : {}),
      },
      {
        expected: null,
        inputs: decoded.assets.map((asset) => ({
          path: asset.descriptor.path,
          bytes: asset.bytes,
        })),
      },
    );
    return {
      module: result.module,
      universalAssets: result.universalAssets,
      manifest: decoded.manifest,
    };
  }

  async exportBackupArchiveBlob(): Promise<Blob> {
    const db = this.sqlite.raw;
    const library = this.buildLibraryBackup(db);
    const saveRecords = this.buildSaveLibraryRecords(db);
    const legacyRows = queryAll(db, 'SELECT module_id FROM game_asset_refs ORDER BY module_id')
      .map(row=>({moduleId:String(row.module_id),token:projectSaveToken(db,String(row.module_id))}));
    const manifestRows = queryAll(
      db,
      'SELECT p.module_id, p.revision FROM project_asset_manifests p WHERE p.file_count > 0 AND NOT EXISTS (SELECT 1 FROM game_asset_refs r WHERE r.module_id = p.module_id AND r.revision = p.revision) ORDER BY p.module_id',
    ).map(row=>({moduleId:String(row.module_id),revision:String(row.revision),token:projectSaveToken(db,String(row.module_id))}));
    // All SQL snapshot metadata is captured synchronously above.
    const legacyProjects: RestoredAssetProject[] = [];
    for (const {moduleId,token} of legacyRows) {
      const mod = library.game_modules?.find((m) => m.id === moduleId);
      if(!mod||!token?.assetRevision)throw new LocalLibraryConflictError();
      const budget = mod.game_type === 'study_session' ? SESSION_ASSET_LIMITS.assets : DRAFT_TEXTURE_LIMITS.assets;
      const loaded = await this.readSavedProjectAssets(moduleId, budget);
      if(!loaded.revision||!sameProjectSaveToken(token,loaded.token)||loaded.revision.revision!==token.assetRevision)
        throw new LocalLibraryConflictError();
      legacyProjects.push({ moduleId, assets: loaded.revision.assets });
    }
    const universalProjects: BackupZipUniversalProject[] = [];
    const casBlobs = new Map<string, Uint8Array>();
    for (const {moduleId,revision,token} of manifestRows) {
      if (!token?.universalRevision || token.universalRevision !== revision
        ||!sameProjectSaveToken(token,this.getProjectAssetSaveToken(moduleId))) {
        throw new LocalLibraryConflictError();
      }
      const manifest = this.getUniversalAssetManifest(moduleId);
      if (!manifest||manifest.revision!==revision) throw new LocalLibraryConflictError();
      for (const entry of manifest.entries) {
        if (!casBlobs.has(entry.digest)) {
          const bytes = await this.readUniversalProjectAssetBytes(moduleId, entry.path, {
            revision: manifest.revision,
            digest: entry.digest,
          });
          if (!bytes) throw new Error(`Saved asset bytes for "${entry.path}" are unavailable.`);
          casBlobs.set(entry.digest, bytes);
        }
      }
      universalProjects.push({
        moduleId,
        storageBackend: manifest.storageBackend,
        entries: manifest.entries.map((e) => ({
          path: e.path,
          mimeType: e.mimeType,
          byteLength: e.byteLength,
          digest: e.digest,
          ...(e.width !== undefined ? { width: e.width } : {}),
          ...(e.height !== undefined ? { height: e.height } : {}),
        })),
      });
    }
    const archive=await buildBackupZipArchiveBlob({
      library,
      saveRecords,
      legacyProjects,
      universalProjects,
      casBlobs,
    });
    await this.assertExportSnapshotCurrent(db);
    return archive;
  }

  async restoreBackupArchiveFile(file: ZipReadableBlob): Promise<{
    studySets: number;
    gameModules: number | null;
    assetProjects: number;
    assetFiles: number;
    gameSaves: number;
    activityReceipts: number;
    casObjects: number;
  }> {
    const decoded = await readBackupZipArchive(file);
    for(const mod of decoded.manifest.library.game_modules??[])assertOrdinaryModuleMutation(this.sqlite.raw,mod.id);
    for(const project of [...decoded.manifest.legacy_projects,...decoded.manifest.universal_projects])
      assertOrdinaryBackupAssetIdentity(this.sqlite.raw,project.moduleId);
    const contentStore = await this.getContentObjectBackend();
    if (!this.contentBackendOverride && contentStore.backendKind === 'memory') {
      throw new Error('Persistent binary storage is unavailable. Existing library was preserved.');
    }
    const totalCasBytes = decoded.manifest.cas_objects.reduce((sum, obj) => sum + obj.byteLength, 0);
    await assertQuotaForStagedBytes(totalCasBytes);

    // Stage and verify EVERY deduplicated CAS blob before modifying any SQLite metadata.
    const verifiedCasMap = new Map<string, Uint8Array>();
    for (const obj of decoded.manifest.cas_objects) {
      const bytes = await decoded.readCasObjectBytes(obj.digest, obj.byteLength);
      const stored = await contentStore.putBytes(bytes, obj.digest);
      const readBack = await contentStore.getBytes(obj.digest);
      if (!readBack || readBack.byteLength !== obj.byteLength || stored.digest !== obj.digest) {
        throw new Error('Restored backup CAS integrity check failed. Existing library was preserved.');
      }
      verifiedCasMap.set(obj.digest, bytes);
    }

    const legacyProjects: RestoredAssetProject[] = decoded.manifest.legacy_projects.map((p) => ({
      moduleId: p.moduleId,
      assets: p.assets.map((a) => {
        const bytes = verifiedCasMap.get(`sha256:${a.sha256}`);
        if (!bytes) throw new Error(`Missing legacy asset "${a.path}" during restore.`);
        return {
          descriptor: {
            path: a.path,
            mediaType: a.mediaType as PreparedCandidateAsset['descriptor']['mediaType'],
            byteLength: a.byteLength,
            sha256: a.sha256,
          },
          bytes,
        };
      }),
    }));

    const updatedAt = new Date().toISOString();
    const universalManifests: UniversalAssetManifest[] = decoded.manifest.universal_projects.map((u) => {
      const entries = u.entries.map((e) => ({
        path: e.path,
        mimeType: e.mimeType,
        byteLength: e.byteLength,
        digest: e.digest,
        ...(e.width !== undefined ? { width: e.width } : {}),
        ...(e.height !== undefined ? { height: e.height } : {}),
      }));
      return {
        schemaVersion: 1,
        moduleId: u.moduleId,
        revision: crypto.randomUUID(),
        storageBackend: contentStore.backendKind,
        totalBytes: entries.reduce((sum, e) => sum + e.byteLength, 0),
        entries,
        updatedAt,
      };
    });

    await this.restoreLibraryRecords(
      decoded.manifest.library,
      legacyProjects,
      {
        game_saves: decoded.manifest.game_saves,
        activity_receipts: decoded.manifest.activity_receipts,
      },
      universalManifests,
    );
    await this.syncWorkspaceCasLeases();
    if (universalManifests.length > 0) {
      void requestPersistentStorage();
    }

    const totalAssetFiles =
      legacyProjects.reduce((n, p) => n + p.assets.length, 0) +
      universalManifests.reduce((n, m) => n + m.entries.length, 0);

    return {
      studySets: decoded.manifest.library.study_sets.length,
      gameModules: decoded.manifest.library.game_modules?.length ?? null,
      assetProjects: legacyProjects.length + universalManifests.length,
      assetFiles: totalAssetFiles,
      gameSaves: decoded.manifest.game_saves.length,
      activityReceipts: decoded.manifest.activity_receipts.length,
      casObjects: decoded.manifest.cas_objects.length,
    };
  }

  async exportSaveLibraryBackupJson(limits:AssetLibraryBackupLimits):Promise<string>{
    const {library:snapshot,projects}=await this.sqlite.readAssetLibrarySnapshot(()=>{
      const db=this.sqlite.raw;
      this.assertLegacyBackupCanRepresentAssets(db);
      return {library:this.buildLibraryBackup(db),...this.buildSaveLibraryRecords(db)};
    },limits);
    return serializeSaveLibraryBackup({backup_version:3,app:'StudyVerse Offline',...snapshot,game_assets:projects},limits);
  }

  async restoreSaveLibraryBackupJson(raw:string,limits:AssetLibraryBackupLimits):Promise<void>{
    const decoded=await decodeSaveLibraryBackup(raw,limits);
    await this.restoreLibraryRecords(decoded.library,decoded.projects,decoded);
  }

  exportFullBackup(): FullLibraryBackup {
    if (this.hasSaveBearingRecords()) {
      throw new Error('This library contains saved game state or adventure games that cannot be represented in a v1/v2 backup. No incomplete backup was exported.');
    }
    if (this.sqlite.raw.exec('SELECT 1 FROM game_asset_refs LIMIT 1')[0]?.values.length) {
      throw new Error('This library contains binary game assets. A compatible complete asset backup is required; no incomplete backup was exported.');
    }
    this.assertLegacyBackupCanRepresentAssets(this.sqlite.raw);
    return uninstalledSessionBackupLibrary(this.buildLibraryBackup());
  }

  // Full binary library backup; public callers enforce explicit acceptance limits.
  async exportAssetLibraryBackupJson(limits:AssetLibraryBackupLimits):Promise<string> {
    if (this.hasSaveBearingRecords()) {
      throw new Error('This library contains saved game state or adventure games that cannot be represented in a v1/v2 backup. No incomplete backup was exported.');
    }
    const {library,projects}=await this.sqlite.readAssetLibrarySnapshot(()=>{this.assertLegacyBackupCanRepresentAssets(this.sqlite.raw);return this.buildLibraryBackup();},limits);
    const raw=serializeAssetLibraryBackup({backup_version:2,app:'StudyVerse Offline',library,game_assets:projects},limits);
    // Ensure the exact exported document can be restored before returning it.
    await decodeAssetLibraryBackup(raw,limits);
    return raw;
  }

  async restoreAssetLibraryBackupJson(raw:string,limits:AssetLibraryBackupLimits):Promise<void> {
    const decoded=await decodeAssetLibraryBackup(raw,limits);
    await this.restoreLibraryRecords(uninstalledAssetBackupLibrary(decoded.library,decoded.projects),decoded.projects);
  }

  private assertLegacyBackupCanRepresentAssets(db:Database):void {
    if (this.hasQuotaBackedAssets(db)) throw new Error('This library contains quota-backed assets. Use the version 4 backup format; no incomplete backup or replacement was performed.');
  }

  private buildLibraryBackup(db:Database=this.sqlite.raw):FullLibraryBackup {
    assertOrdinaryBackupStorage(db);
    const images = backupImages(db);
    const studySets = queryAll(db,'SELECT * FROM study_sets ORDER BY updated_at DESC').map(rowToStudySet);
    const itemRows = queryAll(
      db,
      'SELECT * FROM study_items ORDER BY study_set_id ASC, position ASC'
    );
    const revRows = queryAll(
      db,
      'SELECT * FROM item_revisions ORDER BY created_at ASC'
    );
    const studySessionRows = queryAll(
      db,
      'SELECT * FROM study_sessions ORDER BY started_at ASC'
    );
    const studyAttemptRows = queryAll(
      db,
      'SELECT * FROM study_attempts ORDER BY attempted_at ASC'
    );
    const gameSessionRows = queryAll(
      db,
      'SELECT * FROM game_sessions ORDER BY started_at ASC'
    );
    const gameResultRows = queryAll(
      db,
      'SELECT * FROM game_results ORDER BY last_played_at ASC'
    );

    return {
      backup_version: 1,
      app: 'StudyVerse Offline',
      exported_at: new Date().toISOString(),
      preferences: this.getPreferences(db),
      study_sets: studySets,
      ...(images.length ? { study_images: images } : {}),
      study_items: itemRows.map(rowToStoredStudyItem),
      item_revisions: revRows.map((r) => ({
        id: String(r.id),
        study_item_id: String(r.study_item_id),
        study_set_id: String(r.study_set_id),
        snapshot_json: String(r.snapshot_json),
        created_at: String(r.created_at),
      })),
      study_sessions: studySessionRows.map((r) => ({
        id: String(r.id),
        study_set_id: String(r.study_set_id),
        mode: String(r.mode) as StudyModeType,
        total_items: Number(r.total_items),
        completed_items: Number(r.completed_items),
        correct_items: Number(r.correct_items),
        average_score: Number(r.average_score),
        started_at: String(r.started_at),
        completed_at: r.completed_at ? String(r.completed_at) : null,
      })),
      study_attempts: studyAttemptRows.map((r) => ({
        id: String(r.id),
        session_id: String(r.session_id),
        study_set_id: String(r.study_set_id),
        study_item_id: String(r.study_item_id),
        item_type: String(r.item_type) as StoredStudyItemType,
        strategy: String(r.strategy) as StoredEvaluatorStrategy,
        user_response_json: String(r.user_response_json),
        is_correct: Number(r.is_correct) === 1,
        is_completion_only: Number(r.is_completion_only) === 1,
        score: Number(r.score),
        needs_review: Number(r.needs_review) === 1,
        attempted_at: String(r.attempted_at),
      })),
      game_sessions: gameSessionRows.map((r) => ({
        id: String(r.id),
        study_set_id: String(r.study_set_id),
        game_id: String(r.game_id) as GameId,
        difficulty: String(r.difficulty) as 'casual' | 'standard' | 'mastery',
        timed: Number(r.timed) === 1,
        duration_seconds: Number(r.duration_seconds),
        score: Number(r.score),
        max_score: Number(r.max_score),
        accuracy: Number(r.accuracy),
        started_at: String(r.started_at),
        completed_at: String(r.completed_at),
      })),
      game_results: gameResultRows.map((r) => ({
        id: String(r.id),
        game_session_id: String(r.game_session_id),
        study_set_id: String(r.study_set_id),
        game_id: String(r.game_id) as GameId,
        high_score: Number(r.high_score),
        best_accuracy: Number(r.best_accuracy),
        plays_count: Number(r.plays_count),
        last_played_at: String(r.last_played_at),
      })),
      game_modules: queryAll(db, `SELECT * FROM game_modules WHERE ${ordinaryModuleSql('game_modules.id')} ORDER BY is_builtin DESC, created_at ASC`).map((row): StoredGameModuleRecord => ({...rowToGameModule(row), supported_types: String(row.id)==='standard' ? [...ALL_ITEM_TYPES] : JSON.parse(String(row.supported_types_json ?? '[]')) as StoredStudyItemType[]})),
    };
  }

  async restoreFullBackup(backup: FullLibraryBackup,options?:{replaceAssetProjects?:boolean}): Promise<void> {
    if(backup.backup_version!==1 || Object.hasOwn(backup,'game_assets')||Object.hasOwn(backup,'game_saves')||Object.hasOwn(backup,'activity_receipts')) throw new Error('Unsupported library backup version.');
    // Only explicitly confirmed complete v1 replacements may delete assets.
    // Older backups omitting modules must never erase binary project records.
    if(options?.replaceAssetProjects&&backup.game_modules?.length) {
      await this.restoreLibraryRecords(backup,[]);
    } else await this.restoreLibraryRecords(backup);
  }

  private async restoreLibraryRecords(backup: FullLibraryBackup, assets?:readonly RestoredAssetProject[], saveRecords?:SaveLibraryRecords, universalManifests?:readonly UniversalAssetManifest[]): Promise<void> {
    assertOrdinaryBackupStorage(this.sqlite.raw);
    for(const project of assets??[])assertOrdinaryBackupAssetIdentity(this.sqlite.raw,project.moduleId);
    for(const manifest of universalManifests??[])assertOrdinaryBackupAssetIdentity(this.sqlite.raw,manifest.moduleId);
    // Until the new backup format is wired, never overwrite quota-backed assets with an older backup.
    if(universalManifests===undefined)this.assertLegacyBackupCanRepresentAssets(this.sqlite.raw);
    // Snapshot incoming records before any asynchronous validation or write.
    backup=uninstalledSessionBackupLibrary(structuredClone(backup));
    const seenModuleIds = new Set<string>();
    for (const mod of backup.game_modules ?? []) {
      if(isProtectedMarketplaceModuleId(this.sqlite.raw,mod.id))throw Error('Managed game installations cannot be restored from a library backup.');
      const gameType = resolveStoredGameIntegrationType(mod.game_type);
      if (gameType==='study_session')assertSessionBackupModule(mod);
      else if(gameType==='study_adventure'&&saveRecords)assertAdventureBackupModule(mod);
      else if(gameType==='independent'&&saveRecords)assertIndependentBackupModule(mod);
      else if (gameType==='study_adventure'||gameType==='independent'||!isIntegrationTypeEnabled(gameType)) {
        throw new Error(
          `Unsupported game integration type "${gameType}" for "${mod.name}". Use a compatible app version. Existing data was preserved.`
        );
      }
      if (seenModuleIds.has(mod.id)) {
        throw new Error(`Duplicate game module "${mod.id}" in backup. Existing data was preserved.`);
      }
      seenModuleIds.add(mod.id);
      if (mod.id === 'standard' && !mod.is_builtin) {
        throw new Error('Study Standard must be a built-in game. Existing data was preserved.');
      }
      if (mod.is_builtin) {
        if (
          (mod.id !== 'standard' && !RETIRED_BUILTIN_IDS.has(mod.id)) ||
          gameType !== 'standard_study' ||
          mod.is_compiled_app ||
          mod.portable_package !== undefined
        ) {
          throw new Error(
            'A built-in game module in the backup has an invalid identity or integration type. Existing data was preserved.'
          );
        }
      }
      if(gameType!=='study_session'&&gameType!=='study_adventure'&&gameType!=='independent'&&mod.compiled_html!==undefined)await validateRunnableTextureApp(mod.compiled_html);
      if (mod.portable_package !== undefined) {
        const game = await parsePortableGamePackage(mod.portable_package);
        if (
          gameType !== 'standard_study' ||
          mod.is_builtin ||
          !mod.is_compiled_app ||
          mod.compiled_html !== undefined ||
          mod.source_code ||
          mod.id !== portableModuleId(game) ||
          mod.supported_types.length !== 1 ||
          mod.supported_types[0] !== game.itemType
        ) {
          throw new Error('An Online Game in the backup has an invalid saved identity.');
        }
      }
    }
    const restoreRecords=(db:Database,managedLockHeld:boolean):void=>{
      assertOrdinaryBackupStorage(db);
      for(const mod of backup.game_modules??[])assertOrdinaryModuleMutation(db,mod.id);
      for(const project of assets??[])assertOrdinaryBackupAssetIdentity(db,project.moduleId);
      for(const manifest of universalManifests??[])assertOrdinaryBackupAssetIdentity(db,manifest.moduleId);
      // Check the actual staged transaction, not an earlier catalog snapshot.
      if(!managedLockHeld&&db.exec("SELECT 1 FROM marketplace_module_generations WHERE state='active' LIMIT 1")[0]?.values.length)
        throw new Error('Managed games require browser storage coordination support. Existing data was preserved.');
      // Preserve private managed installations and their game-local state.
      // Ordinary study history retains the explicit restore semantics.
      const retainedReceipts=queryAll(db,`SELECT r.* FROM activity_completion_receipts r
        JOIN marketplace_module_generations m ON m.module_id=r.module_id WHERE m.state='active'`).map(r=>this.rowToActivityReceipt(r));
      const incomingSessions=new Map(backup.study_sessions.map(s=>[s.id,s]));
      const retainedActivityIds=new Set(retainedReceipts.map(r=>r.activityId));
      const retainedSessionIds=new Set(retainedReceipts.map(r=>r.sessionId));
      for(const receipt of retainedReceipts){
        const session=incomingSessions.get(receipt.sessionId);
        if(session&&(session.mode!=='custom'||session.completed_items!==receipt.summary.completedCount||
          session.correct_items!==receipt.summary.correctCount))
          throw Error('Backup history conflicts with a retained managed game receipt. Existing data was preserved.');
      }
      if(saveRecords?.activity_receipts.some(r=>retainedActivityIds.has(r.activityId)||retainedSessionIds.has(r.sessionId)))
        throw Error('Backup reward receipts conflict with a managed game. Existing data was preserved.');
      if(saveRecords&&(saveRecords.game_saves.some(s=>isProtectedMarketplaceModuleId(db,s.moduleId))||
        saveRecords.activity_receipts.some(s=>isProtectedMarketplaceModuleId(db,s.moduleId))))
        throw Error('Managed game saves cannot be imported from a backup.');
      if(universalManifests===undefined)this.assertLegacyBackupCanRepresentAssets(db);
      if (assets===undefined && db.exec('SELECT 1 FROM game_asset_refs LIMIT 1')[0]?.values.length) throw new Error('A compatible binary asset restore is required. Existing data was preserved.');
      if (!saveRecords && backup.game_modules && backup.game_modules.length > 0 && this.hasSaveBearingRecords(db)) {
        throw new Error('Replacing game modules would discard existing game saves, reward receipts, or adventure games. Existing data was preserved.');
      }
      db.run('DELETE FROM study_attempts');
      db.run('DELETE FROM study_sessions');
      db.run('DELETE FROM game_results');
      db.run('DELETE FROM game_sessions');
      db.run('DELETE FROM item_revisions');
      db.run('DELETE FROM study_items');
      db.run('DELETE FROM study_sets');

      for (const s of backup.study_sets) {
        db.run(
          `INSERT INTO study_sets (id, title, description, subject, tags_json, created_at, updated_at, last_studied_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            s.id,
            s.title,
            s.description,
            s.subject,
            JSON.stringify(s.tags),
            s.created_at,
            s.updated_at,
            s.last_studied_at,
          ]
        );
      }

      restoreImages(db, backup);
      for (const it of backup.study_items) {
        db.run(
          `INSERT INTO study_items (id, study_set_id, position, item_type, data_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            it.id,
            it.study_set_id,
            it.position,
            it.item_type,
            JSON.stringify(it.data),
            it.created_at,
            it.updated_at,
          ]
        );
      }

      for (const rev of backup.item_revisions) {
        db.run(
          `INSERT INTO item_revisions (id, study_item_id, study_set_id, snapshot_json, created_at)
           VALUES (?, ?, ?, ?, ?)`,
          [rev.id, rev.study_item_id, rev.study_set_id, rev.snapshot_json, rev.created_at]
        );
      }

      for (const sess of backup.study_sessions) {
        db.run(
          `INSERT INTO study_sessions (id, study_set_id, mode, total_items, completed_items, correct_items, average_score, started_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            sess.id,
            sess.study_set_id,
            sess.mode,
            sess.total_items,
            sess.completed_items,
            sess.correct_items,
            sess.average_score,
            sess.started_at,
            sess.completed_at,
          ]
        );
      }

      for (const att of backup.study_attempts) {
        db.run(
          `INSERT INTO study_attempts (id, session_id, study_set_id, study_item_id, item_type, strategy, user_response_json, is_correct, is_completion_only, score, needs_review, attempted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            att.id,
            att.session_id,
            att.study_set_id,
            att.study_item_id,
            att.item_type,
            att.strategy,
            att.user_response_json,
            att.is_correct ? 1 : 0,
            att.is_completion_only ? 1 : 0,
            att.score,
            att.needs_review ? 1 : 0,
            att.attempted_at,
          ]
        );
      }

      for (const gs of backup.game_sessions) {
        db.run(
          `INSERT INTO game_sessions (id, study_set_id, game_id, difficulty, timed, duration_seconds, score, max_score, accuracy, started_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            gs.id,
            gs.study_set_id,
            gs.game_id,
            gs.difficulty,
            gs.timed ? 1 : 0,
            gs.duration_seconds,
            gs.score,
            gs.max_score,
            gs.accuracy,
            gs.started_at,
            gs.completed_at,
          ]
        );
      }

      for (const gr of backup.game_results) {
        db.run(
          `INSERT INTO game_results (id, game_session_id, study_set_id, game_id, high_score, best_accuracy, plays_count, last_played_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            gr.id,
            gr.game_session_id,
            gr.study_set_id,
            gr.game_id,
            gr.high_score,
            gr.best_accuracy,
            gr.plays_count,
            gr.last_played_at,
          ]
        );
      }

      if (backup.game_modules && backup.game_modules.length > 0) {
        if(saveRecords){db.run(`DELETE FROM activity_completion_receipts WHERE ${ordinaryModuleSql('activity_completion_receipts.module_id')}`);db.run(`DELETE FROM game_saves WHERE ${ordinaryModuleSql('game_saves.module_id')}`);}
        if(universalManifests!==undefined){db.run('DELETE FROM asset_migration_journal');db.run('DELETE FROM project_asset_manifests');}
        db.run(`DELETE FROM game_modules WHERE ${ordinaryModuleSql('game_modules.id')}`);
        for (const mod of backup.game_modules) {
          const gameType = resolveStoredGameIntegrationType(mod.game_type);
          const fw = normalizeFramework(mod.framework);
          const isCompiled = !mod.is_builtin && Boolean(mod.is_compiled_app && (mod.compiled_html || mod.portable_package));
          const normalized =
            mod.is_builtin || isCompiled
              ? { files: [], entry_file: null, source_code: mod.is_builtin ? mod.source_code : '' }
              : normalizeModuleFiles(
                  fw,
                  mod.source_code,
                  mod.files ? JSON.stringify(mod.files) : null,
                  mod.entry_file
                );
          const sessionReqJson =
            gameType === 'study_session'
              ? serializeSessionRequirements(mod.session_requirements)
              : null;
          db.run(
            `INSERT INTO game_modules (id, name, bundle_name, description, game_type, framework, supported_types_json, installed, is_builtin, is_compiled_app, compiled_html, portable_package, source_code, files_json, entry_file, state_version, session_requirements_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              mod.id,
              mod.name,
              mod.bundle_name,
              mod.description,
              gameType,
              fw,
              JSON.stringify(mod.supported_types),
              mod.id === 'standard' ? 1 : mod.is_builtin && RETIRED_BUILTIN_IDS.has(mod.id) ? 0 : mod.installed ? 1 : 0,
              mod.is_builtin ? 1 : 0,
              isCompiled ? 1 : 0,
              isCompiled ? mod.compiled_html ?? null : null,
              isCompiled ? mod.portable_package ?? null : null,
              normalized.source_code,
              mod.is_builtin || isCompiled ? null : JSON.stringify(normalized.files),
              normalized.entry_file,
              mod.state_version??1,
              sessionReqJson,
              mod.created_at,
              mod.updated_at,
            ]
          );
        }
      }

      if(saveRecords){
        for(const save of saveRecords.game_saves){
          const encoded=encodeGameSaveState(save.state);if(!encoded.ok)throw Error(encoded.error);
          db.run('INSERT INTO game_saves (module_id,game_type,state_version,revision,state_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
            [save.moduleId,save.integrationType,save.stateVersion,save.revision,encoded.json,save.createdAt,save.updatedAt]);
        }
        for(const receipt of saveRecords.activity_receipts){
          db.run('INSERT INTO activity_completion_receipts (activity_id,module_id,game_type,completion_fingerprint,session_id,receipt_json,created_at,acknowledged_at) VALUES (?,?,?,?,?,?,?,?)',
            [receipt.activityId,receipt.moduleId,receipt.integrationType,receipt.completionFingerprint,receipt.sessionId,JSON.stringify({...receipt,acknowledgedAt:null}),receipt.completedAt,receipt.acknowledgedAt]);
        }
      }
      const restoredSaves=queryAll(db,'SELECT state_json FROM game_saves');
      if(restoredSaves.length>GAME_SAVE_LIMITS.maxSavesPerAccount||restoredSaves.reduce((n,row)=>n+utf8ByteLength(String(row.state_json)),0)>GAME_SAVE_LIMITS.maxAccountBytes)
        throw Error('The restored and retained game saves exceed the account save limit. Existing data was preserved.');
      if(saveRecords){
        // Incoming records were checked in isolation by the backup decoder.
        // Retained managed receipts still consume the same account budget.
        const restoredReceipts=queryAll<{receipt_json:string}>(db,'SELECT receipt_json FROM activity_completion_receipts');
        if(restoredReceipts.length>ACTIVITY_RECEIPT_LIMITS.maxReceiptsPerAccount||
          restoredReceipts.reduce((n,row)=>n+utf8ByteLength(String(row.receipt_json)),0)>ACTIVITY_RECEIPT_LIMITS.maxTotalReceiptBytes)
          throw Error('The restored and retained activity receipts exceed the account receipt limit. Existing data was preserved.');
      }
      if(universalManifests!==undefined){
        for(const manifest of universalManifests){
          const row=queryOne(db,'SELECT * FROM game_modules WHERE id=?',[manifest.moduleId]);
          if(!row||row.framework!=='vanilla'||Number(row.is_builtin)||Number(row.is_compiled_app)||Number(row.installed))throw Error('Invalid restored quota-backed module.');
          const mod=rowToGameModule(row),paths=new Set((mod.files??[]).map(f=>validateAssetPath(f.path).toLowerCase()));
          if(manifest.entries.some(e=>paths.has(e.path.toLowerCase())))throw Error('Restored asset conflicts with source.');
          db.run('INSERT INTO project_asset_manifests (module_id,revision,manifest_json,total_bytes,file_count,storage_backend,updated_at) VALUES (?,?,?,?,?,?,?)',[manifest.moduleId,manifest.revision,JSON.stringify(manifest),manifest.totalBytes,manifest.entries.length,manifest.storageBackend,manifest.updatedAt]);
        }
      }
      // Older backups may omit Study Standard or contain only retired built-ins.
      insertMissingBuiltinGameModules(db, new Date().toISOString());

      const prefs = backup.preferences;
      db.run(
        `INSERT INTO user_preferences (id, theme, sound_enabled, reduced_motion, default_timer_enabled, default_timer_seconds)
         VALUES (1, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           theme = excluded.theme,
           sound_enabled = excluded.sound_enabled,
           reduced_motion = excluded.reduced_motion,
           default_timer_enabled = excluded.default_timer_enabled,
           default_timer_seconds = excluded.default_timer_seconds`,
        [
          prefs.theme,
          prefs.sound_enabled ? 1 : 0,
          prefs.reduced_motion ? 1 : 0,
          prefs.default_timer_enabled ? 1 : 0,
          prefs.default_timer_seconds,
        ]
      );
    };
    const prefix=LIBRARY_IDB_NAME+':account:';
    const owner=this.sqlite.workspaceId.startsWith(prefix)?this.sqlite.workspaceId.slice(prefix.length):null;
    await withLibraryRestoreCoordination(owner,async managedLockHeld=>{
      if(managedLockHeld)await this.sqlite.assertDurableSnapshotCurrent();
      const write=(db:Database)=>restoreRecords(db,managedLockHeld);
      if(assets!==undefined)await this.sqlite.restoreAssetLibrary(write,assets);
      else await this.sqlite.runInTransaction(write);
    });
  }

  reviewStorage(category: StorageCategory) {
    return openStorageCleanup(this.sqlite, this, category);
  }

  getStorageStats(): {
    studySets: number;
    studyItems: number;
    studySessions: number;
    gameSessions: number;
    revisions: number;
    gameModules: number;
  } {
    const count = (table: string) =>
      queryOne<{ cnt: number }>(this.sqlite.raw, `SELECT COUNT(*) as cnt FROM ${table}`)?.cnt ?? 0;

    return {
      studySets: count('study_sets'),
      studyItems: queryOne<{cnt:number}>(this.sqlite.raw, `SELECT COUNT(*) as cnt FROM study_items WHERE item_type IN (${ACTIVE_TYPES_SQL})`)?.cnt ?? 0,
      studySessions: count('study_sessions'),
      gameSessions: count('game_sessions'),
      revisions: count('item_revisions'),
      gameModules: this.getGameModuleCatalog().modules.length,
    };
  }
}
